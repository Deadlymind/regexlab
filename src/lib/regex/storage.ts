import { newId, sanitizeState, type LabState } from "./state";

/** Saved patterns and the working draft live in the browser's localStorage and nowhere else. */

export interface SavedPattern {
  id: string;
  name: string;
  savedAt: number;
  state: LabState;
}

const SAVED_KEY = "regexlab:saved";
const DRAFT_KEY = "regexlab:draft";
const MAX_SAVED = 200;

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // storage is full or blocked
  }
}

export function loadSaved(): SavedPattern[] {
  const data = read(SAVED_KEY);
  if (!Array.isArray(data)) return [];
  const out: SavedPattern[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const v = item as Record<string, unknown>;
    const state = sanitizeState(v.state);
    if (!state || typeof v.name !== "string") continue;
    out.push({
      id: typeof v.id === "string" ? v.id : newId(),
      name: v.name,
      savedAt: typeof v.savedAt === "number" ? v.savedAt : 0,
      state,
    });
  }
  return out;
}

export function storeSaved(list: SavedPattern[]): boolean {
  return write(SAVED_KEY, list.slice(0, MAX_SAVED));
}

export function loadDraft(): LabState | null {
  return sanitizeState(read(DRAFT_KEY));
}

export function storeDraft(state: LabState): boolean {
  return write(DRAFT_KEY, state);
}
