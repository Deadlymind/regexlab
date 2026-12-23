"use client";

import { FileText, LoaderCircle, TimerOff } from "lucide-react";
import { type PointerEvent, useEffect, useMemo, useRef } from "react";
import { lineOf } from "@/components/rail/network-map";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { copy } from "@/kit";
import type { MatchResult } from "@/lib/regex/engine";
import { buildSegments } from "@/lib/regex/segments";
import { type Mode, MODES } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import { useLab, useNear } from "./lab";
import s from "./text-pane.module.css";

/** Longer texts are shown without colours: a coloured copy of them would make typing slow. */
const COLOURED = 400_000;
/** So many pieces of a split, and so many characters of a result, are shown. Copy and Export always take all of it. */
const PIECES = 500;
const SHOWN = 200_000;
const none: MatchResult[] = [];

/** The text: a field whose letters are see-through, over a copy in which every match and group is coloured. */
function TextField() {
  const { work, edit, result, chosen, guest, choose } = useLab();
  const { match, point } = useNear();
  const { text } = work;
  const matches = result?.matches ?? none;
  const long = text.length > COLOURED;
  const copyOf = useRef<HTMLPreElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const parts = useMemo(() => {
    if (long) return text;
    return buildSegments(text.length, matches).map((part) => {
      const piece = text.slice(part.start, part.end);
      if (part.match < 0) return piece;
      return (
        <span key={`${part.start}-${part.end}`} data-m={part.match} data-line={lineOf(part.group)} data-odd={part.match % 2 ? "" : undefined} className={part.end === part.start ? s.point : s.match}>
          {piece}
        </span>
      );
    });
  }, [text, matches, long]);

  // Thousands of matches are not drawn anew because the pointer moves: the marks are set directly.
  useEffect(() => {
    const root = copyOf.current;
    if (!root || !match) return;
    const marked = root.querySelectorAll<HTMLElement>(`[data-m="${match.index}"]`);
    for (const one of marked) one.dataset.near = "";
    const box = scroller.current;
    if (match.from === "list" && box && marked[0]) {
      // Only the text moves, never the page under the pointer.
      const [seen, wanted] = [box.getBoundingClientRect(), marked[0].getBoundingClientRect()];
      if (wanted.top < seen.top + 8) box.scrollTop -= seen.top + 8 - wanted.top;
      else if (wanted.bottom > seen.bottom - 8) box.scrollTop += wanted.bottom - seen.bottom + 8;
    }
    return () => {
      for (const one of marked) delete one.dataset.near;
    };
  }, [match, parts]);
  useEffect(() => {
    const root = copyOf.current;
    if (!root || guest !== null || matches.length < 2) return;
    const marked = root.querySelectorAll<HTMLElement>(`[data-m="${chosen}"]`);
    for (const one of marked) one.dataset.chosen = "";
    return () => {
      for (const one of marked) delete one.dataset.chosen;
    };
  }, [chosen, guest, matches, parts]);

  const under = (event: PointerEvent) => {
    const found = document.elementsFromPoint(event.clientX, event.clientY).find((one): one is HTMLElement => one instanceof HTMLElement && one.dataset.m !== undefined && Boolean(copyOf.current?.contains(one)));
    return found ? Number(found.dataset.m) : null;
  };
  return (
    <>
      <div className={s.scroll} ref={scroller}>
        <div className={s.field} dir="ltr" translate="no">
          <pre ref={copyOf} aria-hidden="true">
            {parts}
            {"\n"}
          </pre>
          <textarea
            id="test-text"
            translate="no"
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={t("Paste or type the text to search, or drop a text file here")}
            onChange={(event) => edit({ text: event.target.value }, "text")}
            onPointerMove={long ? undefined : (event) => (event.pointerType === "touch" ? undefined : point(under(event)))}
            onPointerLeave={() => point(null)}
            onPointerUp={(event) => {
              const field = event.currentTarget;
              const at = under(event);
              // A click on a match sends the train along it. Selecting text does not.
              if (at !== null && field.selectionStart === field.selectionEnd) choose(at, true);
            }}
          />
        </div>
      </div>
      {long ? <p className={s.note}>{t("This text is too long to be coloured while you type, but all of it is searched.")}</p> : null}
    </>
  );
}

const names: Record<Mode, { label: string; hint: string }> = {
  match: { label: "Match", hint: "Find and highlight every match." },
  replace: { label: "Replace", hint: "Swap each match for a replacement." },
  split: { label: "Split", hint: "Cut the text at each match." },
  list: { label: "List", hint: "Extract the matches with a template." },
};

/** Line breaks and tabs in a piece would not be seen, so they stand there as signs. */
const visible = (part: string) => part.replace(/\r\n|\n|\r/g, "↵").replace(/\t/g, "⇥");

