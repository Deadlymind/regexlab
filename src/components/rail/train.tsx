"use client";

import { useEffect, useRef, useState } from "react";
import { CAR, legsBetween, MOST_CARS, type Placed, type Pose, poseAt, scoutPlace, standing, trainOn } from "@/lib/rail/motion";
import { type Network, placeOn, type Way } from "@/lib/rail/network";
import type { Journey } from "@/lib/rail/stepper";
import s from "./rail.module.css";
import type { Player } from "./use-player";

const spot = ({ x, y, turn }: Placed) => `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`;
const upright = ({ turn }: Placed) => `rotate(${(-turn).toFixed(1)})`;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Slow at both ends. */
const ease = (share: number) => (share < 0.5 ? 2 * share * share : 1 - (2 - 2 * share) ** 2 / 2);

const show = (letter: string) => (letter === " " ? "␣" : letter === "\n" ? "↵" : letter === "\t" ? "⇥" : letter);

/**
 * The train. React draws it once; after that it is moved directly, sixty times a second, along the
 * tracks between one step and the next.
 */
export function Train({ network, journey, text, player, speed = 1 }: { network: Network; journey: Journey; text: string; player: Player; speed?: number }) {
  const { at, moves, settled, playing } = player;
  const engine = useRef<SVGGElement>(null);
  const cars = useRef<(SVGGElement | null)[]>([]);
  const scout = useRef<SVGGElement>(null);
  /** The step the train stands at, and on which drawing. */
  const was = useRef<{ network: Network; journey: Journey; at: number } | null>(null);
  const pace = useRef(speed);
  const hurry = useRef(playing);
  useEffect(() => {
    pace.current = speed;
    hurry.current = playing;
  }, [speed, playing]);

  const [first] = useState(() => {
    const pose = poseAt(journey, text, at);
    const { way, far } = standing(network, pose);
    return { ...trainOn(way, far, pose.after.length), letters: pose.after, scout: scoutPlace(network, pose) };
  });

  useEffect(() => {
    const draw = (way: Way, far: number, letters: readonly string[], shift = 0) => {
      const train = trainOn(way, far, letters.length, shift);
      engine.current?.setAttribute("transform", spot(train.engine));
      for (let nth = 0; nth < MOST_CARS; nth++) {
        const car = cars.current[nth];
        if (!car) continue;
        const place = train.cars[nth];
        car.style.display = place ? "" : "none";
        if (!place) continue;
        car.setAttribute("transform", spot(place));
        const label = car.lastElementChild;
        label?.setAttribute("transform", upright(place));
        const letter = show(letters[letters.length - 1 - nth]);
        if (label && label.textContent !== letter) label.textContent = letter;
      }
    };
    const drawScout = (point: readonly [number, number] | null) => {
      const marker = scout.current;
      if (!marker) return;
      marker.style.display = point ? "" : "none";
      if (point) marker.setAttribute("transform", `translate(${point[0].toFixed(1)} ${point[1].toFixed(1)})`);
    };
    const stand = (pose: Pose, letters = pose.after) => {
      const { way, far } = standing(network, pose);
      draw(way, far, letters);
      drawScout(scoutPlace(network, pose));
    };

    const before = was.current;
    const pose = poseAt(journey, text, at);
    const same = before && before.network === network && before.journey === journey;
    if (same && before.at === at) return;
    if (!moves || !before || before.journey !== journey || before.at === at) {
      was.current = { network, journey, at };
      stand(pose);
      if (!hurry.current) return;
      const wait = setTimeout(() => settled(at), 160);
      return () => clearTimeout(wait);
    }
    // From wherever it is, the train sets off at the step next to the one it goes to.
    const start = same && Math.abs(before.at - at) === 1 ? before.at : at - 1;
    const back = start > at;
    const origin = poseAt(journey, text, start);
    const still = calm();
    const legs = still ? [] : legsBetween(network, origin, pose);
    const letters = back ? origin.before : pose.before;
    const lengths = legs.map((leg) => Math.abs(leg.to - leg.from));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const arrive = () => {
      was.current = { network, journey, at };
      const added = pose.after.length - letters.length;
      const done = () => {
        settled(at);
      };
      if (still || added <= 0 || back) {
        stand(pose);
        timer = setTimeout(done, still && hurry.current ? 420 : 0);
        return;
      }
      // The new character comes on board: the others make room for it.
      const { way, far } = standing(network, pose);
      drawScout(scoutPlace(network, pose));
      const from = performance.now();
      const span = 90 / pace.current;
      const couple = (now: number) => {
        const share = Math.min(1, (now - from) / span);
        draw(way, far, pose.after, added * (1 - ease(share)));
        if (share < 1) frame = requestAnimationFrame(couple);
        else done();
      };
      frame = requestAnimationFrame(couple);
    };

    if (!legs.length) {
      if (!same) stand(origin);
      timer = setTimeout(arrive, still ? 0 : 60 / pace.current);
    } else {
      // Long ways are travelled faster, so that a train that backs up out of ten rounds does not take ten times as long.
      const span = Math.min(620, 90 + 26 * Math.sqrt(total)) / pace.current;
      // A red signal is worth a moment.
      const wait = hurry.current ? (journey.steps[start]?.to === -1 ? 260 : 30) / pace.current : 0;
      const began = performance.now() + wait;
      drawScout(legs[0].who === "scout" ? placeOn(legs[0].way, legs[0].from) : null);
      const travel = (now: number) => {
        const share = Math.max(0, Math.min(1, (now - began) / span));
        let far = ease(share) * total;
        let leg = 0;
        while (leg < legs.length - 1 && far > lengths[leg]) {
          far -= lengths[leg];
          leg += 1;
        }
        const { who, way, from, to } = legs[leg];
        const place = from + Math.sign(to - from) * Math.min(far, lengths[leg]);
        if (who === "train") draw(way, place, letters);
        else {
          if (leg === 0 || legs[leg - 1].who === "train") {
            const stop = standing(network, pose);
            draw(stop.way, stop.far, letters);
          }
          drawScout(placeOn(way, place));
        }
        if (share < 1) frame = requestAnimationFrame(travel);
        else arrive();
      };
      frame = requestAnimationFrame(travel);
    }
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [network, journey, text, at, moves, settled]);

  return (
    <g className={s.train} aria-hidden="true">
      {Array.from({ length: MOST_CARS }, (_, index) => MOST_CARS - 1 - index).map((nth) => {
        const place = first.cars[nth];
        return (
          <g
            key={nth}
            ref={(element) => {
              cars.current[nth] = element;
            }}
            transform={place ? spot(place) : undefined}
            style={place ? undefined : { display: "none" }}
          >
            <rect x={-CAR / 2} y={-CAR / 2} width={CAR} height={CAR} rx="2.5" />
            <text y="5.6" textAnchor="middle" transform={place ? upright(place) : undefined}>
              {place ? show(first.letters[first.letters.length - 1 - nth]) : ""}
            </text>
          </g>
        );
      })}
      <g ref={scout} className={s.scout} transform={first.scout ? `translate(${first.scout[0].toFixed(1)} ${first.scout[1].toFixed(1)})` : undefined} style={first.scout ? undefined : { display: "none" }}>
        <circle r="9.5" />
        <circle r="3.5" />
      </g>
      <g ref={engine} data-engine="" className={s.engine} transform={spot(first.engine)}>
        <path d="M-12 -10.5H5L14 0 5 10.5H-12z" />
        <circle cx="4.5" r="3.4" />
      </g>
    </g>
  );
}
