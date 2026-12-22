"use client";

import { ChevronLeft, ChevronRight, ChevronUp, CircleCheck, Maximize2, TriangleAlert } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { Controls, Tell } from "@/components/rail/controls";
import { NetworkMap, type Sight } from "@/components/rail/network-map";
import { Platform } from "@/components/rail/platform";
import rail from "@/components/rail/rail.module.css";
import { Train } from "@/components/rail/train";
import { type Player, usePlayer } from "@/components/rail/use-player";
import { useTrainKeys } from "@/components/rail/use-train-keys";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { type Gap, type Line } from "@/lib/rail/line";
import { type Network, survey } from "@/lib/rail/network";
import { type Journey, run } from "@/lib/rail/stepper";
import { heatAt, sceneAt } from "@/lib/rail/trip";
import type { MatchResult } from "@/lib/regex/engine";
import { useLocale } from "@/use-locale";
import { useLab, useLit } from "./lab";
import s from "./line-view.module.css";

/** So many steps are kept to be shown one by one. */
const MOST = 4000;
const nowhere: Journey = { steps: [], count: 0, backs: 0, tries: [], arrival: null, over: false };

/** Before the page knows its width, the style sheet picks one of these. */
const rooms = [
  { room: 1180, name: s.wide },
  { room: 640, name: s.middle },
  { room: 400, name: s.narrow },
];

function useWidth(box: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [box]);
  return width;
}

/** Where the search for a match begins: after the one before it, and one character on when that was empty. */
function startAfter(text: string, before: MatchResult | undefined, flags: string): number {
  if (!before) return 0;
  if (before.end > before.index) return before.end;
  const code = text.codePointAt(before.end) ?? 0;
  return before.end + (/[uv]/.test(flags) && code > 0xffff ? 2 : 1);
}

/** What the journey found and what the browser found: true when it is the same, false when not, null when nobody knows. */
function agree(journey: Journey, match: MatchResult | undefined): boolean | null {
  const { arrival, over } = journey;
  if (over) return null;
  if (!arrival || !match) return !arrival && !match;
  if (arrival.index !== match.index || arrival.end !== match.end) return false;
  return match.groups.every((group, nth) => (group ? group.start === arrival.caps[2 * nth] && group.end === arrival.caps[2 * nth + 1] : arrival.caps[2 * nth] === -1));
}

const gapText = (gap: Gap): string =>
  gap === "strings" ? t("Classes that contain whole strings are not part of the step view.") : gap === "half" ? t("Without the u flag this browser repeats only half of the emoji. The step view does not show that.") : t("This pattern is too long to be drawn as a line.");

/** A piece of a long text around the train, in steps, so that it does not slide under the reader's eyes. */
function piece(text: string, focus: number): { text: string; start: number; more: boolean } {
  if (text.length <= 260) return { text, start: 0, more: false };
  let start = Math.max(0, Math.floor((focus - 30) / 80) * 80);
  const code = text.charCodeAt(start);
  if (code >= 0xdc00 && code <= 0xdfff) start -= 1;
  return { text: text.slice(start, start + 220), start, more: true };
}

function LineMap({ line, journey, text, player, sight, onFull, onHide }: { line: Line; journey: Journey; text: string; player: Player; sight: Sight; onFull: () => void; onHide: () => void }) {
  const lang = useLocale();
  const { span, light, pin } = useLit();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const scale = width !== null && width < 700 ? 0.9 : 1;
  const shown = useMemo(() => {
    void lang;
    if (width === null) return rooms.map(({ room, name }) => ({ name, network: survey(line, { width: room }) }));
    return [{ name: "", network: survey(line, { width: Math.max(300, width / scale) }) }];
  }, [line, width, scale, lang]);
  const wide = width !== null && shown[0].network.width * scale > width + 1;
  return (
    <div className={s.map} ref={box} data-wide={wide || undefined}>
      <div className={s.scroll} tabIndex={wide ? 0 : undefined} role={wide ? "group" : undefined} aria-label={wide ? t("The pattern as a railway line") : undefined}>
        {shown.map(({ name, network }) => (
          <div key={name} className={name}>
            <NetworkMap line={line} network={network} sight={sight} lit={span} onLight={light} onPick={pin} scale={scale} bleed={!wide} className={s.svg}>
              <Train network={network} journey={journey} text={text} player={player} speed={journey.steps.length > 400 ? 2.5 : 1} />
            </NetworkMap>
          </div>
        ))}
      </div>
      <div className={s.corner}>
        <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare}`} onClick={onFull} aria-label={t("Open full size")} title={t("Open full size")}>
          <Maximize2 size={19} aria-hidden="true" />
        </button>
        <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare}`} onClick={onHide} aria-label={t("Hide the line")} title={t("Hide the line")}>
          <ChevronUp size={22} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The pattern as a line, and the train that carries a match along it step by step. */
