import { cleanNativeMessage, tryParse } from "./parser";
import type { Mode, TestCase } from "./state";
import { expandTemplate, parseTemplate, unescapeTemplate } from "./template";

/** Work for the matching engine. Runs inside a Web Worker in the app, and directly in unit tests. */
export interface RunRequest {
  pattern: string;
  flags: string;
  text: string;
  mode: Mode;
  replacement: string;
  template: string;
  tests: TestCase[];
  /** Stop collecting after this many matches. */
  maxMatches?: number;
}

export interface Capture {
  start: number;
  end: number;
  text: string;
}

export interface MatchResult {
  index: number;
  end: number;
  text: string;
  /** Captures by number: `groups[0]` is group 1. Null when the group did not take part in the match. */
  groups: (Capture | null)[];
}

export interface TestResult {
  id: string;
  /** Whether the pattern found a match in the line. */
  matched: boolean;
  /** Whether that is what the test expected. */
  pass: boolean;
  /** True when the match covers the whole line. */
  whole: boolean;
}

export interface RunSuccess {
  ok: true;
  matches: MatchResult[];
  /** True when there were more matches than `maxMatches`. */
  truncated: boolean;
  /** Names of the capture groups by number: `groupNames[0]` belongs to group 1. */
  groupNames: (string | undefined)[];
  /** Result of replace or list mode. */
  output?: string;
  /** Result of split mode. */
  parts?: (string | undefined)[];
  tests: TestResult[];
  /** Milliseconds spent matching. */
  elapsed: number;
}

export interface RunFailure {
  ok: false;
  /** The engine's reason for rejecting the pattern. */
  error: string;
}

export type RunResult = RunSuccess | RunFailure;

export const DEFAULT_MAX_MATCHES = 5000;
const MAX_PARTS = 10000;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Position after one character, so an empty match cannot be found at the same place twice. */
function advance(text: string, index: number, unicode: boolean): number {
  if (!unicode || index + 1 >= text.length) return index + 1;
  const code = text.charCodeAt(index);
  if (code < 0xd800 || code > 0xdbff) return index + 1;
  const next = text.charCodeAt(index + 1);
  return next >= 0xdc00 && next <= 0xdfff ? index + 2 : index + 1;
}

function toMatch(m: RegExpExecArray): MatchResult {
  const groups: (Capture | null)[] = [];
  for (let g = 1; g < m.length; g++) {
    const value = m[g];
    const range = m.indices?.[g];
    if (value === undefined) groups.push(null);
    else if (range) groups.push({ start: range[0], end: range[1], text: value });
    else groups.push({ start: -1, end: -1, text: value });
  }
  return { index: m.index, end: m.index + m[0].length, text: m[0], groups };
}

/** Names of the capture groups by number. The count comes from the engine itself; the names from our own parser. */
function groupNamesOf(pattern: string, flags: string): (string | undefined)[] {
  // `pattern|` always matches the empty string, and the result has one slot per capture group.
  const probe = new RegExp(`${pattern}|`, flags.replace(/[gy]/g, "")).exec("");
  const count = probe ? probe.length - 1 : 0;
  try {
    const parsed = tryParse(pattern, flags);
    if (parsed.ok && parsed.ast.groups.length === count) return parsed.ast.groups.map((g) => g.name);
  } catch {
    // Fall through to unnamed groups.
  }
  return new Array<string | undefined>(count).fill(undefined);
}

function runTests(pattern: string, flags: string, tests: TestCase[]): TestResult[] {
  if (tests.length === 0) return [];
  const re = new RegExp(pattern, flags);
  return tests.map((test) => {
    re.lastIndex = 0;
    const m = re.exec(test.text);
    const matched = m !== null;
    return {
      id: test.id,
      matched,
      pass: matched === (test.expect === "match"),
      whole: matched && m.index === 0 && m[0].length === test.text.length,
    };
  });
}

/** Compiles the pattern and does everything the current mode asks for. Never throws for an invalid pattern. */
export function runRegex(request: RunRequest): RunResult {
  const { pattern, flags, text } = request;
  const maxMatches = request.maxMatches ?? DEFAULT_MAX_MATCHES;
  let re: RegExp;
  try {
    // The d flag adds the position of every capture group; it does not change what matches.
    re = new RegExp(pattern, flags.includes("d") ? flags : flags + "d");
  } catch (error) {
    return { ok: false, error: cleanNativeMessage(error instanceof Error ? error.message : String(error)) };
  }
  const started = now();
  const unicode = re.unicode || flags.includes("v");
  const matches: MatchResult[] = [];
  let truncated = false;

  if (re.global) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (matches.length >= maxMatches) {
        truncated = true;
        break;
      }
      matches.push(toMatch(m));
      if (m[0] === "") re.lastIndex = advance(text, re.lastIndex, unicode);
    }
  } else {
    const m = re.exec(text);
    if (m) matches.push(toMatch(m));
  }

  const groupNames = groupNamesOf(pattern, flags);
  const result: RunSuccess = { ok: true, matches, truncated, groupNames, tests: [], elapsed: 0 };

  if (request.mode === "replace") {
    result.output = text.replace(new RegExp(pattern, flags), unescapeTemplate(request.replacement));
  } else if (request.mode === "split") {
    result.parts = text.split(new RegExp(pattern, flags), MAX_PARTS);
  } else if (request.mode === "list") {
    const hasNamed = groupNames.some((n) => n !== undefined);
    const tokens = parseTemplate(unescapeTemplate(request.template), groupNames.length, hasNamed);
    let output = "";
    for (const match of matches) {
      // No prototype: $<toString> must not print a built-in function.
      const named: Record<string, string | undefined> = Object.create(null);
      groupNames.forEach((name, i) => {
        // With duplicate names in different alternatives, the one that took part wins.
        if (name !== undefined && (match.groups[i] !== null || !(name in named))) named[name] = match.groups[i]?.text;
      });
      output += expandTemplate(tokens, {
        text: match.text,
        index: match.index,
        input: text,
        groups: match.groups.map((g) => g?.text),
        named,
      });
    }
    result.output = output;
  }

  result.tests = runTests(pattern, flags, request.tests);
  result.elapsed = now() - started;
  return result;
}
