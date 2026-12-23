import { fromClassic } from "../../kit/classic";
import { DEFAULT_STATE, newId, sameState, sanitizeState, type LabState } from "./state";

/** Saved patterns live in the browser's localStorage and nowhere else. */

export interface SavedPattern {
  id: string;
  name: string;
  savedAt: number;
  state: LabState;
}

export const SAVED_KEY = "regexlab:patterns";
/** What the classic design keeps at the same address. It is read here and never written, moved or deleted. */
export const CLASSIC_SAVED = "regexlab:saved";
const CLASSIC_DRAFT = "regexlab:draft";
/** Names for the kit's notes about what was taken over. */
const CLASSIC_LIST = "patterns";
export const CLASSIC_WORK = "tester";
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

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage is blocked: then there is nothing in it either.
  }
}

function listIn(key: string): SavedPattern[] {
  const data = read(key);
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

const entryText = ({ name, state }: SavedPattern): string => JSON.stringify([name, draftText(state)]);

/** Puts what was saved in the classic design among the own patterns, the newest first. */
function joined(own: readonly SavedPattern[], news: readonly SavedPattern[]): SavedPattern[] {
  const all = [...own];
  for (const one of news) {
    const at = all.findIndex(({ id }) => id === one.id);
    // The same version under another name was given that name over there.
    if (at >= 0 && draftText(all[at].state) === draftText(one.state)) all[at] = { ...all[at], name: one.name };
    else if (!all.some((mine) => entryText(mine) === entryText(one))) all.push(at < 0 ? one : { ...one, id: newId() });
  }
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

/** Set as long as patterns of the classic design are shown here, but not stored yet. */
let owed: (() => void) | null = null;

export function loadSaved(): SavedPattern[] {
  const own = listIn(SAVED_KEY);
  const { news, taken } = fromClassic(CLASSIC_LIST, listIn(CLASSIC_SAVED), entryText);
  owed = news.length ? taken : null;
  if (!news.length) return own;
  const all = joined(own, news);
  storeSaved(all);
  return all;
}

/** Whoever adds a pattern looks at {@link MAX_SAVED} first. Here nothing is cut off, or it would be lost without a word. */
export function storeSaved(list: SavedPattern[]): boolean {
  if (!write(SAVED_KEY, list)) return false;
  owed?.();
  owed = null;
  return true;
}

export const classicSaved = (): SavedPattern[] => listIn(CLASSIC_SAVED);

/** What is open in the classic design. Null when that is nothing, or only the example that it begins with. */
export function classicDraft(): LabState | null {
  const state = sanitizeState(read(CLASSIC_DRAFT));
  return state && (state.pattern || state.text) && !sameState(state, DEFAULT_STATE) ? state : null;
}

/** Work as text, the same for the same work, and back again. The kit compares it with what was taken over before. */
export const draftText = ({ pattern, flags, text, mode, replacement, template, tests }: LabState): string => JSON.stringify({ pattern, flags, text, mode, replacement, template, tests: tests.map((test) => ({ text: test.text, expect: test.expect })) });
export const draftFrom = (text: string): LabState | null => sanitizeState(JSON.parse(text));

/** Whether this work came from the classic design and was not touched here since. */
export function isClassicDraft(work: LabState): boolean {
  const { first, news } = fromClassic(CLASSIC_WORK, [draftText(work)], String);
  return !first && news.length === 0;
}

/** Deletes the saved patterns of both designs, and what is open in the classic one. Only for a button that says so. */
export function clearSaved(): void {
  for (const key of [SAVED_KEY, CLASSIC_SAVED, CLASSIC_DRAFT]) remove(key);
  // The same patterns are news again when somebody saves them once more.
  for (const name of [CLASSIC_LIST, CLASSIC_WORK]) fromClassic(name, []).taken();
}
