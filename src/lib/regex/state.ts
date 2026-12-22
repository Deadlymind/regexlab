import { normalizeFlags } from "./flags";

export type Mode = "match" | "replace" | "split" | "list";
export const MODES: Mode[] = ["match", "replace", "split", "list"];

export interface TestCase {
  id: string;
  text: string;
  /** `match`: the pattern must find a match in the line. `none`: it must not. */
  expect: "match" | "none";
}

/** Everything that defines one experiment: what is saved, shared and kept in the undo history. */
export interface LabState {
  pattern: string;
  flags: string;
  text: string;
  mode: Mode;
  /** Replacement string for replace mode. */
  replacement: string;
  /** Template applied to each match in list mode. */
  template: string;
  tests: TestCase[];
}

let counter = 0;
/** A short id that is unique within the page. */
export function newId(): string {
  counter += 1;
  return `t${Date.now().toString(36)}${counter.toString(36)}`;
}

export function makeTests(match: string[], none: string[]): TestCase[] {
  return [
    ...match.map((text): TestCase => ({ id: newId(), text, expect: "match" })),
    ...none.map((text): TestCase => ({ id: newId(), text, expect: "none" })),
  ];
}

export const DEFAULT_STATE: LabState = {
  pattern: "(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])",
  flags: "g",
  text: "Released 2024-03-15, patched 2024-04-02.\nNot dates: 2024-13-01, 24-03-15, 2024-00-10.\nNext review on 2025-01-31.",
  mode: "match",
  replacement: "$<day>/$<month>/$<year>",
  template: "$<year> · $<month> · $<day>\\n",
  tests: [
    { id: "d1", text: "2024-03-15", expect: "match" },
    { id: "d2", text: "1999-12-31", expect: "match" },
    { id: "d3", text: "2024-13-01", expect: "none" },
    { id: "d4", text: "2024-02-32", expect: "none" },
  ],
};

export const EMPTY_STATE: LabState = {
  pattern: "",
  flags: "g",
  text: "",
  mode: "match",
  replacement: "",
  template: "$&\\n",
  tests: [],
};

/** The most tests that can be added. Nothing is cut off in here, or it would be lost without a word. */
export const MAX_TESTS = 500;

/** Validates data that came from outside (a share link or localStorage). Returns null when it is not usable. */
export function sanitizeState(value: unknown): LabState | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.pattern !== "string") return null;
  const str = (x: unknown, fallback: string) => (typeof x === "string" ? x : fallback);
  const tests: TestCase[] = [];
  if (Array.isArray(v.tests)) {
    for (const item of v.tests) {
      if (typeof item !== "object" || item === null) continue;
      const t = item as Record<string, unknown>;
      if (typeof t.text !== "string") continue;
      tests.push({ id: newId(), text: t.text, expect: t.expect === "none" ? "none" : "match" });
    }
  }
  return {
    pattern: v.pattern,
    flags: normalizeFlags(str(v.flags, "")),
    text: str(v.text, ""),
    mode: MODES.includes(v.mode as Mode) ? (v.mode as Mode) : "match",
    replacement: str(v.replacement, ""),
    template: str(v.template, EMPTY_STATE.template),
    tests,
  };
}

/** True when two states describe the same experiment (test ids are ignored). */
export function sameState(a: LabState, b: LabState): boolean {
  return (
    a.pattern === b.pattern &&
    a.flags === b.flags &&
    a.text === b.text &&
    a.mode === b.mode &&
    a.replacement === b.replacement &&
    a.template === b.template &&
    a.tests.length === b.tests.length &&
    a.tests.every((t, i) => t.text === b.tests[i].text && t.expect === b.tests[i].expect)
  );
}
