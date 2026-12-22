"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleAlert, LoaderCircle, Maximize2, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { explain } from "@/lib/regex/explain";
import { findLibraryEntry } from "@/lib/regex/library";
import { lint } from "@/lib/regex/lint";
import { tryParse } from "@/lib/regex/parser";
import { buildDiagram } from "@/lib/regex/railroad";
import { RegexRunner } from "@/lib/regex/runner";
import { MODES, type Mode } from "@/lib/regex/state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CodePanel } from "./code-panel";
import { ExplainPanel } from "./explain-panel";
import { FlagBar } from "./flag-bar";
import { MatchList } from "./match-list";
import { OutputPanel } from "./output-panel";
import { PatternEditor } from "./pattern-editor";
import { RailroadDiagram } from "./railroad-diagram";
import { lab, useLab } from "./store";
import { TestsPanel } from "./tests-panel";
import { TextEditor } from "./text-editor";
import { Toolbar } from "./toolbar";
import { Warnings } from "./warnings";

const MODE_INFO: Record<Mode, { label: string; hint: string }> = {
  match: { label: "Match", hint: "Find and highlight every match." },
  replace: { label: "Replace", hint: "Swap each match for a replacement." },
  split: { label: "Split", hint: "Cut the text at each match." },
  list: { label: "List", hint: "Extract the matches with a template." },
};

