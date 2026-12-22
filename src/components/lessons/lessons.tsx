"use client";

import { Check, ChevronLeft, ChevronRight, Lightbulb, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PatternField, PatternText } from "@/components/pattern/pattern-field";
import { visible } from "@/components/tester/panes/example-texts";
import { useRun } from "@/components/tester/use-run";
import { Menu } from "@/components/ui/menu";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import { type Lesson, LESSONS, underLoad } from "@/lib/lessons/lessons";
import { forgetProgress, note, type Progress, restoreProgress, useProgress } from "@/lib/lessons/progress";
import { planTrip } from "@/lib/rail/trip";
import type { TestCase } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import s from "./lessons.module.css";
import { Ride } from "./ride";

const hear = (told: () => void) => {
  window.addEventListener("hashchange", told);
  return () => window.removeEventListener("hashchange", told);
};
const inAddress = () => LESSONS.findIndex((lesson) => `#${lesson.id}` === window.location.hash);
const never = () => () => {};

/** The lesson in the address; without one, the first that is not solved yet. */
function useLesson(progress: Progress): { index: number; awake: boolean } {
  const asked = useSyncExternalStore(hear, inAddress, () => -1);
  const awake = useSyncExternalStore(never, () => true, () => false);
  const [first, setFirst] = useState<number | null>(null);
  // Chosen once: the page does not run ahead when that lesson gets solved.
  if (awake && first === null) setFirst(Math.max(0, LESSONS.findIndex((lesson) => !progress[lesson.id]?.solved)));
  return { index: asked >= 0 ? asked : (first ?? 0), awake };
}

/** One line of text with a signal: green when it is where it belongs. */
function Line({ text, right, words, chosen, onRide }: { text: string; right: boolean | null; words: string; chosen: boolean; onRide: () => void }) {
  return (
    <li data-right={right ?? undefined}>
      <button type="button" aria-pressed={chosen} onClick={onRide} title={t("Send the train along this line")}>
        <span className={s.lamp} role="img" aria-label={right === null ? t("Not run") : right ? t("Right") : t("Not right yet")}>
          {right ? <Check size={15} strokeWidth={3.5} aria-hidden="true" /> : null}
        </span>
        <code dir="ltr" translate="no">
          {visible(text)}
        </code>
        <span className={s.words}>{words}</span>
      </button>
    </li>
  );
}

const emptyRun = { mode: "match" as const, replacement: "", template: "" };

