"use client";

import { useSyncExternalStore } from "react";

/** Which lessons are solved, and with which pattern. It lies in this browser only. */
export const PROGRESS_KEY = "regexlab:lessons";
export type Progress = Readonly<Record<string, string>>;

const none: Progress = {};
const listeners = new Set<() => void>();
let now: Progress | null = null;

function read(): Progress {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "{}");
    if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return none;
    return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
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

/** Notes a solution. Returns false when this browser stores nothing; then it holds until the page is closed. */
export function solve(lesson: string, pattern: string): boolean {
  const next = { ...read(), ...now, [lesson]: pattern };
  tell(next);
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function forgetProgress(): void {
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // Nothing is stored then.
  }
  tell(none);
}
