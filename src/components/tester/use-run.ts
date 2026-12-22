"use client";

import { useEffect, useRef, useState } from "react";
import type { RunRequest } from "@/lib/regex/engine";
import { RegexRunner, type RunOutcome } from "@/lib/regex/runner";

/** Runs the work in the background, a moment after the last change. */
export function useRun(work: RunRequest): { outcome: RunOutcome | null; running: boolean; fresh: boolean; exact: boolean } {
  const { pattern, flags, text, mode, replacement, template, tests } = work;
  const [state, setState] = useState<{ outcome: RunOutcome | null; running: boolean; of: RunRequest | null }>({ outcome: null, running: false, of: null });
  const runner = useRef<RegexRunner | null>(null);
  useEffect(() => {
    const mine = new RegexRunner();
    runner.current = mine;
    return () => {
      mine.dispose();
      runner.current = null;
    };
  }, []);
  useEffect(() => {
    if (!pattern) return;
    let active = true;
    let slow: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      slow = setTimeout(() => setState((was) => ({ ...was, running: true })), 250);
      const of = { pattern, flags, text, mode, replacement, template, tests };
      void runner.current?.run(of).then((outcome) => {
        clearTimeout(slow);
        if (active && outcome) setState({ outcome, running: false, of });
      });
    }, 40);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(slow);
    };
  }, [pattern, flags, text, mode, replacement, template, tests]);
  if (!pattern) return { outcome: null, running: false, fresh: false, exact: false };
  const { outcome, running, of } = state;
  const fresh = of !== null && of.pattern === pattern && of.flags === flags && of.text === text;
  return { outcome, running, fresh, exact: fresh && of.mode === mode && of.replacement === replacement && of.template === template && of.tests === tests };
}
