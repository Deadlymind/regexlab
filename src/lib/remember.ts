"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A small choice of the visitor, such as an open or a folded part, kept in this browser. */
const listeners = new Set<() => void>();
const kept = new Map<string, string | null>();

function read(key: string): string | null {
  if (!kept.has(key)) {
    try {
      kept.set(key, window.localStorage.getItem(key));
    } catch {
      kept.set(key, null);
    }
  }
  return kept.get(key) ?? null;
}

export function useRemembered(key: string, first: string): [value: string, change: (value: string) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => read(key) ?? first,
    () => first,
  );
  const change = useCallback(
    (next: string) => {
      kept.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Then it holds until the page is closed.
      }
      for (const listener of listeners) listener();
    },
    [key],
  );
  return [value, change];
}
