"use client";

import { Highlighter, X } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useMemo, useRef, useState } from "react";
import { PatternText } from "@/components/pattern/pattern-field";
import { Dialog } from "@/components/ui/dialog";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import type { Idea, Kind, Mark } from "@/lib/rail/infer";
import { useLocale } from "@/use-locale";
import s from "./from-examples.module.css";
import { useLab } from "./lab";
import { visible } from "./panes/example-texts";
import { useAnswer } from "./use-answer";

/** Only the beginning of a long text is shown. That is enough to give examples. */
const MOST = 12_000;

const kinds = (): Record<Kind, string> => ({ shape: t("The same build and lengths"), loose: t("The same build, any length"), signs: t("Any mixture of these characters"), words: t("Only these pieces") });

/** What an idea finds, in two words for the list and in a sentence for the chosen one. */
function verdict({ finds, missed, extra }: Idea): { lamp: "good" | "more" | "bad"; short: string; long: string } {
  const marks = finds.length - extra + missed;
  if (missed) return { lamp: "bad", short: t("misses {count}", { count: missed }), long: plural(missed, "It misses {count} of your pieces.", "It misses {count} of your pieces.") };
  if (!extra) return { lamp: "good", short: t("only yours"), long: plural(marks, "It finds your piece and nothing else.", "It finds your {count} pieces and nothing else.") };
  return { lamp: "more", short: t("+{count} more", { count: extra }), long: `${plural(extra, "It finds your pieces and {count} other place, underlined in blue.", "It finds your pieces and {count} other places, underlined in blue.")} ${t("Mark one of them too if it belongs, or choose a narrower pattern.")}` };
}

/** The text cut at every place where a mark or a find begins or ends. */
function cut(text: string, marks: readonly Mark[], found: readonly Mark[]): { text: string; mark: boolean; find: boolean }[] {
  const edges = [...new Set([0, text.length, ...marks.flatMap(({ start, end }) => [start, end]), ...found.flatMap(({ start, end }) => [start, end])])].filter((edge) => edge <= text.length).sort((a, b) => a - b);
  let nextMark = 0;
  let nextFind = 0;
  return edges.slice(0, -1).map((start, index) => {
    while (marks[nextMark] && marks[nextMark].end <= start) nextMark += 1;
    while (found[nextFind] && found[nextFind].end <= start) nextFind += 1;
    return { text: text.slice(start, edges[index + 1]), mark: Boolean(marks[nextMark] && marks[nextMark].start <= start), find: Boolean(found[nextFind] && found[nextFind].start <= start) };
  });
}

const none: Mark[] = [];

