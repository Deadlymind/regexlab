"use client";

import { useSyncExternalStore } from "react";
import { newId, type LabState } from "./state";
import { CLASSIC_SAVED, clearSaved, loadSaved, MAX_SAVED, SAVED_KEY, type SavedPattern, storeSaved } from "./storage";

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
    // Also when the classic design is open in another tab, and something is saved there.
    if (event.key === null || event.key === SAVED_KEY || event.key === CLASSIC_SAVED) tell(loadSaved());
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

/** Saves the work under a name. A name that is taken gets the new version, and `back` brings the old one back. */
export function savePattern(name: string, state: LabState): { how: "saved" | "full" | "refused" } | { how: "replaced"; back: () => void } {
  const before = loadSaved();
  const index = before.findIndex((one) => one.name === name);
  const old = index < 0 ? undefined : before[index];
  if (!old && before.length >= MAX_SAVED) return { how: "full" };
  const entry: SavedPattern = { id: old?.id ?? newId(), name, savedAt: Date.now(), state };
  if (!store([entry, ...before.filter((one) => one !== old)])) return { how: "refused" };
  if (!old) return { how: "saved" };
  const back = () => {
    const others = loadSaved().filter((one) => one.id !== old.id);
    store([...others.slice(0, index), old, ...others.slice(index)]);
  };
  return { how: "replaced", back };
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

/** Deletes the patterns of this design and everything that the classic one keeps. */
export function removeAll(): void {
  clearSaved();
  tell([]);
}

/** False when the browser refuses to store the new name. */
export function renameSaved(id: string, name: string): boolean {
  return store(loadSaved().map((one) => (one.id === id ? { ...one, name } : one)));
}
