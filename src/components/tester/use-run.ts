"use client";

import { useEffect, useRef, useState } from "react";
import type { RunRequest } from "@/lib/regex/engine";
import { RegexRunner, type RunOutcome } from "@/lib/regex/runner";

/** Runs the work in the background, a moment after the last change. */
export function useRun(work: RunRequest): { outcome: RunOutcome | null; running: boolean; fresh: boolean } {
  const { pattern, flags, text, mode, replacement, template, tests } = work;
  const [state, setState] = useState<{ outcome: RunOutcome | null; running: boolean; of: string[] }>({ outcome: null, running: false, of: [] });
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
      void runner.current?.run({ pattern, flags, text, mode, replacement, template, tests }).then((outcome) => {
        clearTimeout(slow);
        if (active && outcome) setState({ outcome, running: false, of: [pattern, flags, text] });
      });
    }, 40);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(slow);
    };
  }, [pattern, flags, text, mode, replacement, template, tests]);
  if (!pattern) return { outcome: null, running: false, fresh: false };
  return { ...state, fresh: state.of[0] === pattern && state.of[1] === flags && state.of[2] === text };
}
