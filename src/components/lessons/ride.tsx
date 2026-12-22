"use client";

import { useMemo, useState } from "react";
import { Controls, Tell } from "@/components/rail/controls";
import { Platform } from "@/components/rail/platform";
import rail from "@/components/rail/rail.module.css";
import { Track } from "@/components/rail/track";
import { usePlayer } from "@/components/rail/use-player";
import { useTrainKeys } from "@/components/rail/use-train-keys";
import { t } from "@/i18n";
import type { Line } from "@/lib/rail/line";
import { type Journey, run } from "@/lib/rail/stepper";
import { heatAt, sceneAt, type Trip } from "@/lib/rail/trip";
import { useLocale } from "@/use-locale";
import s from "./lessons.module.css";

const nowhere: Journey = { steps: [], count: 0, backs: 0, tries: [], arrival: null, over: false };

/** The line of a pattern with the train that carries one text along it. */
export function Ride({ trip, pattern, text, from }: { trip: Trip; pattern: string; text: string; from: number }) {
  useLocale();
  // While a pattern is being typed, the last good line stays.
  const [good, setGood] = useState<Line | null>(trip.ok ? trip.line : null);
  if (trip.ok && trip.line !== good) setGood(trip.line);
  const program = trip.ok && pattern ? trip.program : null;
  const journey = useMemo(() => (program ? run(program, text, { from, limit: 1500 }) : nowhere), [program, text, from]);
  const player = usePlayer(journey);
  useTrainKeys(player, program !== null && journey.count > 0);
  const { shown } = player;
  const { steps } = journey;
  const line = trip.ok ? trip.line : good;
  const step = steps[shown];
  const sight = {
    at: step?.at ?? -1,
    mark: step?.mark ?? -1,
    fits: Boolean(step && step.to >= 0),
    heat: line && program ? heatAt(line, journey, shown) : [],
    end: shown >= steps.length && steps.length ? (journey.arrival ? ("arrived" as const) : ("stopped" as const)) : null,
  };
  return (
    <section className={s.ride} aria-label={t("Line")} data-dim={!trip.ok || undefined}>
      {line && pattern ? <Track line={line} journey={journey} text={text} player={player} sight={sight} /> : <p className={s.empty}>{t("Your pattern is drawn here as a line, and the train carries one of the texts along it.")}</p>}
      <div className={s.platform}>
        <div className={rail.edge} />
        <div className={s.inside}>
          <Platform text={text} scene={sceneAt(journey, text, shown)} />
          {program ? (
            <>
              <Controls journey={journey} player={player} />
              {line ? <Tell line={line} journey={journey} text={text} at={shown} live={!player.playing} /> : null}
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
