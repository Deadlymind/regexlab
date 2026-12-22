"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { Check, CircleDashed, Plus, Trash2, X } from "lucide-react";
import type { TestResult } from "@/lib/regex/engine";
import { newId, type TestCase } from "@/lib/regex/state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { lab, useLab } from "./store";

/** Unit tests for the pattern: lines that must match and lines that must not. */
export function TestsPanel({ results }: { results: TestResult[] | null }) {
  useLocale();
  const tests = useLab((s) => s.history.present.tests);
  const root = useRef<HTMLDivElement>(null);
  const byId = new Map(results?.map((r) => [r.id, r]));
  const passed = tests.filter((t) => byId.get(t.id)?.pass).length;

  const update = (next: TestCase[], key?: string) => lab.edit({ tests: next }, key);
  const focusRow = (id: string) => {
    requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>(`[data-test="${id}"]`)?.focus());
  };
  const add = (expect: TestCase["expect"], after?: number) => {
    const test: TestCase = { id: newId(), text: "", expect };
    const next = [...tests];
    next.splice(after === undefined ? tests.length : after + 1, 0, test);
    update(next);
    focusRow(test.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add(tests[index].expect, index);
    } else if (event.key === "Backspace" && tests[index].text === "" && tests.length > 0) {
      event.preventDefault();
      update(tests.filter((_, i) => i !== index));
      const neighbour = tests[index - 1] ?? tests[index + 1];
      if (neighbour) focusRow(neighbour.id);
    }
  };

  // Pasting several lines into one row makes one test per line.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>, index: number) => {
    const pasted = event.clipboardData.getData("text");
    if (!/[\r\n]/.test(pasted)) return;
    event.preventDefault();
    const lines = pasted.split(/\r?\n|\r/).filter((line) => line !== "");
    if (lines.length === 0) return;
    const current = tests[index];
    const made = lines.map((text): TestCase => ({ id: newId(), text, expect: current.expect }));
    const next = [...tests];
    if (current.text === "") next.splice(index, 1, ...made);
    else next.splice(index + 1, 0, ...made);
    update(next);
  };

  return (
    <div ref={root}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="me-auto text-sm" aria-live="polite">
          {tests.length === 0 ? (
            <span className="text-muted-foreground">No tests yet.</span>
          ) : results === null ? (
            <span className="text-muted-foreground"><span translate="no">{plural(tests.length, "{count} test, not run", "{count} tests, not run")}</span></span>
          ) : (
            <span translate="no" className={cn("font-semibold tabular", passed === tests.length ? "text-pass" : "text-fail")}>
              {t("{passed} of {total} passing", { passed, total: tests.length })}
            </span>
          )}
        </p>
        <Button variant="outline" size="sm" onClick={() => add("match")}>
          <Plus /> Must match
        </Button>
        <Button variant="outline" size="sm" onClick={() => add("none")}>
          <Plus /> Must not match
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        One line per test. A line counts as a match when the pattern is found anywhere in it; anchor the pattern with ^ and $ to demand the whole line. Enter
        adds a row, and pasting several lines adds them all.
      </p>
      <ul className="mt-3 space-y-1.5">
        {tests.map((test, i) => {
          const result = byId.get(test.id);
          const status = result === undefined ? "idle" : result.pass ? "pass" : "fail";
          return (
            <li key={test.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => update(tests.map((t) => (t.id === test.id ? { ...t, expect: t.expect === "match" ? "none" : "match" } : t)))}
                className={cn(
                  "min-h-8 w-[clamp(5.4rem,26%,9rem)] whitespace-normal break-words shrink-0 rounded-md border px-1.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  test.expect === "match" ? "border-pass/40 bg-pass/10 text-pass" : "border-fail/40 bg-fail/10 text-fail",
                )}
                aria-label={t(test.expect === "match" ? "Test {n} expects a match. Press to switch." : "Test {n} expects no match. Press to switch.", { n: i + 1 })}
                title="Switch between “must match” and “must not match”"
              >
                {test.expect === "match" ? "match" : "no match"}
              </button>
              <input
                data-test={test.id}
                dir="auto"
                value={test.text}
                onChange={(e) => update(tests.map((t) => (t.id === test.id ? { ...t, text: e.target.value } : t)), `test:${test.id}`)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onPaste={(e) => onPaste(e, i)}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                aria-label={t("Test {n} text", { n: i + 1 })}
                placeholder={test.expect === "match" ? "a line that must match" : "a line that must not match"}
                className={cn(
                  "h-8 min-w-0 flex-1 rounded-md border bg-background px-2 font-mono text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
                  status === "fail" && "border-fail/60",
                )}
              />
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-md",
                  status === "pass" && "bg-pass/12 text-pass",
                  status === "fail" && "bg-fail/12 text-fail",
                  status === "idle" && "text-muted-foreground",
                )}
                role="img"
                aria-label={status === "pass" ? "passes" : status === "fail" ? "fails" : "not run"}
                title={
                  status === "fail"
                    ? test.expect === "match"
                      ? "Fails: the pattern does not match this line"
                      : result?.whole
                        ? "Fails: the pattern matches this line"
                        : "Fails: the pattern matches part of this line"
                    : status === "pass"
                      ? "Passes"
                      : "Not run"
                }
              >
                {status === "pass" ? <Check className="size-4" /> : status === "fail" ? <X className="size-4" /> : <CircleDashed className="size-4" />}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={t("Delete test {n}", { n: i + 1 })} onClick={() => update(tests.filter((t) => t.id !== test.id))}>
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