/** What replacing, splitting and listing make of the text. */
function Output() {
  const { work, edit, result } = useLab();
  const { mode, replacement, template } = work;
  const output = result?.output ?? "";
  const pieces = result?.parts ?? [];
  const count = result?.partCount ?? 0;
  return (
    <div className={s.output}>
      {mode === "replace" ? (
        <div className={s.how}>
          <label htmlFor="replacement">Replace with</label>
          <input id="replacement" className={`${ui.field} ${s.code}`} dir="ltr" translate="no" value={replacement} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" placeholder={t("Replacement (empty removes the matches)")} onChange={(event) => edit({ replacement: event.target.value }, "replacement")} aria-describedby="replacement-help" />
          <p id="replacement-help" className={s.help} data-user-content="">
            <code>$1</code> {t("a group by its number")} <code>$&lt;name&gt;</code> {t("a group by its name")} <code>$&amp;</code> {t("the whole match")} <code>\n</code> {t("a line break")}
          </p>
        </div>
      ) : mode === "list" ? (
        <div className={s.how}>
          <label htmlFor="template">Template for each match</label>
          <input id="template" className={`${ui.field} ${s.code}`} dir="ltr" translate="no" value={template} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" onChange={(event) => edit({ template: event.target.value }, "template")} aria-describedby="template-help" />
          <p id="template-help" className={s.help} data-user-content="">
            <code>$&amp;</code> {t("the whole match")} <code>$1</code> {t("a group by its number")} <code>\n</code> {t("a line break")} <code>\t</code> {t("a tab")}
          </p>
        </div>
      ) : null}
      {result?.output === undefined ? (
        result?.overlong && <p className={s.note}>{t("The result is too long for a browser to hold.")}</p>
      ) : (
        <>
          <div className={s.top}>
            <h3>{mode === "split" ? <span data-user-content="">{plural(count, "{number} piece", "{number} pieces", { number: count.toLocaleString(locale()) })}</span> : "Result"}</h3>
            <button type="button" className={`${ui.button} ${ui.small}`} disabled={!output} title={output ? undefined : t("There is nothing to copy yet")} onClick={() => void copy(output, mode === "split" ? t("Copied the pieces, one on each line") : t("Copied the result"))}>
              Copy
            </button>
          </div>
          {mode === "split" ? (
            <ol className={s.pieces} dir="ltr" translate="no">
              {pieces.slice(0, PIECES).map((part, index) => (
                <li key={index}>{part === undefined ? <i data-user-content="">{t("a group that took no part")}</i> : part ? <span>{visible(part)}</span> : <i data-user-content="">{t("empty")}</i>}</li>
              ))}
            </ol>
          ) : output ? (
            <pre className={s.result} dir="ltr" translate="no" tabIndex={0}>
              {output.slice(0, SHOWN)}
            </pre>
          ) : (
            <p className={s.note}>{t("The result is empty.")}</p>
          )}
          {mode === "split" && count > PIECES ? (
            <p className={s.note} data-user-content="">
              {t("The first {shown} pieces are shown. Copy takes all {count}.", { shown: PIECES, count: count.toLocaleString(locale()) })}
            </p>
          ) : null}
          {mode !== "split" && output.length > SHOWN ? <p className={s.note}>{t("The end of this long result is not shown. Copy takes all of it.")}</p> : null}
        </>
      )}
    </div>
  );
}

/** What to do about a pattern that never comes to an end. */
function Stopped({ limit }: { limit: number }) {
  return (
    <div role="alert" className={s.stopped}>
      <h3>
        <TimerOff size={22} aria-hidden="true" />
        <span data-user-content="">{t("Matching was stopped after {seconds} seconds", { seconds: limit / 1000 })}</span>
      </h3>
      <p>The search ran in the background, so the page stayed usable. This pattern is very slow on this text, almost certainly because it can match the same characters in many ways and tries all of them before it gives up. Every further character can double the work.</p>
      <p>Make sure that a repeated part cannot take the same text in two ways: write a+ instead of (a+)+, use a class such as [^&quot;]* instead of .*, and keep alternatives from starting with the same characters.</p>
    </div>
  );
}

export function TextPane({ onOpen }: { onOpen: () => void }) {
  useLocale();
  const { work, edit, outcome, result, running, problem } = useLab();
  const { pattern, mode } = work;
  const stopped = outcome && !outcome.ok && "timeout" in outcome ? outcome : null;
  const alone = outcome && !outcome.ok && "alone" in outcome;
  const took = result?.elapsed ?? 0;
  const lang = locale();
  return (
    <section className={s.pane} aria-label={t("Text")}>
      <div className={s.bar}>
        <label htmlFor="test-text">Text</label>
        <button type="button" className={`${ui.button} ${ui.small} ${ui.quiet}`} onClick={onOpen}>
          <FileText size={18} aria-hidden="true" />
          Open a file
        </button>
        <p className={s.count} role="status" data-user-content="">
          {running ? <LoaderCircle size={17} className={s.turn} aria-hidden="true" /> : null}
          {!pattern ? (
            t("No pattern yet")
          ) : result ? (
            <>
              <strong>{plural(result.total, "{number} match", "{number} matches", { number: result.total.toLocaleString(lang) })}</strong> <span>{took < 1 ? t("under 1 ms") : new Intl.NumberFormat(lang, { style: "unit", unit: "millisecond", unitDisplay: "short" }).format(Math.round(took))}</span>
            </>
          ) : stopped ? (
            t("Timed out")
          ) : problem || (outcome && "error" in outcome) ? (
            t("Pattern has an error")
          ) : alone ? null : (
            t("Matching…")
          )}
        </p>
      </div>
      <TextField />
      {stopped ? <Stopped limit={stopped.limit} /> : null}
      {alone ? (
        <p role="alert" className={s.stopped}>
          {t("The search did not work: this browser does not let the page work in the background, or a part of the page did not load. Reload the page to try again. The line, the explanation and the code work without it.")}
        </p>
      ) : null}
      <div className={s.modes} role="group" aria-label={t("Mode")}>
        {MODES.map((one) => (
          <button key={one} type="button" aria-pressed={mode === one} title={t(names[one].hint)} onClick={() => edit({ mode: one })}>
            {names[one].label}
          </button>
        ))}
      </div>
      {mode === "match" ? null : <Output />}
    </section>
  );
}
