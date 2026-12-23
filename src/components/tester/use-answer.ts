"use client";

import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import type { Answer, Question } from "@/lib/rail/count.worker";
import { Counter, type Unanswered } from "@/lib/rail/counter";

export const unanswered = (answer: unknown): answer is Unanswered => answer === "late" || answer === "alone";
/** What to say instead of an answer. */
export const whyNot = (why: Unanswered): string => (why === "late" ? t("This took too long on this device and was stopped.") : t("This did not work. Reload the page to try again."));

/** The answer to a question, worked out away from the page a moment after it was asked. The old one stays until then. */
export function useAnswer<Q extends Question>(question: Q | null, wait = 350): { answer: Answer<Q> | Unanswered | undefined; fresh: boolean } {
  const [state, setState] = useState<{ key: string; answer: Answer<Q> | Unanswered } | null>(null);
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
