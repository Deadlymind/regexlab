"use client";

import { Check, Plus, RefreshCw, TramFront } from "lucide-react";
import { useState } from "react";
import ui from "@/components/ui/ui.module.css";
import { t } from "@/i18n";
import { newId, type TestCase } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import { fitting } from "../fitting";
import { useLab } from "../lab";
import { useAnswer } from "../use-answer";
import s from "./panes.module.css";

/** A text with everything that would not be seen: line breaks, tabs, and spaces at its ends or in a row. */
export const visible = (text: string): string =>
  text
    .replace(/^ +| +$| {2,}/g, (spaces) => "␣".repeat(spaces.length))
    .replaceAll("\r", "␍")
    .replaceAll("\n", "↵")
    .replaceAll("\t", "⇥");

function Example({ text, stops = null, expect, onWatch }: { text: string; stops?: number | null; expect: TestCase["expect"]; onWatch: (text: string) => void }) {
  const { work, edit } = useLab();
  const has = work.tests.some((test) => test.text === text);
  const lines = /[\r\n]/.test(text);
  const say = lines ? t("Tests are single lines. This text has a line break.") : has ? t("This is a test already.") : t("Add as a test");
  const head = stops === null ? text : text.slice(0, stops);
  const wrong = stops === null ? "" : String.fromCodePoint(...(stops < text.length ? [text.codePointAt(stops) as number] : []));
  return (
    <li>
      <code dir="ltr" translate="no">
        {visible(head)}
        {stops === null ? null : <mark data-end={!wrong || undefined}>{wrong === " " ? "␣" : visible(wrong)}</mark>}
        {stops === null ? null : visible(text.slice(stops + wrong.length))}
        {text ? null : <i>{t("nothing")}</i>}
      </code>
      <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare} ${ui.small}`} onClick={() => edit({ tests: [...work.tests, ...fitting([{ id: newId(), text, expect }], work.tests.length)] })} disabled={has || lines} aria-label={say} title={say}>
        {has ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
      </button>
      <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare} ${ui.small}`} onClick={() => onWatch(text)} aria-label={t("Send the train along this line")} title={t("Send the train along this line")}>
        <TramFront size={18} aria-hidden="true" />
      </button>
    </li>
  );
}

/** Texts made from the pattern itself: some that it matches, and some with one small mistake. */
export function ExampleTexts({ onWatch }: { onWatch: (text: string) => void }) {
  useLocale();
  const { work, edit, trip } = useLab();
  const { pattern, flags, tests } = work;
  const [seed, setSeed] = useState(1);
  const { answer, fresh } = useAnswer(pattern && trip.ok ? { ask: "examples", pattern, flags, seed } : null);
  if (!pattern || !trip.ok) return null;
  const made = answer && answer !== "late" ? answer : null;
  const open = made
    ? [...made.yes.map((text) => ({ text, expect: "match" as const })), ...made.no.map(({ text }) => ({ text, expect: "none" as const }))].filter(({ text }) => !/[\r\n]/.test(text) && !tests.some((test) => test.text === text))
    : [];
  return (
    <section className={s.examples} aria-labelledby="examples" data-old={(!fresh && made !== null) || undefined} data-user-content="">
      <div className={s.bar}>
        <h2 id="examples" className={s.sub}>
          {t("Examples from the pattern")}
        </h2>
        <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => setSeed(seed + 1)}>
          <RefreshCw size={16} aria-hidden="true" />
          {t("Another batch")}
        </button>
        <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => edit({ tests: [...tests, ...fitting(open.map((one) => ({ ...one, id: newId() })), tests.length)] })} disabled={!open.length}>
          <Plus size={17} aria-hidden="true" />
          {t("Add all as tests")}
        </button>
      </div>
      {answer === undefined ? <p className={s.note}>{t("Making examples…")}</p> : null}
      {answer === "late" ? <p className={s.note}>{t("This took too long on this device and was stopped.")}</p> : null}
      {made ? (
        <>
          <h3>{t("These match")}</h3>
          {made.yes.length ? (
            <ul>
              {made.yes.map((text) => (
                <Example key={text} text={text} expect="match" onWatch={onWatch} />
              ))}
            </ul>
          ) : (
            <p>{t("No text was found that this pattern matches. Perhaps it asks for something that cannot be.")}</p>
          )}
          {made.yes.length ? (
            <>
              <h3>{t("These nearly match")}</h3>
              {made.no.length ? (
                <>
                  <ul>
                    {made.no.map(({ text, stops }) => (
                      <Example key={text} text={text} stops={stops} expect="none" onWatch={onWatch} />
                    ))}
                  </ul>
                  <p className={s.note}>{t("Each has one mistake. The red mark is as far as the pattern gets.")}</p>
                </>
              ) : (
                <p>{t("Small mistakes make no difference to this pattern: it still finds something in each text.")}</p>
              )}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
