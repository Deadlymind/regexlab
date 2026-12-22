"use client";

import { useSyncExternalStore } from "react";
import { newId, type LabState } from "./state";
import { clearSaved, loadSaved, MAX_SAVED, type SavedPattern, storeSaved } from "./storage";

/** The saved patterns, as all parts of the page see them. Read again before every change: another tab may have saved since. */
let list: SavedPattern[] | null = null;
const none: SavedPattern[] = [];
const listeners = new Set<() => void>();

function tell(next: SavedPattern[]): void {
  list = next;
  for (const listener of listeners) listener();
}
function listen(listener: () => void): () => void {
  const other = (event: StorageEvent) => {
    if (event.key === null || event.key === "regexlab:saved") tell(loadSaved());
  };
  listeners.add(listener);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", other);
  };
}
const now = (): SavedPattern[] => (list ??= loadSaved());

export const useSaved = (): SavedPattern[] =>
  useSyncExternalStore(
    listen,
    now,
    () => none,
  );

function store(next: SavedPattern[]): boolean {
  if (!storeSaved(next)) return false;
  tell(next);
  return true;
}

/** Saves the work under a name. A name that is taken gets the new version. */
export function savePattern(name: string, state: LabState): "saved" | "replaced" | "full" | "refused" {
  const before = loadSaved();
  const old = before.find((one) => one.name === name);
  if (!old && before.length >= MAX_SAVED) return "full";
  const entry: SavedPattern = { id: old?.id ?? newId(), name, savedAt: Date.now(), state };
  return store([entry, ...before.filter((one) => one !== old)]) ? (old ? "replaced" : "saved") : "refused";
}

/** Removes a pattern and returns the way back. */
export function removeSaved(id: string): () => void {
  const before = loadSaved();
  const index = before.findIndex((one) => one.id === id);
  if (index < 0) return () => undefined;
  const entry = before[index];
  store(before.filter((one) => one.id !== id));
  return () => {
    const current = loadSaved();
    if (!current.some((one) => one.id === id)) store([...current.slice(0, index), entry, ...current.slice(index)]);
  };
}

export function removeAll(): void {
  clearSaved();
  tell([]);
}

export function renameSaved(id: string, name: string): void {
  store(loadSaved().map((one) => (one.id === id ? { ...one, name } : one)));
}
