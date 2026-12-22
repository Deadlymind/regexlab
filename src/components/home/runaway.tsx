"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { PatternText } from "@/components/pattern/pattern-field";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { Counter } from "@/lib/rail/counter";
import { tamePattern, wildPattern } from "@/lib/rail/growth";
import { encodeShare } from "@/lib/regex/share";
import { EMPTY_STATE } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import s from "./runaway.module.css";

/** Steps for one letter, two letters, and so on. */
export interface Runs {
  wild: number[];
  tame: number[];
}

/** Two patterns that mean the same. One of them needs twice the steps for each letter more. */
export function Runaway({ wild, tame }: Runs) {
  const lang = useLocale();
  const [letters, setLetters] = useState(14);
  const [took, setTook] = useState<{ letters: number; ms: number } | null>(null);
  const counter = useRef<Counter | null>(null);
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(wait.current);
      counter.current?.close();
    },
    [],
  );
  const change = (next: number) => {
    setLetters(next);
    clearTimeout(wait.current);
    counter.current?.stop();
    // Once the slider rests, this device counts for itself.
    wait.current = setTimeout(() => {
      counter.current ??= new Counter();
      counter.current.count({ pattern: wildPattern, flags: "", texts: ["a".repeat(next)], limit: 1e8 }, (count) => setTook({ letters: next, ms: count.took }));
    }, 250);
  };

  const all = wild.length;
  const top = wild[all - 1];
  const x = (nth: number) => (nth - 0.5) / all;
  const high = (steps: number) => steps / top;
  const curve = (steps: readonly number[]) => [`0,1`, ...steps.map((count, index) => `${x(index + 1)},${1 - high(count)}`)].join(" ");
  const now = wild[letters - 1];
  const next = wild[Math.min(all, letters + 1) - 1];
  const before = wild[Math.max(1, letters - 1) - 1];
  const number = (value: number) => value.toLocaleString(lang);
  const seconds = took && took.letters === letters ? took.ms / 1000 : null;
  // From the station before to the station after: the train leans into the climb.
  const lean = { "--dx": ((letters < all ? 1 : 0) + (letters > 1 ? 1 : 0)) / all, "--dy": high(next) - high(before) };
  return (
    <section className={s.runaway} aria-labelledby="runaway">
      <div className={s.chart} aria-hidden="true">
        <svg viewBox="0 0 1 1" preserveAspectRatio="none">
          <polyline className={s.tame} points={`0,1 ${tame.map((count, index) => `${x(index + 1)},${1 - high(count)}`).join(" ")} 1,1`} />
          <polyline className={s.wild} points={curve(wild)} />
        </svg>
        {wild.map((count, index) => (
          <i key={index} className={s.stop} style={{ insetInlineStart: `${100 * x(index + 1)}%`, bottom: `${100 * high(count)}%` }} />
        ))}
        <svg className={s.engine} viewBox="-16 -14 34 28" style={{ insetInlineStart: `${100 * x(letters)}%`, bottom: `${100 * high(now)}%`, ...lean } as CSSProperties}>
          <path d="M-12 -10.5H5L14 0 5 10.5H-12z" />
          <circle cx="4.5" r="3.4" />
        </svg>
      </div>
      <div className={`${s.words} wrap`}>
        <h2 id="runaway">One letter more, twice the steps</h2>
        <p>
          Both patterns look for some letters a and then a b. Here the b is missing. The first one tries every way to share the letters out between its two loops before it gives up. That is how one line of text can freeze a server.
        </p>
        <dl className={s.counts} data-user-content="">
          <div data-line="0">
            <dt>
              <PatternText pattern={wildPattern} />
            </dt>
            <dd>
              <strong>{number(now)}</strong> <span>{plural(now, "step", "steps")}</span>
            </dd>
          </div>
          <div data-line="1">
            <dt>
              <PatternText pattern={tamePattern} />
            </dt>
            <dd>
              <strong>{number(tame[letters - 1])}</strong> <span>{plural(tame[letters - 1], "step", "steps")}</span>
            </dd>
          </div>
        </dl>
        <p className={s.took} role="status" data-user-content="">
          {seconds === null ? t("The curve is drawn to scale. Move the train along the text.") : t("Counted on this device in {seconds} seconds.", { seconds: seconds.toLocaleString(locale(), { maximumSignificantDigits: 2 }) })}
        </p>
        <Link href={`/tester/#${encodeShare({ ...EMPTY_STATE, pattern: wildPattern, flags: "", text: "a".repeat(32) })}`} className={`${ui.button} ${ui.main}`}>
          Let it run away in the tester
        </Link>
      </div>
      <div className={s.platform}>
        <div className={s.tiles} aria-hidden="true">
          {wild.map((_, index) => (
            <span key={index} data-on={index < letters || undefined}>
              a
            </span>
          ))}
        </div>
        <input type="range" min={1} max={all} step={1} value={letters} onChange={(event) => change(Number(event.target.value))} aria-label={t("Letters in the text")} aria-valuetext={plural(letters, "{count} letter", "{count} letters")} />
      </div>
    </section>
  );
}
