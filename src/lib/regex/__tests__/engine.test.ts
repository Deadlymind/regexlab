import { describe, expect, it } from "vitest";
import { runRegex, type RunRequest, type RunSuccess } from "../engine";
import { LIBRARY, libraryState } from "../library";
import { buildSegments } from "../segments";
import { expandTemplate, parseTemplate, unescapeTemplate } from "../template";

function run(partial: Partial<RunRequest> & { pattern: string; text: string }): RunSuccess {
  const result = runRegex({ flags: "g", mode: "match", replacement: "", template: "$&\\n", tests: [], ...partial });
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("runRegex: matching", () => {
  it("finds every match with the g flag and one without", () => {
    expect(run({ pattern: "\\d+", text: "a1 b22 c333" }).matches.map((m) => [m.index, m.end, m.text])).toEqual([
      [1, 2, "1"],
      [4, 6, "22"],
      [8, 11, "333"],
    ]);
    expect(run({ pattern: "\\d+", flags: "", text: "a1 b22" }).matches).toHaveLength(1);
  });

  it("reports capture groups with their positions and names", () => {
    const r = run({ pattern: "(?<key>\\w+)=(\\d+)?(x)?", text: "a=1 b=" });
    expect(r.groupNames).toEqual(["key", undefined, undefined]);
    expect(r.matches[0].groups).toEqual([{ start: 0, end: 1, text: "a" }, { start: 2, end: 3, text: "1" }, null]);
    expect(r.matches[1].groups).toEqual([{ start: 4, end: 5, text: "b" }, null, null]);
  });

  it("steps past empty matches, by code point in unicode mode", () => {
    expect(run({ pattern: "", text: "ab" }).matches.map((m) => m.index)).toEqual([0, 1, 2]);
    expect(run({ pattern: "x*", text: "axb" }).matches.map((m) => [m.index, m.text])).toEqual([
      [0, ""],
      [1, "x"],
      [2, ""],
      [3, ""],
    ]);
    expect(run({ pattern: "", flags: "gu", text: "😀a" }).matches.map((m) => m.index)).toEqual([0, 2, 3]);
    expect(run({ pattern: "", flags: "g", text: "😀a" }).matches.map((m) => m.index)).toEqual([0, 1, 2, 3]);
  });

  it("honours the sticky flag", () => {
    expect(run({ pattern: "\\d", flags: "gy", text: "12a3" }).matches.map((m) => m.text)).toEqual(["1", "2"]);
    expect(run({ pattern: "\\d", flags: "y", text: "a1" }).matches).toEqual([]);
  });

  it("supports the v flag and case-insensitive matching", () => {
    expect(run({ pattern: "[\\p{L}--[a-z]]+", flags: "gv", text: "abcDEFé" }).matches.map((m) => m.text)).toEqual(["DEFé"]);
    expect(run({ pattern: "abc", flags: "gi", text: "ABC abc" }).matches).toHaveLength(2);
  });

  it("stops at the match limit", () => {
    const r = run({ pattern: "a", text: "a".repeat(50), maxMatches: 10 });
    expect(r.matches).toHaveLength(10);
    expect(r.truncated).toBe(true);
    expect(run({ pattern: "a", text: "aaa", maxMatches: 10 }).truncated).toBe(false);
  });

  it("returns the engine's reason for an invalid pattern instead of throwing", () => {
    const r = runRegex({ pattern: "(a", flags: "", text: "", mode: "match", replacement: "", template: "", tests: [] });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/Unterminated group/) });
    expect(runRegex({ pattern: "a", flags: "uv", text: "", mode: "match", replacement: "", template: "", tests: [] }).ok).toBe(false);
  });

  it("counts groups even when the pattern has an alternation or no named groups", () => {
    expect(run({ pattern: "(a)|(b)|c", text: "c" }).groupNames).toEqual([undefined, undefined]);
    expect(run({ pattern: "", text: "" }).groupNames).toEqual([]);
  });
});