/** Loads a library entry named in the address (`/tester/?example=slug`), then removes the parameter. */
function ExampleLoader() {
  const example = useSearchParams().get("example");
  useEffect(() => {
    if (!example) return;
    lab.init();
    const entry = findLibraryEntry(example);
    if (entry) {
      lab.loadExample(entry);
      toast.success(`Loaded “${entry.title}” from the library`);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("example");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [example]);
  return null;
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the tester" className="space-y-4">
      <div className="h-8 w-72 max-w-full rounded-md bg-muted" />
      <div className="h-36 rounded-xl border bg-card" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-72 rounded-xl border bg-card" />
        <div className="h-72 rounded-xl border bg-card" />
      </div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Workspace() {
  const lang = useLocale();
  const ready = useLab((s) => s.ready);
  const present = useLab((s) => s.history.present);
  const rawOutcome = useLab((s) => s.outcome);
  const running = useLab((s) => s.running);
  const [tab, setTab] = useState("matches");
  const root = useRef<HTMLDivElement>(null);
  const runner = useRef<RegexRunner | null>(null);

  const { pattern, flags, text, mode, replacement, template, tests } = present;

  // Read the share link or the last draft once the page is in the browser, and again when the hash changes.
  useEffect(() => {
    lab.init();
    const onHash = () => lab.init();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const instance = new RegexRunner();
    runner.current = instance;
    return () => {
      instance.dispose();
      runner.current = null;
    };
  }, []);

  // Every change is matched again in the worker, a moment after the last keystroke.
  useEffect(() => {
    if (!ready || pattern === "") return;
    const timer = setTimeout(() => {
      const instance = runner.current;
      if (!instance) return;
      lab.setRunning(true);
      void instance.run({ pattern, flags, text, mode, replacement, template, tests }).then((outcome) => {
        if (outcome) lab.setOutcome(outcome);
      });
    }, 90);
    return () => clearTimeout(timer);
  }, [ready, pattern, flags, text, mode, replacement, template, tests]);

  // Undo and redo work anywhere in the tester, but not in the search and name fields of drawers and dialogs.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = event.target as HTMLElement | null;
      const editable = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (editable && !root.current?.contains(target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) lab.redo();
      else lab.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Recompute generated prose and SVG layout even when the expression is unchanged.
  useEffect(() => {
    if (ready) lab.refreshExamples();
  }, [lang, ready]);

  const parsed = useMemo(() => tryParse(pattern, flags), [pattern, flags, lang]);
  const ast = parsed.ok ? parsed.ast : null;
  const items = useMemo(() => (ast ? explain(ast, pattern, flags) : []), [ast, pattern, flags, lang]);
  const diagram = useMemo(() => (ast && pattern !== "" ? buildDiagram(ast, flags) : null), [ast, pattern, flags, lang]);

  const outcome = pattern === "" ? null : rawOutcome;
  const result = outcome && outcome.ok ? outcome : null;
  const timedOut = outcome !== null && !outcome.ok && "timeout" in outcome ? outcome : null;
  const engineError = outcome !== null && !outcome.ok && "error" in outcome ? outcome.error : null;

  const partialTestMatches = useMemo(() => {
    if (!result) return 0;
    const expectNone = new Set(tests.filter((t) => t.expect === "none").map((t) => t.id));
    return result.tests.filter((r) => expectNone.has(r.id) && r.matched && !r.whole).length;
  }, [result, tests]);
  const warnings = useMemo(() => (ast && pattern !== "" ? lint(ast, pattern, flags, { text, partialTestMatches }) : []), [ast, pattern, flags, text, partialTestMatches, lang]);

  if (!ready) {
    return (
      <>
        <Suspense fallback={null}>
          <ExampleLoader />
        </Suspense>
        <Skeleton />
      </>
    );
  }

  const matches = result?.matches ?? [];
  const passed = result ? result.tests.filter((t) => t.pass).length : 0;
  const error = !parsed.ok ? parsed : null;

  return (
    <div ref={root} className="space-y-4">
      <Suspense fallback={null}>
        <ExampleLoader />
      </Suspense>

      <Toolbar />

      <section aria-label="Pattern" className="rounded-xl border bg-card p-3 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="pattern" className="font-heading text-sm font-semibold">
            Regular expression
          </label>
          <span className="rounded-full border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">JavaScript (ECMAScript) flavour</span>
        </div>
        <PatternEditor items={items} error={error} />
        {error ? (
          <p role="alert" className="mt-2 flex gap-2 rounded-lg border border-fail/40 bg-fail/8 px-3 py-2 text-[13px] leading-snug">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-fail" aria-hidden="true" />
            <span>
              <span className="font-medium">Invalid pattern</span> <span translate="no">{t("at position {n}", { n: error.index + 1 })}</span>
              {error.index < pattern.length && (
                <>
                  {" "}
                  (<code className="font-mono">{pattern.slice(error.index, Math.max(error.end, error.index + 1)).slice(0, 12)}</code>)
                </>
              )}
              : <span translate="no">{t(error.message)}</span>
            </span>
          </p>
        ) : (
          engineError && (
            <p role="alert" className="mt-2 flex gap-2 rounded-lg border border-fail/40 bg-fail/8 px-3 py-2 text-[13px] leading-snug">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-fail" aria-hidden="true" />
              <span>
                <span className="font-medium">Your browser rejected the pattern:</span> <span translate="no">{t(engineError)}</span>
              </span>
            </p>
          )
        )}
        <div className="mt-3">
          <FlagBar />
        </div>
        {warnings.length > 0 && (
          <div className="mt-3">
            <Warnings warnings={warnings} />
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section aria-label="Test text" className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div role="group" aria-label="Mode" className="inline-flex max-w-full flex-wrap rounded-lg bg-muted p-[3px]">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  title={MODE_INFO[m].hint}
                  onClick={() => lab.edit({ mode: m })}
                  className={cn(
                    "h-7 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {MODE_INFO[m].label}
                </button>
              ))}
            </div>
            <p className="ml-auto flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
              <LoaderCircle
                className={cn("size-3.5 animate-spin transition-opacity", running ? "opacity-100 delay-300" : "opacity-0")}
                aria-hidden="true"
              />
              {pattern === "" ? (
                "No pattern yet"
              ) : result ? (
                <>
                  <span translate="no" className="font-medium text-foreground tabular">
                    {result.truncated
                      ? t("{count}+ matches", { count: matches.length.toLocaleString(lang) })
                      : plural(matches.length, "{count} match", "{count} matches")}
                  </span>
                  <span translate="no" className="tabular">{result.elapsed < 1 ? t("under 1 ms") : new Intl.NumberFormat(lang, { style: "unit", unit: "millisecond", unitDisplay: "short" }).format(Math.round(result.elapsed))}</span>
                </>
              ) : timedOut ? (
                <span className="font-medium text-fail">Timed out</span>
              ) : error || engineError ? (
                "Pattern has an error"
              ) : (
                "Matching…"
              )}
            </p>
          </div>

          <label htmlFor="test-text" className="sr-only">
            Test text
          </label>
          <TextEditor matches={matches} />

          {timedOut && (
            <div role="alert" className="mt-3 rounded-lg border border-fail/40 bg-fail/8 p-3 text-[13px] leading-relaxed">
              <p className="flex items-center gap-2 font-heading text-sm font-semibold">
                <TimerOff className="size-4 text-fail" aria-hidden="true" />
                <span translate="no">{t("Matching was stopped after {seconds} seconds", { seconds: timedOut.limit / 1000 })}</span>
              </p>
              <p className="mt-1.5">
                The search runs in a background worker, so the page stayed usable and the worker was shut down. This pattern is very slow on this text, almost
                certainly because of <strong className="font-semibold">catastrophic backtracking</strong>.
              </p>
              <p className="mt-1.5 text-muted-foreground">
                JavaScript&apos;s regex engine tries one way of matching, and when the rest of the pattern fails it goes back and tries the next. If part of the
                pattern can match the same text in many ways, such as a repeat inside a repeat like <code className="font-mono text-foreground">(a+)+</code> or
                alternatives that overlap like <code className="font-mono text-foreground">(a|aa)*</code>, the engine tries every way of dividing the text before it
                gives up. Each extra character can double the work: 30 characters already mean about a billion attempts.
              </p>
              <p className="mt-1.5 text-muted-foreground">
                To fix it, make sure a repeated part cannot match the same text in two ways: write <code className="font-mono text-foreground">a+</code> instead of{" "}
                <code className="font-mono text-foreground">(a+)+</code>, use a negated class such as <code className="font-mono text-foreground">[^&quot;]*</code>{" "}
                instead of <code className="font-mono text-foreground">.*</code>, and keep alternatives from starting with the same characters.
                {warnings.some((w) => w.id === "nested-quantifier" || w.id === "adjacent-repeats") && " The warning under the pattern points at the likely culprit."}
              </p>
            </div>
          )}

          {mode !== "match" && <OutputPanel mode={mode} result={result} />}
        </section>

        <section aria-label="Results" className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
          <Tabs value={tab} onValueChange={setTab}>
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <TabsList>
                <TabsTrigger value="matches">
                  Matches
                  {result && <span className="rounded-full bg-background px-1.5 text-[11px] tabular">{matches.length}</span>}
                </TabsTrigger>
                <TabsTrigger value="explain">Explain</TabsTrigger>
                <TabsTrigger value="diagram">Diagram</TabsTrigger>
                <TabsTrigger value="tests">
                  Tests
                  {tests.length > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-[11px] tabular",
                        !result ? "bg-background" : passed === tests.length ? "bg-pass/15 text-pass" : "bg-fail/15 text-fail",
                      )}
                    >
                      {result ? `${passed}/${tests.length}` : tests.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="code">Code</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="matches" className="max-h-[38rem] overflow-y-auto pr-1">
              {pattern === "" ? (
                <Empty>Type a pattern above, or pick one from the Library.</Empty>
              ) : result ? (
                <MatchList matches={matches} groupNames={result.groupNames} truncated={result.truncated} />
              ) : timedOut ? (
                <Empty>No matches to show: the search was stopped.</Empty>
              ) : (
                <Empty>{error || engineError ? "Fix the error in the pattern to see its matches." : "Matching…"}</Empty>
              )}
            </TabsContent>

            <TabsContent value="explain" className="max-h-[38rem] overflow-y-auto pr-1">
              {pattern === "" ? (
                <Empty>Type a pattern to see what each part of it does.</Empty>
              ) : ast ? (
                <ExplainPanel items={items} />
              ) : (
                <Empty>Fix the error in the pattern to see its explanation.</Empty>
              )}
            </TabsContent>

            <TabsContent value="diagram">
              {diagram ? (
                <>
                  <RailroadDiagram diagram={diagram} />
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm" className="mt-2">
                        <Maximize2 /> Open full size
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[92vh] w-[96vw] max-w-[96vw] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[min(96vw,90rem)]">
                      <DialogHeader>
                        <DialogTitle>Railroad diagram</DialogTitle>
                        <DialogDescription translate="no" dir="ltr" className="font-mono break-all">
                          /{pattern}/{flags}
                        </DialogDescription>
                      </DialogHeader>
                      <RailroadDiagram diagram={diagram} />
                    </DialogContent>
                  </Dialog>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Read it left to right: every route from the first dot to the last is one way the pattern can match. A loop back is a repeat, a bypass is
                    something optional. Point at a box to see it in the pattern.
                  </p>
                </>
              ) : (
                <Empty>{pattern === "" ? "Type a pattern to see it as a diagram." : "Fix the error in the pattern to see its diagram."}</Empty>
              )}
            </TabsContent>

            <TabsContent value="tests">
              <TestsPanel results={result ? result.tests : null} />
            </TabsContent>

            <TabsContent value="code">
              {pattern === "" ? (
                <Empty>Type a pattern to generate code for it.</Empty>
              ) : ast ? (
                <CodePanel ast={ast} />
              ) : (
                <Empty>Fix the error in the pattern to generate code for it.</Empty>
              )}
            </TabsContent>
          </Tabs>
        </section>
      </div>
    </div>
  );
}
