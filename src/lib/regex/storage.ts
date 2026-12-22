import { newId, sanitizeState, type LabState } from "./state";

/** Saved patterns live in the browser's localStorage and nowhere else. */

export interface SavedPattern {
  id: string;
  name: string;
  savedAt: number;
  state: LabState;
}

const SAVED_KEY = "regexlab:saved";
const DRAFT_KEY = "regexlab:draft";
export const MAX_SAVED = 200;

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

/** Whoever adds a pattern looks at {@link MAX_SAVED} first. Here nothing is cut off, or it would be lost without a word. */
export function storeSaved(list: SavedPattern[]): boolean {
  return write(SAVED_KEY, list);
}

/** The work in progress was kept here until December 2026. It now lies where the kit keeps drafts. */
export function oldDraft(): LabState | null {
  return sanitizeState(read(DRAFT_KEY));
}

export function dropOldDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage is blocked: then there is nothing in it either.
  }
}

export function clearSaved(): void {
  try {
    window.localStorage.removeItem(SAVED_KEY);
  } catch {
    // As above.
  }
}