export function LineView({ onFull, onHide }: { onFull: () => void; onHide: () => void }) {
  useLocale();
  const { work, trip, result, fresh, chosen, choose, departure, guest, invite } = useLab();
  const { pattern, flags, text } = work;
  // An invalid pattern keeps the last good line, but nothing runs on it.
  const [good, setGood] = useState<Line | null>(trip.ok && pattern ? trip.line : null);
  if (trip.ok && pattern && trip.line !== good) setGood(trip.line);
  const line = trip.ok ? (pattern ? trip.line : null) : good;
  const program = trip.ok && pattern ? trip.program : null;

  const matches = result?.matches;
  const subject = guest ?? text;
  const match = guest === null ? matches?.[chosen] : undefined;
  const from = guest === null && chosen ? startAfter(text, matches?.[chosen - 1], flags) : 0;
  const { journey, skipped } = useMemo(() => {
    if (!program) return { journey: nowhere, skipped: 0 };
    const whole = run(program, subject, { from, limit: MOST });
    // A match far into a long text: what comes before it is left out.
    if (whole.over && match && match.index > from) return { journey: run(program, subject, { from: match.index, limit: MOST }), skipped: match.index - from };
    return { journey: whole, skipped: 0 };
  }, [program, subject, from, match]);

  const player = usePlayer(journey);
  useTrainKeys(player, program !== null && journey.count > 0);
  const { shown, depart } = player;
  const sent = useRef(0);
  useEffect(() => {
    if (sent.current === departure) return;
    sent.current = departure;
    // This part may have been folded away for a while: an old departure is over.
    if (performance.now() - departure < 1000) depart();
  }, [departure, depart]);
  const last = journey.steps.length;
  const step = journey.steps[shown];
  const sight = useMemo<Sight>(
    () => ({
      at: step?.at ?? -1,
      mark: step?.mark ?? -1,
      fits: Boolean(step && step.to >= 0),
      heat: line && program ? heatAt(line, journey, shown) : [],
      end: shown >= last && last ? (journey.arrival ? "arrived" : "stopped") : null,
    }),
    [step, line, program, journey, shown, last],
  );
  const scene = sceneAt(journey, subject, shown);
  const stretch = piece(subject, scene.asked?.[0] ?? scene.to);
  const verdict = program && fresh && guest === null ? agree(journey, match) : null;
  const total = matches?.length ?? 0;

  if (!line) {
    return (
      <section className={s.band} aria-label={t("Line")}>
        <p className={`${s.empty} wrap`}>{pattern ? t("Once the pattern is valid, its line stands here.") : t("Type a pattern, and its line is drawn here. Your text then travels along it.")}</p>
      </section>
    );
  }
  /** Which match this is, and the way to the others. */
  const turns = (
    <div className={s.turns} data-user-content="">
      {skipped ? <p className={s.note}>{plural(skipped, "{number} character before it is left out", "{number} characters before it are left out", { number: skipped.toLocaleString(locale()) })}</p> : null}
      {guest !== null ? (
        <>
          <p>{t("One line on its own")}</p>
          <button type="button" className={s.link} onClick={() => invite(null)}>
            {t("Back to your text")}
          </button>
        </>
      ) : total > 1 ? (
        <>
          <button type="button" className={s.turn} onClick={() => choose(chosen - 1)} disabled={chosen === 0} aria-label={t("Match before")} title={t("Match before")}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <p aria-live="polite">{t("Match {n} of {count}", { n: chosen + 1, count: total.toLocaleString(locale()) })}</p>
          <button type="button" className={s.turn} onClick={() => choose(chosen + 1)} disabled={chosen >= total - 1} aria-label={t("Next match")} title={t("Next match")}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
  return (
    <section className={s.band} aria-label={t("Line")} data-dim={!trip.ok || undefined}>
      <LineMap line={line} journey={journey} text={subject} player={player} sight={sight} onFull={onFull} onHide={onHide} />
      <div className={s.platform}>
        <div className={rail.edge} />
        <div className={`${s.inside} wrap`}>
          {program ? (
            <>
              <div className={s.tiles}>
                <Platform text={stretch.text} start={stretch.start} scene={scene} />
              </div>
              <Controls journey={journey} player={player} />
              <div className={s.tell}>
                <Tell line={line} journey={journey} text={subject} at={shown} live={!player.playing} />
                {verdict === true && shown >= last ? (
                  <p className={s.same} data-user-content="">
                    <CircleCheck size={18} aria-hidden="true" />
                    {t("This browser’s own engine finds the same.")}
                  </p>
                ) : verdict === false ? (
                  <p className={s.other} role="alert" data-user-content="">
                    <TriangleAlert size={18} aria-hidden="true" />
                    {t("This browser’s own engine finds something else here. Trust the list of matches, not this journey.")}
                  </p>
                ) : null}
                {turns}
              </div>
            </>
          ) : trip.ok ? (
            <p className={s.gap} data-user-content="">
              {[...trip.line.gaps.map(gapText), t("The matches below are right all the same: they come from this browser’s own engine.")].join(" ")}
            </p>
          ) : (
            <p className={s.gap}>{t("The pattern has an error. This is the line before it.")}</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The whole line in a window of its own, without the train. */
export function WholeLine({ network, line }: { network: Network; line: Line }) {
  return (
    <div className={s.whole} tabIndex={0} role="group" aria-label={t("The pattern as a railway line")}>
      <NetworkMap line={line} network={network} scale={1.1} />
    </div>
  );
}
