"use client";

import { useEffect, useRef, useState } from "react";
import type { Answer, Question } from "@/lib/rail/count.worker";
import { Counter } from "@/lib/rail/counter";

/** The answer to a question, worked out away from the page a moment after it was asked. The old one stays until then. */
export function useAnswer<Q extends Question>(question: Q | null, wait = 350): { answer: Answer<Q> | "late" | undefined; fresh: boolean } {
  const [state, setState] = useState<{ key: string; answer: Answer<Q> | "late" } | null>(null);
  const counter = useRef<Counter | null>(null);
  const key = question ? JSON.stringify(question) : "";
  useEffect(
    () => () => {
      counter.current?.close();
      counter.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => {
      counter.current ??= new Counter();
      counter.current.ask(JSON.parse(key) as Q, (answer) => setState({ key, answer }));
    }, wait);
    return () => {
      clearTimeout(timer);
      counter.current?.stop();
    };
  }, [key, wait]);
  return { answer: state?.answer, fresh: state?.key === key };
}
