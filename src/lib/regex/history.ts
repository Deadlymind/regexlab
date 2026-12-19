/** Undo and redo as plain data: a list of earlier values, the current one, and the values that were undone. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** What kind of edit produced `present`; consecutive edits of the same kind are merged into one step. */
  lastKey: string | null;
  lastTime: number;
}

export interface PushOptions {
  /** Edits with the same key that follow each other quickly become one undo step (typing in one field, for example). */
  key?: string;
  /** Current time in milliseconds. */
  now?: number;
  /** How long two edits with the same key may be apart and still be merged. */
  mergeWindow?: number;
}

const LIMIT = 200;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastKey: null, lastTime: 0 };
}

/** Records a new value. Clears the redo list. */
export function pushHistory<T>(history: History<T>, next: T, options: PushOptions = {}): History<T> {
  const now = options.now ?? Date.now();
  const key = options.key ?? null;
  const merge = key !== null && key === history.lastKey && now - history.lastTime < (options.mergeWindow ?? 800) && history.past.length > 0;
  if (merge) return { ...history, present: next, future: [], lastTime: now };
  const past = [...history.past, history.present];
  if (past.length > LIMIT) past.splice(0, past.length - LIMIT);
  return { past, present: next, future: [], lastKey: key, lastTime: now };
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0;
}

export function undoHistory<T>(history: History<T>): History<T> {
  if (!canUndo(history)) return history;
  const past = history.past.slice(0, -1);
  return { past, present: history.past[history.past.length - 1], future: [history.present, ...history.future], lastKey: null, lastTime: 0 };
}

export function redoHistory<T>(history: History<T>): History<T> {
  if (!canRedo(history)) return history;
  return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1), lastKey: null, lastTime: 0 };
}
