"use client";

import { CircleAlert, TriangleAlert } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { PatternField } from "@/components/pattern/pattern-field";
import { Menu } from "@/components/ui/menu";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { type ExplainItem, explainItemAt } from "@/lib/regex/explain";
import { FLAGS, toggleFlag } from "@/lib/regex/flags";
import { useLocale } from "@/use-locale";
import { useLab, useLit } from "./lab";
import s from "./sign.module.css";

/** The line of the explanation for exactly this part, or the closest one around it. */
export function itemFor(items: ExplainItem[], start: number, end: number): ExplainItem | null {
  const exact = (list: ExplainItem[]): ExplainItem | null => {
    for (const item of list) {
      if (item.start === start && item.end === end) return item;
      if (start >= item.start && end <= item.end) return exact(item.children) ?? null;
    }
    return null;
  };
  return exact(items) ?? explainItemAt(items, start);
}

const clip = (text: string, most = 28) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

/** The board that carries the pattern, with its flags, and one line below that explains what is pointed at. */
export function Sign({ field, drawn, onChecks }: { field: RefObject<HTMLTextAreaElement | null>; /** True when the line is shown below. */ drawn: boolean; onChecks: () => void }) {
  useLocale();
  const { work, edit, items, problem, outcome, warnings, trip } = useLab();
  const { span, light } = useLit();
  const [caret, setCaret] = useState<number | null>(null);
  const [flag, setFlag] = useState<string | null>(null);
  const { pattern, flags } = work;
  const refused = outcome && !outcome.ok && "error" in outcome && !problem ? outcome.error : null;
  const shown = span ? itemFor(items, span.start, span.end) : caret ? explainItemAt(items, caret - 1) : null;
  const pointed = FLAGS.find((one) => one.flag === flag);
  const board = useRef<HTMLDivElement>(null);

  // A long pattern takes several rows. What stands below the board while the page scrolls has to know.
  useEffect(() => {
    const element = board.current;
    if (!element) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--sign-height", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--sign-height");
    };
  }, []);

  const toggle = (one: string) => edit({ flags: toggleFlag(flags, one) });
  return (
    <section className={s.sign} aria-label={t("Pattern")}>
      <div className={s.board} ref={board}>
        <div className={`${s.inner} wrap`}>
          <label htmlFor="pattern">Pattern</label>
          <PatternField
            id="pattern"
            field={field}
            value={pattern}
            flags={flags}
            onChange={(next) => edit({ pattern: next }, "pattern")}
            lit={span}
            error={problem}
            onHover={(at) => light(at === null ? null : explainItemAt(items, at))}
            onCaret={setCaret}
            placeholder={t("Type a regular expression")}
            describedBy="pattern-hint"
            className={s.field}
          />
          <div className={s.flags} role="group" aria-label={t("Flags")}>
            {FLAGS.map((one) => (
              <button
                key={one.flag}
                type="button"
                aria-pressed={flags.includes(one.flag)}
                aria-label={`${one.flag}, ${t(one.name)}`}
                aria-describedby={flag === one.flag ? "pattern-hint" : undefined}
                translate="no"
                onClick={() => toggle(one.flag)}
                onPointerEnter={() => setFlag(one.flag)}
                onPointerLeave={() => setFlag(null)}
                onFocus={() => setFlag(one.flag)}
                onBlur={() => setFlag(null)}
              >
                {one.flag}
              </button>
            ))}
          </div>
          <div className={s.few}>
            <Menu
              className={s.open}
              name={t("Flags")}
              label={
                <>
                  <span>Flags</span> <b translate="no">{flags || "–"}</b>
                </>
              }
            >
              {FLAGS.map((one) => (
                <button key={one.flag} type="button" className={s.row} aria-pressed={flags.includes(one.flag)} onClick={() => toggle(one.flag)}>
                  <b translate="no">{one.flag}</b>
                  <span>
                    <strong>{t(one.name)}</strong> <span>{t(one.summary)}</span>
                  </span>
                </button>
              ))}
            </Menu>
          </div>
        </div>
      </div>
      <div className={`${s.under} wrap`} data-drawn={(drawn && pattern !== "") || undefined} data-user-content="">
        {problem || refused ? (
          <p id="pattern-hint" role="alert" className={s.problem}>
            <CircleAlert size={20} aria-hidden="true" />
            <span>
              {problem ? (
                <>
                  <strong>{t("Position {n}", { n: problem.index + 1 })}</strong> {problem.message}
                </>
              ) : (
                <>
                  <strong>{t("Your browser rejected the pattern:")}</strong> {t(refused ?? "")}
                </>
              )}
            </span>
          </p>
        ) : (
          <p id="pattern-hint" className={s.hint} data-general={!(pointed || shown?.source) || undefined}>
            {pointed ? (
              <>
                <code translate="no">{pointed.flag}</code> {t(pointed.summary)}
              </>
            ) : shown?.source ? (
              <>
                <code dir="ltr" translate="no">
                  {clip(shown.source)}
                </code>{" "}
                {shown.text}
              </>
            ) : pattern ? (
              <>
                {t("Point at a part of the pattern, or move the caret through it, to read what it does.")} {drawn && trip.ok && trip.program && !warnings.length ? <span className={s.numbers}>{t("The numbers at the stops count how often each one was tried.")}</span> : null}
              </>
            ) : null}
          </p>
        )}
        {warnings.length ? (
          <button type="button" className={`${ui.button} ${ui.small} ${s.checks}`} onClick={onChecks}>
            <TriangleAlert size={17} aria-hidden="true" />
            {plural(warnings.length, "{count} thing to check", "{count} things to check")}
          </button>
        ) : null}
      </div>
    </section>
  );
}