function Puzzle({ lesson, number, attempt }: { lesson: Lesson; number: number; attempt: string | undefined }) {
  useLocale();
  const { yes = [], no = [], find, hard, flags } = lesson;
  const [pattern, setPattern] = useState(attempt ?? lesson.start);
  const [help, setHelp] = useState<"hint" | "solution" | null>(null);
  const [ride, setRide] = useState<{ text: string; from: number } | null>(null);
  const tests = useMemo(
    () => [...(lesson.yes ?? []).map((text): TestCase => ({ id: `yes ${text}`, text, expect: "match" })), ...(lesson.no ?? []).map((text): TestCase => ({ id: `no ${text}`, text, expect: "none" }))],
    [lesson],
  );
  const { outcome, fresh } = useRun({ pattern, flags, text: find?.text ?? "", tests, ...emptyRun });
  const trip = useMemo(() => planTrip(pattern, flags), [pattern, flags]);
  const load = useMemo(() => (trip.ok && pattern ? underLoad(lesson, pattern) : null), [trip, lesson, pattern]);

  const result = pattern && fresh && outcome?.ok ? outcome : null;
  const known = new Map(result?.tests.map((test) => [test.id, test]));
  const found = result?.matches ?? [];
  const goals: boolean[] = [...tests.map((test) => Boolean(known.get(test.id)?.pass)), ...(find ? find.want.map((piece, index) => found[index]?.text === piece) : []), ...(hard ? [load !== null && !load.over && !load.passes] : [])];
  // Pieces beyond the wanted ones are wrong too.
  const extra = find && result ? found.length - find.want.length : 0;
  const right = goals.filter(Boolean).length;
  const solved = result !== null && right === goals.length && extra <= 0;
  useEffect(() => {
    if (pattern !== lesson.start || solved) note(lesson.id, pattern, solved);
  }, [lesson, pattern, solved]);

  const last = number === LESSONS.length;
  const next = LESSONS[number];
  // Without a choice the train shows the first thing that is not right yet.
  const wrong = tests.find((test) => known.get(test.id)?.pass === false);
  const subject = ride ?? { text: find ? find.text : (wrong ?? tests[0]).text, from: 0 };
  /** The search for a piece begins where the piece before it ends. */
  const startOf = (piece: number) => (piece ? (found[piece - 1]?.end ?? 0) : 0);
  const status = !pattern
    ? t("Write a pattern.")
    : !trip.ok
      ? trip.message
      : outcome && !outcome.ok && "timeout" in outcome
        ? t("Matching was stopped after 2 seconds")
        : outcome && !outcome.ok && "alone" in outcome
          ? t("This browser cannot run patterns in the background, so nothing is checked here.")
          : solved
            ? t("Solved.")
            : result
              ? extra > 0
                ? plural(extra, "{count} piece too many is found.", "{count} pieces too many are found.")
                : t("{right} of {all} are right.", { right, all: goals.length })
              : "";
  return (
    <article className={s.puzzle} aria-labelledby="lesson-title">
      <h2 id="lesson-title">
        <span>{t(lesson.title)}</span> <PatternText pattern={lesson.syntax} />
      </h2>
      <p>{t(lesson.learn)}</p>
      <p className={s.task}>{t(lesson.task)}</p>
      <div className={s.board}>
        <label htmlFor="lesson-pattern">{t("Pattern")}</label>
        <PatternField id="lesson-pattern" value={pattern} flags={flags} onChange={setPattern} error={trip.ok ? null : trip} placeholder={t("Type a regular expression")} describedBy="lesson-status" className={s.field} />
        {flags ? (
          <span className={s.flags} title={t("Flags")} translate="no">
            {flags}
          </span>
        ) : null}
      </div>
      <div className={s.under}>
        <p id="lesson-status" role="status" data-tone={solved ? "good" : !trip.ok ? "bad" : undefined}>
          {status}
        </p>
        {solved ? (
          last ? (
            <Link href="/tester/" className={`${ui.button} ${ui.main}`}>
              {t("On to the tester")}
            </Link>
          ) : (
            <a href={`#${next.id}`} className={`${ui.button} ${ui.main}`}>
              {t("Next: {title}", { title: t(next.title) })}
            </a>
          )
        ) : (
          <>
            <button type="button" className={ui.button} aria-expanded={help === "hint"} onClick={() => setHelp(help === "hint" ? null : "hint")}>
              <Lightbulb size={18} aria-hidden="true" />
              {t("Hint")}
            </button>
            <button type="button" className={ui.button} aria-expanded={help === "solution"} onClick={() => setHelp(help === "solution" ? null : "solution")}>
              {t("Show a solution")}
            </button>
          </>
        )}
      </div>
      {help && !solved ? (
        <p className={s.help} role="note">
          {help === "hint" ? t(lesson.hint) : <PatternText pattern={lesson.solution} />}
        </p>
      ) : null}
      {find ? (
        <div className={s.find}>
          <p className={s.sentence} dir="ltr" translate="no">
            {pieces(find.text, found).map(({ text, match }, index) =>
              match === null ? (
                <span key={index}>{text}</span>
              ) : (
                <mark key={index} data-right={find.want[match] === text}>
                  {text}
                </mark>
              ),
            )}
          </p>
          <h3>{t("These pieces have to be found")}</h3>
          <ul className={s.lines}>
            {find.want.map((piece, index) => {
              const match = found[index];
              return <Line key={index} text={piece} right={result ? match?.text === piece : null} words={result && match && match.text !== piece ? t("found instead: {text}", { text: match.text }) : ""} chosen={subject.from === startOf(index) && (index === 0 || subject.from > 0)} onRide={() => setRide({ text: find.text, from: startOf(index) })} />;
            })}
          </ul>
        </div>
      ) : (
        <div className={s.sides}>
          <div>
            <h3>{t("These have to pass")}</h3>
            <ul className={s.lines}>
              {yes.map((text) => (
                <Line key={text} text={text} right={known.get(`yes ${text}`)?.pass ?? null} words={known.get(`yes ${text}`)?.pass === false ? t("is stopped") : ""} chosen={subject.text === text} onRide={() => setRide({ text, from: 0 })} />
              ))}
            </ul>
          </div>
          <div>
            <h3>{t("These have to be stopped")}</h3>
            <ul className={s.lines}>
              {no.map((text) => (
                <Line key={text} text={text} right={known.get(`no ${text}`)?.pass ?? null} words={known.get(`no ${text}`)?.pass === false ? t("passes") : ""} chosen={subject.text === text} onRide={() => setRide({ text, from: 0 })} />
              ))}
              {hard ? (
                <Line text={hard.text} right={load ? !load.over && !load.passes : null} words={load ? (load.over ? t("more than {count} steps", { count: hard.steps }) : plural(load.steps, "{count} step", "{count} steps")) : ""} chosen={subject.text === hard.text} onRide={() => setRide({ text: hard.text, from: 0 })} />
              ) : null}
            </ul>
          </div>
        </div>
      )}
      <Ride trip={trip} pattern={pattern} text={subject.text} from={subject.from} />
    </article>
  );
}