describe("runRegex: replace, split and list", () => {
  it("replaces with group references and escapes", () => {
    const r = run({ pattern: "(?<d>\\d{2})/(\\d{2})", text: "31/12 and 01/02", mode: "replace", replacement: "$2-$<d>\\t[$&]" });
    expect(r.output).toBe("12-31\t[31/12] and 02-01\t[01/02]");
    expect(run({ pattern: "a", flags: "", text: "aaa", mode: "replace", replacement: "b" }).output).toBe("baa");
  });

  it("splits, including captured separators as JavaScript does", () => {
    expect(run({ pattern: "\\s*,\\s*", text: "a , b,c", mode: "split" }).parts).toEqual(["a", "b", "c"]);
    expect(run({ pattern: "(-)", text: "a-b", mode: "split" }).parts).toEqual(["a", "-", "b"]);
  });

  it("lists every match through the template", () => {
    const r = run({ pattern: "(?<k>\\w+)=(\\w+)", text: "a=1, b=2", mode: "list", template: "$<k>: $2\\n" });
    expect(r.output).toBe("a: 1\nb: 2\n");
    expect(run({ pattern: "\\d", text: "1a2", mode: "list", template: "[$&]" }).output).toBe("[1][2]");
  });
});

describe("runRegex: results that no browser can hold", () => {
  it("still counts the matches, and does not call the pattern wrong", () => {
    // Everything before each match: 1 + 2 + 3 … characters.
    const text = "a".repeat(40_000);
    for (const mode of ["replace", "list"] as const) {
      const result = runRegex({ pattern: "a", flags: "g", text, mode, replacement: "$`", template: "$`", tests: [] });
      expect(result).toMatchObject({ ok: true, total: 40_000, overlong: true });
      expect(result.ok && result.output).toBeUndefined();
    }
    const short = runRegex({ pattern: "a", flags: "g", text: "aa", mode: "replace", replacement: "$`", template: "", tests: [] });
    expect(short).toMatchObject({ ok: true, output: "a" });
    expect(short.ok && short.overlong).toBeUndefined();
  });
});

describe("runRegex: unit tests", () => {
  it("marks each case as passing or failing", () => {
    const r = run({
      pattern: "^\\d{3}$",
      flags: "",
      text: "",
      tests: [
        { id: "a", text: "123", expect: "match" },
        { id: "b", text: "12", expect: "match" },
        { id: "c", text: "abc", expect: "none" },
        { id: "d", text: "999", expect: "none" },
      ],
    });
    expect(r.tests.map((t) => [t.id, t.matched, t.pass])).toEqual([
      ["a", true, true],
      ["b", false, false],
      ["c", false, true],
      ["d", true, false],
    ]);
  });

  it("tells whole-line matches from partial ones and is not thrown off by the g flag", () => {
    const tests = [
      { id: "a", text: "abc", expect: "none" as const },
      { id: "b", text: "xabcx", expect: "none" as const },
      { id: "c", text: "abc", expect: "match" as const },
    ];
    const r = run({ pattern: "abc", flags: "g", text: "", tests });
    expect(r.tests.map((t) => [t.matched, t.whole])).toEqual([
      [true, true],
      [true, false],
      [true, true],
    ]);
  });
});

describe("library", () => {
  const found = (id: string, text: string) => {
    const { pattern, flags } = LIBRARY.find((e) => e.id === id)!;
    return [...text.matchAll(new RegExp(pattern, flags))];
  };

  it("keeps to the line where a value or a message is missing", () => {
    expect(found("key-value", "name =\nport = 80\r\n\nhost = x ").map(({ groups }) => [groups?.key, groups?.value])).toEqual([
      ["name", ""],
      ["port", "80"],
      ["host", "x"],
    ]);
    expect(found("log-line", "2026-03-15 10:00:00 INFO\n2026-03-15 10:00:01 ERROR disk full").map(({ groups }) => groups?.message)).toEqual(["disk full"]);
  });

  it("removes blank lines and leaves every other line break whole", () => {
    const { pattern, flags } = LIBRARY.find((e) => e.id === "blank-lines")!;
    for (const end of ["\n", "\r\n"]) {
      const lines = (...all: string[]) => all.map((line) => line + end).join("");
      expect(lines("", "a", "b", "", " \t", "c d").replace(new RegExp(pattern, flags), "")).toBe(lines("a", "b", "c d"));
    }
  });

  it("takes an address with its query, and no picture for a link", () => {
    expect(found("url", "https://example.com?x=1, https://example.com#top. Is it https://example.com? (https://example.com/a)").map(([all]) => all)).toEqual(["https://example.com?x=1", "https://example.com#top", "https://example.com", "https://example.com/a"]);
    expect(found("markdown-link", "[![Build](https://example.com/badge.svg)](https://example.com/runs) and [text](https://example.org)").map(({ groups }) => [groups?.text, groups?.url])).toEqual([["text", "https://example.org"]]);
  });

  it.each(LIBRARY.map((e) => [e.id, e] as const))("%s: passes its own tests and matches its sample text", (_id, entry) => {
    const state = libraryState(entry);
    const result = runRegex({ ...state });
    if (!result.ok) throw new Error(result.error);
    const failing = result.tests.filter((t) => !t.pass).map((t) => state.tests.find((s) => s.id === t.id)?.text);
    expect(failing).toEqual([]);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(entry.tests.match.length).toBeGreaterThan(0);
    expect(entry.tests.none.length).toBeGreaterThan(0);
    expect(entry.explanation.length).toBeGreaterThan(40);
  });

  it("has unique ids", () => {
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
  });

  it("produces the documented results in replace, split and list modes", () => {
    const out = (id: string) => {
      const r = runRegex({ ...libraryState(LIBRARY.find((e) => e.id === id)!) });
      if (!r.ok) throw new Error(r.error);
      return r.parts ?? r.output;
    };
    expect(out("thousands")).toBe("Population: 8,336,817\nBudget: 1,250,000.5075\nSmall: 999\nLarge: 1,234,567,890");
    expect(out("trim")).toBe("leading spaces\ntrailing spaces\nboth sides\nclean line");
    expect(out("blank-lines")).toBe("first line\nsecond line\nthird line\n");
    expect(out("duplicate-words")).toBe("This is a sentence with repeated words.\nThe cat sat on the mat.\nThis is fine.");
    expect(out("camel-case")).toEqual(["parse", "HTML", "Document", "From", "URL"]);
    expect(out("markdown-link")).toBe("guide -> https://example.com/guide\nFAQ -> /faq\n");
  });
});

