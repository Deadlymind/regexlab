"use client";

import { useSyncExternalStore } from "react";
import type { Span } from "@/lib/regex/ast";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory, type History } from "@/lib/regex/history";
import type { RunOutcome } from "@/lib/regex/runner";
import { decodeShare } from "@/lib/regex/share";
import { DEFAULT_STATE, newId, sameState, type LabState } from "@/lib/regex/state";
import { loadDraft, loadSaved, storeDraft, storeSaved, type SavedPattern } from "@/lib/regex/storage";

export interface LabStore {
  /** False until the saved draft or a share link has been read (never on the server). */
  ready: boolean;
  history: History<LabState>;
  /** Result of the most recent finished run, and whether a newer run is in progress. */
  outcome: RunOutcome | null;
  running: boolean;
  /** Part of the pattern under the pointer or keyboard focus, shared by the editor, the explanation and the diagram. */
  hover: Span | null;
  /** Match under the pointer, and where the pointer is, so the other side can scroll to it. */
  hoverMatch: { index: number; from: "text" | "list" } | null;
  saved: SavedPattern[];
}

let state: LabStore = {
  ready: false,
  history: createHistory(DEFAULT_STATE),
  outcome: null,
  running: false,
  hover: null,
  hoverMatch: null,
  saved: [],
};
const serverState = state;
const listeners = new Set<() => void>();

function set(patch: Partial<LabStore>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Subscribes a component to one piece of the store. The selector must return a value that is stable while the store is unchanged. */
export function useLab<T>(selector: (s: LabStore) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(serverState),
  );
}

let draftTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleDraft(): void {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => storeDraft(state.history.present), 400);
}

function commit(history: History<LabState>): void {
  set({ history, hover: null, hoverMatch: null });
  scheduleDraft();
}

/** Reads a share link from the address bar, loads it and removes it from the URL so that later edits are not overridden by it on reload. */
function takeShareFromLocation(): LabState | null {
  const shared = decodeShare(window.location.hash);
  if (!shared) return null;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return shared;
}

export const lab = {
  get: (): LabStore => state,

  /** Loads the share link in the URL if there is one, otherwise the draft from the last visit. Safe to call more than once. */
  init(): void {
    const shared = takeShareFromLocation();
    if (!state.ready) {
      // A share link opens over the draft from the last visit: keep that draft one Undo away, as the other
      // ways of loading an experiment do.
      const draft = loadDraft();
      let history = createHistory(draft ?? shared ?? DEFAULT_STATE);
      if (draft && shared && !sameState(shared, draft)) history = pushHistory(history, shared);
      set({ ready: true, history, saved: loadSaved() });
      if (shared) scheduleDraft();
    } else if (shared && !sameState(shared, state.history.present)) {
      commit(pushHistory(state.history, shared));
    }
  },

  /** Changes part of the experiment. Edits with the same `key` in quick succession share one undo step. */
  edit(patch: Partial<LabState>, key?: string): void {
    const next = { ...state.history.present, ...patch };
    if (sameState(next, state.history.present)) return;
    commit(pushHistory(state.history, next, { key }));
  },

  /** Replaces the whole experiment (library entry, saved pattern, share link) as one undo step. */
  load(next: LabState): void {
    commit(pushHistory(state.history, next));
  },

  undo(): void {
    if (canUndo(state.history)) commit(undoHistory(state.history));
  },

  redo(): void {
    if (canRedo(state.history)) commit(redoHistory(state.history));
  },

  setRunning(running: boolean): void {
    if (state.running !== running) set({ running });
  },

  setOutcome(outcome: RunOutcome): void {
    set({ outcome, running: false });
  },

  setHover(hover: Span | null): void {
    const current = state.hover;
    if (current === hover || (current && hover && current.start === hover.start && current.end === hover.end)) return;
    set({ hover: hover ? { start: hover.start, end: hover.end } : null });
  },

  setHoverMatch(index: number | null, from: "text" | "list" = "text"): void {
    const current = state.hoverMatch;
    if (index === null ? current === null : current?.index === index && current.from === from) return;
    set({ hoverMatch: index === null ? null : { index, from } });
  },

  /** Saves the current experiment under a name. Returns false when the browser refused to store it. */
  save(name: string): boolean {
    const entry: SavedPattern = { id: newId(), name, savedAt: Date.now(), state: state.history.present };
    // Built from what is stored now, not from this tab's copy: another tab may have saved since.
    const saved = [entry, ...loadSaved()];
    if (!storeSaved(saved)) return false;
    set({ saved });
    return true;
  },

  removeSaved(id: string): void {
    const saved = loadSaved().filter((s) => s.id !== id);
    storeSaved(saved);
    set({ saved });
  },

  renameSaved(id: string, name: string): void {
    const saved = loadSaved().map((s) => (s.id === id ? { ...s, name } : s));
    storeSaved(saved);
    set({ saved });
  },
};
