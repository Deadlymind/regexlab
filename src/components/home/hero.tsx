"use client";

import Link from "next/link";
import { type ReactNode, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PatternField } from "@/components/pattern/pattern-field";
import { Controls, Tell } from "@/components/rail/controls";
import { NetworkMap } from "@/components/rail/network-map";
import { Platform } from "@/components/rail/platform";
import rail from "@/components/rail/rail.module.css";
import { Train } from "@/components/rail/train";
import { useFollow } from "@/components/rail/use-follow";
import { usePlayer } from "@/components/rail/use-player";
import { useTrainKeys } from "@/components/rail/use-train-keys";
import ui from "@/components/ui/ui.module.css";
import { t } from "@/i18n";
import { survey } from "@/lib/rail/network";
import { type Journey, run } from "@/lib/rail/stepper";
import { heatAt, planTrip, sceneAt, type Trip } from "@/lib/rail/trip";
import { encodeShare } from "@/lib/regex/share";
import { EMPTY_STATE } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import s from "./hero.module.css";

const sample = { pattern: String.raw`\d{1,2}:\d\d [a-z]+ing (?:now|late)`, text: "9:45 arriving late" };
/** The page opens in the middle of the journey: “ing” is asked for, and the train has gone too far. */
const opening = 14;

/** How wide the line may be drawn before it goes on in the next row, for each width of window. */
const layouts = [
  { id: "wide", query: "(min-width: 1080px)", room: 800, name: s.wide },
  { id: "middle", query: "(min-width: 700px) and (max-width: 1079.98px)", room: 570, name: s.middle },
  { id: "narrow", query: "(max-width: 699.98px)", room: 400, name: s.narrow },
] as const;

const listen = (told: () => void) => {
  const lists = layouts.map((layout) => window.matchMedia(layout.query));
  for (const list of lists) list.addEventListener("change", told);
  return () => {
    for (const list of lists) list.removeEventListener("change", told);
  };
};
const chosen = () => layouts.findIndex((layout) => window.matchMedia(layout.query).matches);
/** The page is built without knowing the window: then all of them are there, and the style sheet picks one. */
const every = () => -1;

const nowhere: Journey = { steps: [], count: 0, backs: 0, tries: [], arrival: null, over: false };

export function Hero({ children }: { children: ReactNode }) {
  const lang = useLocale();
  const [pattern, setPattern] = useState(sample.pattern);
  const [text, setText] = useState(sample.text);
  const trip = useMemo(() => planTrip(pattern, ""), [pattern]);
  // While a pattern is being typed it is often wrong for a moment. The last good line stays then.
  const [good, setGood] = useState<Extract<Trip, { ok: true }> | null>(trip.ok ? trip : null);
  if (trip.ok && trip !== good) setGood(trip);
  const shown = trip.ok ? trip : good;
  const journey = useMemo(() => (shown?.program ? run(shown.program, text, { limit: 2000 }) : nowhere), [shown, text]);
  const player = usePlayer(journey, opening);
  const layout = useSyncExternalStore(listen, chosen, every);
  // The names on the signs are translated, so the line is drawn anew for each language.
  const maps = useMemo(() => {
    void lang;
    return shown ? layouts.map((one) => ({ ...one, network: survey(shown.line, { width: one.room }) })) : [];
  }, [shown, lang]);

  const map = useRef<HTMLDivElement>(null);
  useFollow(map, "[data-wide]", maps[layout]?.network, journey, text, player);

  const step = journey.steps[player.shown];
  const sight = {
    at: step?.at ?? -1,
    mark: step?.mark ?? -1,
    fits: Boolean(step && step.to >= 0),
    heat: shown ? heatAt(shown.line, journey, player.shown) : [],
    end: player.shown >= journey.steps.length && journey.steps.length ? (journey.arrival ? ("arrived" as const) : ("stopped" as const)) : null,
  };

  useTrainKeys(player, journey.count > 0);

  const open = `/tester/#${encodeShare({ ...EMPTY_STATE, pattern, flags: "", text })}`;
  return (
    <section className={s.hero}>
      <div className="wrap">
        {children}
        <div className={s.board}>
          <label htmlFor="line-pattern">Pattern</label>
          <PatternField id="line-pattern" value={pattern} flags="" onChange={setPattern} error={trip.ok ? null : trip} placeholder={t("Type a regular expression")} describedBy="line-problem" className={s.field} />
          <Link href={open} className={ui.button}>
            Open in the tester
          </Link>
        </div>
        <p id="line-problem" className={s.problem} role="status">
          {trip.ok ? (shown?.program ? "" : t("The step view does not cover this pattern. The tester runs it all the same.")) : trip.message}
        </p>
      </div>
      <div className={s.map} ref={map} data-dim={!trip.ok || undefined}>
        {shown
          ? maps.map(({ id, name, room, network }, index) =>
              layout === -1 || layout === index ? (
                <div key={id} className={name} data-wide={network.width > room || undefined}>
                  <NetworkMap line={shown.line} network={network} sight={sight} bleed={network.width <= room} className={s.svg}>
                    <Train network={network} journey={journey} text={text} player={player} />
                  </NetworkMap>
                </div>
              ) : null,
            )
          : null}
      </div>
      <div className={s.platform}>
        <div className={rail.edge} />
        <div className={`${s.inside} wrap`}>
          <Platform text={text} scene={sceneAt(journey, text, player.shown)} onText={setText} />
          <Controls journey={journey} player={player} />
          {shown ? <Tell line={shown.line} journey={journey} text={text} at={player.shown} live={!player.playing} /> : null}
        </div>
      </div>
    </section>
  );
}