function Marking({ onClose }: { onClose: () => void }) {
  useLocale();
  const { work, load } = useLab();
  const text = work.text.slice(0, MOST);
  const [marks, setMarks] = useState<Mark[]>(none);
  const [selected, setSelected] = useState<Mark | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const { answer, fresh } = useAnswer(marks.length ? { ask: "ideas", text, marks } : null, 60);
  const ideas = marks.length && answer && answer !== "late" ? answer : [];
  const idea = ideas.find((one) => one.pattern === picked) ?? ideas[0];
  const parts = useMemo(() => cut(text, marks, idea?.finds ?? none), [text, marks, idea]);

  /** What is selected, without the white space at its ends. */
  const selection = (): Mark | null => {
    const element = field.current;
    if (!element) return null;
    let { selectionStart: start, selectionEnd: end } = element;
    while (start < end && /\s/.test(text.charAt(start))) start += 1;
    while (end > start && /\s/.test(text.charAt(end - 1))) end -= 1;
    return end > start ? { start, end } : null;
  };
  const mark = (piece = selection()) => {
    if (!piece) return;
    setMarks((was) => [...was.filter((one) => one.end <= piece.start || one.start >= piece.end), piece].sort((a, b) => a.start - b.start));
    setSelected(null);
    const element = field.current;
    element?.setSelectionRange(piece.end, piece.end);
  };
  if (!text.trim()) return <p>{t("Your text is empty. Put some text into the tester first, with a few of the things that you want to find.")}</p>;
  return (
    <div className={s.marking} data-user-content="">
      <div>
        <p>{t("Select a piece that your pattern should find, then another one. Two or three different ones are best.")}</p>
        <div className={s.scroll}>
          <div className={s.field} dir="ltr" translate="no">
            <pre aria-hidden="true">
              {parts.map((part, index) =>
                part.mark || part.find ? (
                  <span key={index} data-mark={part.mark || undefined} data-find={part.find || undefined}>
                    {part.text}
                  </span>
                ) : (
                  part.text
                ),
              )}
              {"\n"}
            </pre>
            {/* Not read-only, so that the caret can be seen and moved. Whatever is typed is taken back at once. */}
            <textarea
              ref={field}
              data-first=""
              translate="no"
              value={text}
              onChange={() => undefined}
              inputMode="none"
              spellCheck={false}
              aria-label={t("Your text, to mark pieces in")}
              aria-readonly="true"
              onSelect={() => setSelected(selection())}
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                mark();
              }}
              onPointerUp={(event: PointerEvent) => {
                // With a mouse a selection is meant as soon as the button is let go. Fingers move its ends first.
                if (event.pointerType === "mouse") mark();
              }}
            />
          </div>
        </div>
        {work.text.length > MOST ? <p className={s.note}>{t("Only the beginning of your text is shown here.")}</p> : null}
        <button type="button" className={ui.button} onClick={() => mark()} disabled={!selected} title={selected ? undefined : t("Select a piece of the text first")}>
          <Highlighter size={18} aria-hidden="true" />
          {t("Mark the selection")}
        </button>
        {marks.length ? (
          <ul className={s.marks} aria-label={t("Marked pieces")}>
            {marks.map((one) => {
              const piece = text.slice(one.start, one.end);
              return (
                <li key={`${one.start}-${one.end}`}>
                  <button type="button" onClick={() => setMarks(marks.filter((other) => other !== one))} aria-label={t("Remove the mark from “{text}”", { text: piece })} title={t("Remove")}>
                    <code dir="ltr" translate="no">
                      {visible(piece.length > 40 ? `${piece.slice(0, 39)}…` : piece)}
                    </code>
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      <div>
        {!marks.length ? (
          <p className={s.note}>{t("Patterns that fit your pieces will stand here, from narrow to wide.")}</p>
        ) : answer === "late" ? (
          <p role="status">{t("This took too long on this device and was stopped.")}</p>
        ) : ideas.length ? (
          <>
            <fieldset className={s.ideas} data-old={!fresh || undefined}>
              <legend>{t("Patterns that fit")}</legend>
              {ideas.map((one) => {
                const { lamp, short } = verdict(one);
                return (
                  <label key={one.pattern}>
                    <input type="radio" name="idea" checked={one === idea} onChange={() => setPicked(one.pattern)} />
                    <span>
                      <PatternText pattern={one.pattern} flags={one.flags} />
                      <span>{kinds()[one.kind]}</span>
                    </span>
                    <span className={s.verdict} data-lamp={lamp}>
                      {short}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <div className={s.use}>
              <p role="status">{verdict(idea).long}</p>
              <button
                type="button"
                className={`${ui.button} ${ui.main}`}
                disabled={!fresh}
                onClick={() => {
                  load({ ...work, pattern: idea.pattern, flags: idea.flags }, t("The pattern made from your examples is in the tester"));
                  onClose();
                }}
              >
                {t("Use this pattern")}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Marks pieces of the text and offers patterns that find them. */
export function ExamplesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useLocale();
  return (
    <Dialog open={open} onClose={onClose} title={t("A pattern from examples")} wide>
      <Marking onClose={onClose} />
    </Dialog>
  );
}
