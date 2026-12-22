"use client";

import { Check, CircleDashed, Plus, TramFront, Trash2, X } from "lucide-react";
import { type ClipboardEvent, type KeyboardEvent, useRef } from "react";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import type { TestResult } from "@/lib/regex/engine";
import { newId, type TestCase } from "@/lib/regex/state";
import { useLocale } from "@/use-locale";
import { fitting } from "../fitting";
import { useLab } from "../lab";
import { ExampleTexts } from "./example-texts";
import s from "./panes.module.css";

function verdict(test: TestCase, result: TestResult | undefined): { state: "idle" | "pass" | "fail"; words: string } {
  if (!result) return { state: "idle", words: t("Not run") };
  if (result.pass) return { state: "pass", words: t("Passes") };
  if (test.expect === "match") return { state: "fail", words: t("Fails: the pattern does not match this line") };
  return { state: "fail", words: result.whole ? t("Fails: the pattern matches this line") : t("Fails: the pattern matches part of this line") };
}

/** Lines that must match and lines that must not, checked again after every change. */
export function Tests({ onWatch }: { onWatch: (text: string) => void }) {
  useLocale();
  const { work, edit, result } = useLab();
  const { tests, pattern } = work;
  const list = useRef<HTMLUListElement>(null);
  const known = new Map(result?.tests.map((one) => [one.id, one]));
  const passed = tests.filter((test) => known.get(test.id)?.pass).length;
  const change = (next: TestCase[], label?: string) => edit({ tests: next }, label);
  const focus = (id: string) => requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>(`[data-test="${id}"]`)?.focus());

  const add = (expect: TestCase["expect"], after = tests.length - 1) => {
    // An empty line of the same kind is already waiting for its text.
    const waiting = tests.find((test) => !test.text && test.expect === expect);
    if (waiting) return focus(waiting.id);
    const made = fitting([{ id: newId(), text: "", expect }], tests.length);
    if (!made.length) return;
    change([...tests.slice(0, after + 1), ...made, ...tests.slice(after + 1)]);
    focus(made[0].id);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add(tests[index].expect, index);
    } else if (event.key === "Backspace" && !tests[index].text) {
      event.preventDefault();
      const next = tests[index - 1] ?? tests[index + 1];
      change(tests.filter((_, at) => at !== index));
      if (next) focus(next.id);
    }
  };
  /** Several lines pasted into one field make one test each. */
  const paste = (event: ClipboardEvent<HTMLInputElement>, index: number) => {
    const text = event.clipboardData.getData("text");
    if (!/[\r\n]/.test(text)) return;
    event.preventDefault();
    const lines = text
      .split(/\r?\n|\r/)
      .filter(Boolean)
      .map((line): TestCase => ({ id: newId(), text: line, expect: tests[index].expect }));
    // An empty row gives its place to the first of them.
    const free = tests[index].text ? 0 : 1;
    const made = fitting(lines, tests.length - free);
    if (made.length) change([...tests.slice(0, index + 1 - free), ...made, ...tests.slice(index + 1)]);
  };
  return (
    <div>
      <div className={s.bar}>
        <p role="status" data-user-content="" data-tone={!result || !tests.length ? undefined : passed === tests.length ? "good" : "bad"}>
          {!tests.length ? t("No tests yet.") : result ? t("{passed} of {total} passing", { passed, total: tests.length }) : plural(tests.length, "{count} test, not run", "{count} tests, not run")}
        </p>
        <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => add("match")}>
          <Plus size={17} aria-hidden="true" />
          Must match
        </button>
        <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => add("none")}>
          <Plus size={17} aria-hidden="true" />
          Must not match
        </button>
      </div>
      <p className={s.note}>A line counts as a match when the pattern is found anywhere in it. Anchor the pattern with ^ and $ to demand the whole line. Enter adds a row, and pasting several lines adds them all.</p>
      <ul ref={list} className={s.tests}>
        {tests.map((test, index) => {
          const { state, words } = verdict(test, pattern ? known.get(test.id) : undefined);
          const n = index + 1;
          return (
            <li key={test.id} data-state={state}>
              <button
                type="button"
                className={s.expect}
                data-expect={test.expect}
                aria-label={test.expect === "match" ? t("Test {n} expects a match. Press to switch.", { n }) : t("Test {n} expects no match. Press to switch.", { n })}
                title={t("Switch between “must match” and “must not match”")}
                onClick={() => change(tests.map((one) => (one.id === test.id ? { ...one, expect: one.expect === "match" ? "none" : "match" } : one)))}
              >
                {test.expect === "match" ? "match" : "no match"}
              </button>
              <input
                data-test={test.id}
                className={s.line}
                translate="no"
                dir="auto"
                value={test.text}
                onChange={(event) => change(tests.map((one) => (one.id === test.id ? { ...one, text: event.target.value } : one)), `test-${test.id}`)}
                onKeyDown={(event) => press(event, index)}
                onPaste={(event) => paste(event, index)}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                aria-label={t("Test {n} text", { n })}
                placeholder={test.expect === "match" ? t("a line that must match") : t("a line that must not match")}
              />
              <span className={s.verdict} role="img" aria-label={words} title={words}>
                {state === "pass" ? <Check size={20} strokeWidth={2.5} aria-hidden="true" /> : state === "fail" ? <X size={20} strokeWidth={2.5} aria-hidden="true" /> : <CircleDashed size={19} aria-hidden="true" />}
              </span>
              <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare} ${ui.small}`} onClick={() => onWatch(test.text)} disabled={!pattern} aria-label={t("Send the train along test {n}", { n })} title={t("Send the train along this line")}>
                <TramFront size={18} aria-hidden="true" />
              </button>
              <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare} ${ui.small}`} onClick={() => change(tests.filter((one) => one.id !== test.id))} aria-label={t("Delete test {n}", { n })} title={t("Delete")}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
              {state === "fail" ? <p>{words}</p> : null}
            </li>
          );
        })}
      </ul>
      <ExampleTexts onWatch={onWatch} />
    </div>
  );
}
