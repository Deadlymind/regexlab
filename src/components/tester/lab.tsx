"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { type Draft, toast, useClassicWork, useDraft, useHistory } from "@/kit";
import { planTrip, type Trip } from "@/lib/rail/trip";
import type { PatternNode, Span } from "@/lib/regex/ast";
import type { RunSuccess } from "@/lib/regex/engine";
import { explain, type ExplainItem } from "@/lib/regex/explain";
import { lint, type LintWarning } from "@/lib/regex/lint";
import { tryParse } from "@/lib/regex/parser";
import type { RunOutcome } from "@/lib/regex/runner";
import { decodeShare } from "@/lib/regex/share";
import { EMPTY_STATE, type LabState, sameState } from "@/lib/regex/state";
import { CLASSIC_WORK, classicDraft, draftFrom, draftText, isClassicDraft } from "@/lib/regex/storage";
import { exampleIn, inWords, startWork, type Work, workOf } from "@/lib/regex/work";
import { useLocale } from "@/use-locale";
import { fitting } from "./fitting";
import { useRun } from "./use-run";

/** Everything the parts of the tester share. */
export interface Lab {
  work: LabState;
  /** Changes with the same label in quick succession are one step to undo. */
  edit: (patch: Partial<LabState>, label?: string) => void;
  /** Puts something else on the workbench, as one step that a message offers to undo. */
  load: (work: Work, message: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  draft: Draft;
  ast: PatternNode | null;
  problem: { message: string; index: number; end: number } | null;
  trip: Trip;
  items: ExplainItem[];
  warnings: LintWarning[];
  outcome: RunOutcome | null;
  result: RunSuccess | null;
  /** True when the matches belong to the pattern and the text as they are now, not to a moment ago. */
  fresh: boolean;
  /** The same for everything: the mode, the replacement and the tests as well. */
  exact: boolean;
  /** True while a run takes long enough to be worth a word. */
  running: boolean;
  /** Which match the step view shows. */
  chosen: number;
  /** With `go` the train sets off at once. */
  choose: (match: number, go?: boolean) => void;
  /** When the train was last sent off from elsewhere on the page. */
  departure: number;
  /** Another text on the platform: a test or an example instead of the text. */
  guest: string | null;
  invite: (text: string | null) => void;
}

/** A part of the pattern that is pointed at, and a match. Kept apart, because they change with every move of the mouse. */
export interface Lit {
  span: Span | null;
  light: (span: Span | null) => void;
  /** Keeps a part lit after a tap, until it is tapped again. */
  pin: (span: Span | null) => void;
}
export interface Near {
  match: { index: number; from: "text" | "list" } | null;
  point: (index: number | null, from?: "text" | "list") => void;
}

const LabContext = createContext<Lab | null>(null);
const LitContext = createContext<Lit | null>(null);
const NearContext = createContext<Near | null>(null);

function need<T>(value: T | null): T {
  if (!value) throw new Error("This part belongs in the tester.");
  return value;
}
export const useLab = (): Lab => need(useContext(LabContext));
export const useLit = (): Lit => need(useContext(LitContext));
export const useNear = (): Near => need(useContext(NearContext));

const same = (a: Span | null, b: Span | null) => a === b || (a !== null && b !== null && a.start === b.start && a.end === b.end);

export function LabProvider({ children }: { children: ReactNode }) {
  const lang = useLocale();
  const history = useHistory<Work>(startWork);
  const { value, set, reset, undo, redo, canUndo, canRedo } = history;
  const work = useMemo(() => {
    void lang;
    return inWords(value);
  }, [value, lang]);

  const edit = useCallback(
    (patch: Partial<LabState>, label?: string) =>
      set((now) => {
        const before = inWords(now);
        const next = { ...before, ...patch };
        return sameState(next, before) ? now : next;
      }, label),
    [set],
  );
  const load = useCallback(
    (next: Work, message: string) => {
      set(next);
      // The message leaves with the next change, so its button never takes back anything else.
      toast.success(message, { id: "loaded", action: { label: t("Undo"), onClick: undo } });
    },
    [set, undo],
  );

  // The untouched first example is nothing to keep. Everything else is, also when it only has been opened.
  const draft = useDraft<Work>("tester", value === startWork ? null : value, reset, 1);
  const { ready } = draft;
  /** The work as it was found here. */
  const [found, setFound] = useState<Work | null>(null);
  if (ready && !found) setFound(value);
  const copy = useMemo(() => (found && isClassicDraft(found) ? found : null), [found]);
  const opened = useRef(false);
  const linked = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const visit = () => {
      const { hash, search, pathname } = window.location;
      const shared = decodeShare(hash);
      const example = exampleIn(search);
      if (!shared && !example) return false;
      window.history.replaceState(window.history.state, "", pathname);
      // Over the work of the last visit, which stays one step away.
      if (shared) load({ ...shared, tests: fitting(shared.tests, 0) }, t("Opened the pattern from the link"));
      else if (example) load(workOf(example), t("Loaded “{title}” from the library", { title: t(example.title) }));
      return true;
    };
    if (!opened.current) {
      opened.current = true;
      linked.current = visit();
    }
    const change = () => void visit();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [ready, load]);