/** A text cut where the matches begin and end. */
function pieces(text: string, matches: readonly { index: number; end: number }[]): { text: string; match: number | null }[] {
  const cut: { text: string; match: number | null }[] = [];
  let at = 0;
  matches.forEach(({ index, end }, match) => {
    if (end === index) return;
    if (index > at) cut.push({ text: text.slice(at, index), match: null });
    cut.push({ text: text.slice(index, end), match });
    at = end;
  });
  if (at < text.length) cut.push({ text: text.slice(at), match: null });
  return cut;
}

export function Lessons() {
  useLocale();
  const progress = useProgress();
  const { index, awake } = useLesson(progress);
  /** Goes up when the lessons are put back: the open one has to forget what was written, too. */
  const [round, setRound] = useState(0);
  const lesson = LESSONS[index];
  const solved = LESSONS.filter(({ id }) => progress[id]?.solved).length;
  const link = ({ id, title }: Lesson, close?: () => void) => (
    <a key={id} href={`#${id}`} aria-current={id === lesson.id ? "true" : undefined} data-solved={progress[id]?.solved || undefined} onClick={close}>
      <i className={s.station}>{progress[id]?.solved ? <Check size={13} strokeWidth={4} aria-hidden="true" /> : null}</i>
      <span>{t(title)}</span>
      {progress[id]?.solved ? <span className="sr">{t("solved")}</span> : null}
    </a>
  );
  const forget = () => {
    const before = forgetProgress();
    setRound((was) => was + 1);
    toast.success(t("All lessons are back at the start"), {
      action: {
        label: t("Undo"),
        onClick: () => {
          restoreProgress(before);
          setRound((was) => was + 1);
        },
      },
    });
  };
  return (
    <div className={`${s.page} wrap`}>
      <div className={s.head}>
        <h1>Learn regex in twenty lessons</h1>
        <p data-user-content="">{t("{solved} of {all} solved", { solved, all: LESSONS.length })}</p>
      </div>
      <nav className={s.strip} aria-label={t("Lessons")} data-user-content="">
        <ol>
          {LESSONS.map((one) => (
            <li key={one.id}>{link(one)}</li>
          ))}
        </ol>
        {Object.keys(progress).length ? (
          <button type="button" className={s.forget} onClick={forget}>
            <RotateCcw size={16} aria-hidden="true" />
            {t("Start again")}
          </button>
        ) : null}
      </nav>
      <div data-user-content="">
        <div className={s.turns}>
          {index ? (
            <a href={`#${LESSONS[index - 1].id}`} className={`${ui.button} ${ui.bare}`} aria-label={t("Lesson before")} title={t("Lesson before")}>
              <ChevronLeft size={22} aria-hidden="true" />
            </a>
          ) : null}
          <Menu label={t("Lesson {n} of {all}", { n: index + 1, all: LESSONS.length })} className={`${ui.button} ${s.all}`}>
            {(close) => LESSONS.map((one) => link(one, close))}
          </Menu>
          {index < LESSONS.length - 1 ? (
            <a href={`#${LESSONS[index + 1].id}`} className={`${ui.button} ${ui.bare}`} aria-label={t("Next lesson")} title={t("Next lesson")}>
              <ChevronRight size={22} aria-hidden="true" />
            </a>
          ) : null}
        </div>
        <Puzzle key={`${lesson.id} ${awake} ${round}`} lesson={lesson} number={index + 1} attempt={progress[lesson.id]?.pattern} />
      </div>
    </div>
  );
}
