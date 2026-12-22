"use client";

import { Pause, Play, StepBack, StepForward } from "lucide-react";
import { memo, type MouseEvent, useMemo, useRef } from "react";
import { plural, t } from "@/i18n";
import type { Line } from "@/lib/rail/line";
import type { Journey } from "@/lib/rail/stepper";
import { tell } from "@/lib/rail/trip";
import { useLocale } from "@/use-locale";
import s from "./rail.module.css";
import type { Player } from "./use-player";

/**
 * A graphic timetable, as railways draw them: time goes to the right, the way upwards. Here a step is
 * the time and the place in the text is the way, so every back-up is a dip in the curve.
 */
const Curve = memo(function Curve({ journey, until }: { journey: Journey; until: number }) {
  const { points, height } = useMemo(() => {
    const places = journey.steps.map((step) => Math.max(step.pos, step.to));
    const low = Math.min(...places, 0);
    const high = Math.max(...places, low + 1);
    return { points: places.map((place, step) => `${step + 1},${high - place}`), height: high - low };
  }, [journey]);
  const width = Math.max(1, journey.steps.length + 1);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(" ")} />
      <polyline className={s.run} points={points.slice(0, until + 1).join(" ")} />
    </svg>
  );
});

export function Timetable({ journey, player }: { journey: Journey; player: Player }) {
  useLocale();
  const { last, shown, seek } = player;
  return (
    <div className={s.timetable} data-user-content="">
      <Curve journey={journey} until={Math.min(shown, last - 1)} />
      <span className={s.hand} style={{ insetInlineStart: `${(100 * (shown + 1)) / (last + 1)}%` }} />
      <span className={s.where} aria-hidden="true">
        {Math.min(shown + 1, last)}/{last}
      </span>
      <input type="range" min={-1} max={last} step={1} value={shown} onChange={(event) => seek(Number(event.target.value))} aria-label={t("Step")} aria-valuetext={place(player)} />
    </div>
  );
}

function place({ shown, last }: Player): string {
  if (shown < 0) return plural(last, "{count} step", "{count} steps");
  return t("Step {step} of {all}", { step: Math.min(shown + 1, last), all: last });
}

/** Go, a step in each direction, the timetable, and how far the train is. */
export function Controls({ journey, player, backs = true }: { journey: Journey; player: Player; backs?: boolean }) {
  useLocale();
  const { playing, shown, last, toggle, step } = player;
  const pressed = useRef(0);
  /** The second half of a double click does not stop the train that the first half has sent off. */
  const go = (event: MouseEvent) => {
    const soon = event.detail > 0 && event.timeStamp - pressed.current < 400;
    pressed.current = event.timeStamp;
    if (!(playing && soon)) toggle();
  };
  return (
    <div className={s.controls}>
      <button type="button" className={s.go} onClick={go}>
        {playing ? <Pause size={20} fill="currentColor" aria-hidden="true" /> : <Play size={20} fill="currentColor" aria-hidden="true" />}
        <span>{playing ? t("Pause") : t("Go")}</span>
      </button>
      <button type="button" className={s.nudge} onClick={() => step(-1)} disabled={shown < 0} aria-label={t("One step back")} title={t("One step back")}>
        <StepBack size={20} aria-hidden="true" />
      </button>
      <button type="button" className={s.nudge} onClick={() => step(1)} disabled={shown >= last} aria-label={t("One step on")} title={t("One step on")}>
        <StepForward size={20} aria-hidden="true" />
      </button>
      <Timetable journey={journey} player={player} />
      <p className={s.count}>
        <span>{place(player)}</span>
        {backs ? (
          <>
            <br />
            <span>{plural(journey.backs, "{count} back-up", "{count} back-ups")}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

/** The sentence that says what happens at this step. */
export function Tell({ line, journey, text, at, live }: { line: Line; journey: Journey; text: string; at: number; /** False while the train runs: nobody wants every step read out then. */ live: boolean }) {
  useLocale();
  const { tone, now, then } = tell(line, journey, text, at);
  return (
    <p className={s.tell} data-tone={tone} data-user-content="" aria-live={live ? "polite" : "off"}>
      <strong>{now}</strong>
      {then ? <span>{then}</span> : null}
    </p>
  );
}