  // A copy of what is open in the classic design follows it, as long as nobody has changed it here.
  // Whoever comes by a link wants to see what is behind the link.
  useClassicWork(CLASSIC_WORK, {
    ready,
    empty: value === startWork || value === copy,
    read: () => {
      const open = linked.current ? null : classicDraft();
      return open && draftText(open);
    },
    open: (text) => {
      const open = draftFrom(text);
      if (open) set(open);
    },
  });

  const { pattern, flags, text, tests } = work;
  const { outcome, running, fresh, exact } = useRun(work);
  const result = outcome?.ok ? outcome : null;
  const parsed = useMemo(() => {
    void lang;
    const tree = tryParse(pattern, flags);
    return { tree, trip: planTrip(pattern, flags), items: tree.ok ? explain(tree.ast, pattern, flags) : [] };
  }, [pattern, flags, lang]);
  const { tree, trip, items } = parsed;
  const partial = useMemo(() => {
    const unwanted = new Set(tests.filter((test) => test.expect === "none").map((test) => test.id));
    return (result?.tests ?? []).filter((test) => unwanted.has(test.id) && test.matched && !test.whole).length;
  }, [result, tests]);
  const warnings = useMemo(() => {
    void lang;
    return tree.ok && pattern ? lint(tree.ast, pattern, flags, { text, partialTestMatches: partial }) : [];
  }, [tree, pattern, flags, text, partial, lang]);

  const [chosen, setChosen] = useState(0);
  const [guest, setGuest] = useState<string | null>(null);
  const [departure, setDeparture] = useState(0);
  const count = result?.matches.length ?? 0;
  const lab = useMemo<Lab>(
    () => ({
      work,
      edit,
      load: (next, message) => {
        setChosen(0);
        setGuest(null);
        load(next, message);
      },
      undo,
      redo,
      canUndo,
      canRedo,
      draft,
      ast: tree.ok ? tree.ast : null,
      problem: tree.ok ? null : tree,
      trip,
      items,
      warnings,
      outcome,
      result,
      fresh,
      exact,
      running,
      chosen: Math.min(chosen, Math.max(0, count - 1)),
      choose: (match, go) => {
        setGuest(null);
        setChosen(match);
        if (go) setDeparture(performance.now());
      },
      departure,
      guest,
      invite: (text) => {
        setGuest(text);
        if (text !== null) setDeparture(performance.now());
      },
    }),
    [work, edit, load, undo, redo, canUndo, canRedo, draft, tree, trip, items, warnings, outcome, result, fresh, exact, running, chosen, count, guest, departure],
  );

  // Only parts of the pattern as it is now can be lit.
  const [lit, setLit] = useState<{ pattern: string; over: Span | null; pinned: Span | null }>({ pattern, over: null, pinned: null });
  const current = lit.pattern === pattern ? lit : { pattern, over: null, pinned: null };
  const { over, pinned } = current;
  const litValue = useMemo<Lit>(
    () => ({
      span: over ?? pinned,
      light: (span) => setLit((was) => (was.pattern === pattern && same(was.over, span) ? was : { pattern, over: span && { start: span.start, end: span.end }, pinned: was.pattern === pattern ? was.pinned : null })),
      pin: (span) => setLit((was) => ({ pattern, over: null, pinned: same(was.pinned, span) ? null : span && { start: span.start, end: span.end } })),
    }),
    [pattern, over, pinned],
  );
  const [match, setMatch] = useState<Near["match"]>(null);
  const near = useMemo<Near>(
    () => ({
      match: match && match.index < count ? match : null,
      point: (index, from = "text") => setMatch((was) => (index === null ? null : was?.index === index && was.from === from ? was : { index, from })),
    }),
    [match, count],
  );
  return (
    <LabContext.Provider value={lab}>
      <LitContext.Provider value={litValue}>
        <NearContext.Provider value={near}>{children}</NearContext.Provider>
      </LitContext.Provider>
    </LabContext.Provider>
  );
}

export const emptyWork: Work = EMPTY_STATE;