describe("templates", () => {
  const cases: [string, string, string, string][] = [
    ["(\\d)(\\d)", "12", "$2$1", "swap"],
    ["(\\d)", "1", "$10 $01 $2 $0", "two-digit and missing groups"],
    ["(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)", "abcdefghijk", "$11-$1-$111-$12", "group 11"],
    ["(?<x>a)", "a", "$<x> $<y> $<x", "named groups"],
    ["a", "a", "$<x> $1", "no groups at all"],
    ["b", "abc", "[$`|$&|$'|$$|$]", "context tokens"],
    ["(a)|(b)", "b", "<$1><$2>", "group that did not take part"],
  ];
  it.each(cases)("%s on %s with %s (%s) matches String.prototype.replace", (pattern, text, template) => {
    const re = new RegExp(pattern, "d");
    const m = re.exec(text)!;
    const names = Object.keys(m.groups ?? {});
    const tokens = parseTemplate(template, m.length - 1, names.length > 0);
    const mine = expandTemplate(tokens, { text: m[0], index: m.index, input: text, groups: m.slice(1), named: { ...m.groups } });
    expect(text.slice(0, m.index) + mine + text.slice(m.index + m[0].length)).toBe(text.replace(new RegExp(pattern), template));
  });

  it("turns typed escapes into characters", () => {
    expect(unescapeTemplate("a\\nb\\tc\\\\n\\x")).toBe("a\nb\tc\\n\\x");
  });
});

describe("buildSegments", () => {
  it("cuts text into plain, match and group stretches, innermost group first", () => {
    const r = run({ pattern: "(a(b))c", text: "xabcx" });
    expect(buildSegments(5, r.matches)).toEqual([
      { start: 0, end: 1, match: -1, group: 0 },
      { start: 1, end: 2, match: 0, group: 1 },
      { start: 2, end: 3, match: 0, group: 2 },
      { start: 3, end: 4, match: 0, group: 0 },
      { start: 4, end: 5, match: -1, group: 0 },
    ]);
  });

  it("keeps empty matches as zero-length segments and covers the whole text", () => {
    const r = run({ pattern: "\\b", text: "ab cd" });
    const segments = buildSegments(5, r.matches);
    expect(segments.filter((s) => s.match >= 0).map((s) => [s.start, s.end])).toEqual([
      [0, 0],
      [2, 2],
      [3, 3],
      [5, 5],
    ]);
    expect(
      segments
        .filter((s) => s.end > s.start)
        .map((s) => "ab cd".slice(s.start, s.end))
        .join(""),
    ).toBe("ab cd");
  });

  it("ignores groups captured outside the match (lookahead)", () => {
    const r = run({ pattern: "a(?=(b))", text: "ab" });
    expect(buildSegments(2, r.matches)).toEqual([
      { start: 0, end: 1, match: 0, group: 0 },
      { start: 1, end: 2, match: -1, group: 0 },
    ]);
  });
});
