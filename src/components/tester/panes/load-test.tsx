"use client";

import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { type Growth, type Strain, textOf } from "@/lib/rail/strain";
import { useLocale } from "@/use-locale";
import { useLab } from "../lab";
import { useAnswer } from "../use-answer";
import { visible } from "./example-texts";
import s from "./panes.module.css";

const titles: Record<Growth, string> = {
  flat: "Holds under load",
  steady: "Holds under load",
  square: "Slow with long texts",
  steep: "Very slow with long texts",
  runaway: "Runs away",
};
/** The number in the sentence, and what no computer gets through before a search is stopped. */
const BILLION = 1e9;
const ENDLESS = 5e10;

/** Rounds after which a runaway needs more steps than that. */
function roundsTo(strain: Strain, steps: number): number {
  const last = strain.points[strain.points.length - 1];
  return last.times + Math.max(0, Math.ceil(Math.log(steps / last.steps) / Math.log(strain.factor)));
}

/** How the number of steps grows with the text, counted on the hardest text that was found. */
export function LoadTest({ onWatch, onText }: { onWatch: (text: string) => void; onText: () => void }) {
  const lang = useLocale();
  const { work, load } = useLab();
  const { pattern, flags } = work;
  const { answer, fresh } = useAnswer({ ask: "strain", pattern, flags });
  const number = (value: number, digits = 0) => value.toLocaleString(lang, { maximumFractionDigits: digits });

  const words = ({ growth, factor, points }: Strain): string => {
    const factorText = number(factor, 1);
    if (growth === "flat") return t("Even {count} rounds take no more steps than a few.", { count: number(points[points.length - 1].times) });
    if (growth === "steady") return t("Twice the text takes twice the steps.");
    if (growth === "square") return t("Twice the text takes four times the steps. In a line of text nobody notices, in a large file it takes a while.");
    if (growth === "steep") return t("Twice the text takes about {factor} times the steps.", { factor: factorText });
    return "";
  };
  let result = null;
  if (answer === undefined) result = <p className={s.note}>{t("Looking for a text that is hard for this pattern…")}</p>;
  else if (answer === null) result = <p>{t("The step view does not cover this pattern, so its steps cannot be counted.")}</p>;
  else if (answer === "late") result = <p>{t("This took too long on this device and was stopped.")}</p>;
  else if (answer === "none") result = <p>{t("Nothing in this pattern repeats more or less often, so there is no text that is hard for it.")}</p>;
  else {
    const { points, growth, factor, before, again, after, tried } = answer;
    const last = points[points.length - 1];
    const calm = [...points].reverse().find(({ steps }) => steps <= 3000) ?? points[0];
    const hard = growth === "runaway" ? roundsTo(answer, ENDLESS) : last.times;
    const billion = growth === "runaway" ? roundsTo(answer, BILLION) : 0;
    const curve = points.map(({ times, steps }) => `${times / last.times},${1 - steps / last.steps}`).join(" ");
    result = (
      <>
        <h3 data-growth={growth}>{t(titles[growth])}</h3>
        <p>
          {growth === "runaway"
            ? t("Each further round takes about {factor} times the steps. A text of {count} characters already needs more than a billion.", { factor: number(factor, 1), count: number(textOf(answer, billion).length) })
            : words(answer)}
        </p>
        <figure className={s.growth} data-growth={growth}>
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={`0,1 ${curve}`} />
          </svg>
          <figcaption>
            <span>{plural(last.steps, "{number} step", "{number} steps", { number: number(last.steps) })}</span>
            <span>{plural(last.times, "{number} round", "{number} rounds", { number: number(last.times) })}</span>
          </figcaption>
        </figure>
        <p>
          {plural(tried, "The text that was tried:", "The hardest of {count} texts that were tried:")}{" "}
          <code className={s.hard} dir="ltr" translate="no">
            {before ? <span>{visible(before)}</span> : null}
            <mark>{visible(again)}</mark>
            <b>× {number(hard)}</b>
            {after ? <span>{visible(after)}</span> : null}
          </code>
        </p>
        <div className={s.row}>
          <button
            type="button"
            className={`${ui.button} ${ui.small}`}
            onClick={() => {
              load({ ...work, text: textOf(answer, hard) }, t("The hardest text is in the text field"));
              onText();
            }}
          >
            {t("Try it in this browser")}
          </button>
          <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => onWatch(textOf(answer, calm.times))}>
            {t("Send the train along a short one")}
          </button>
        </div>
        <p className={s.note}>{t("The steps are counted, not guessed. Still, this is a test and no proof: another text may be harder.")}</p>
      </>
    );
  }
  return (
    <section className={s.load} data-old={(!fresh && answer !== undefined) || undefined} aria-labelledby="load-test">
      <h2 id="load-test" className={s.sub}>
        {t("Load test")}
      </h2>
      <div aria-live="polite">{result}</div>
    </section>
  );
}
