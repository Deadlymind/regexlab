"use client";

import { useSyncExternalStore } from "react";

/** What was written last in each lesson, and whether the lesson has been solved. It lies in this browser only. */
export const PROGRESS_KEY = "regexlab:lessons";
export interface Attempt {
  pattern: string;
  solved: boolean;
}
export type Progress = Readonly<Record<string, Attempt>>;

const none: Progress = {};
const listeners = new Set<() => void>();
let now: Progress | null = null;

const isAttempt = (value: unknown): value is Attempt => typeof value === "object" && value !== null && typeof (value as Attempt).pattern === "string" && typeof (value as Attempt).solved === "boolean";

function read(): Progress {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "{}");
    if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return none;
    return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, Attempt] => isAttempt(entry[1])));
  } catch {
    return none;
  }
}
function tell(next: Progress): void {
  now = next;
  for (const listener of listeners) listener();
}
function listen(listener: () => void): () => void {
  const other = (event: StorageEvent) => {
    if (event.key === null || event.key === PROGRESS_KEY) tell(read());
  };
  listeners.add(listener);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", other);
  };
}

export const useProgress = (): Progress =>
  useSyncExternalStore(
    listen,
    () => (now ??= read()),
    () => none,
  );

/** Keeps what was written in a lesson. Once solved it stays solved. Where nothing can be stored it holds until the page is closed. */
export function note(lesson: string, pattern: string, solved: boolean): void {
  const known = now ?? read();
  const before = known[lesson];
  const attempt = { pattern, solved: solved || Boolean(before?.solved) };
  if (before && before.pattern === attempt.pattern && before.solved === attempt.solved) return;
  restoreProgress({ ...known, [lesson]: attempt });
}

/** Puts all lessons back to the start. Returns what was there, for {@link restoreProgress}. */
export function forgetProgress(): Progress {
  const before = now ?? read();
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // Nothing is stored then.
  }
  tell(none);
  return before;
}

export function restoreProgress(progress: Progress): void {
  tell(progress);
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // The browser stores nothing, or its room is used up.
  }
}
