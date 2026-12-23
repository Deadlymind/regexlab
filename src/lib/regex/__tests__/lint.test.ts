import { describe, expect, it } from "vitest";
import { run } from "../../rail/stepper";
import { planTrip } from "../../rail/trip";
import { LIBRARY } from "../library";
import { lint, type LintContext } from "../lint";
import { parse } from "../parser";

function ids(pattern: string, flags = "", context: LintContext = {}): string[] {
  return lint(parse(pattern, flags), pattern, flags, context).map((w) => w.id);
}

/** The steps until the engine gives up on a line of letters without an x. */
function steps(pattern: string, length: number): number {
  const trip = planTrip(pattern, "");
  if (!trip.ok || !trip.program) throw new Error(pattern);
  return run(trip.program, "a".repeat(length), { limit: 200_000, keep: 0 }).count;
}

describe("lint", () => {
  it("flags an unescaped dot in a domain, a file extension, www and between numbers", () => {
    expect(ids("\\w+@\\w+.com")).toContain("unescaped-dot");
    expect(ids("www.example\\.org")).toContain("unescaped-dot");
    expect(ids("\\w+.png")).toContain("unescaped-dot");
    expect(ids("\\d+.\\d+")).toContain("unescaped-dot");
    expect(ids("[0-9]{1,3}.[0-9]{1,3}")).toContain("unescaped-dot");
    const [w] = lint(parse("example.com"), "example.com");
    expect(w).toMatchObject({ id: "unescaped-dot", start: 7, end: 8, severity: "warning" });
  });

  it("does not flag escaped dots or ordinary wildcards", () => {
    expect(ids("\\w+@\\w+\\.com")).not.toContain("unescaped-dot");
    expect(ids("a.c")).not.toContain("unescaped-dot");
    expect(ids("\\d+\\.\\d+")).not.toContain("unescaped-dot");
    expect(ids(".+com")).not.toContain("unescaped-dot");
    expect(ids("^.com")).not.toContain("unescaped-dot");
  });

  it("flags a greedy wildcard between delimiters", () => {
    expect(ids('".*"')).toContain("greedy-between-delimiters");
    expect(ids("<.+>")).toContain("greedy-between-delimiters");
    expect(ids("\\(.*\\)")).toContain("greedy-between-delimiters");
    const [w] = lint(parse('".*"'), '".*"');
    expect(w.suggestion).toContain('".*?"');
    expect(w.suggestion).toContain('"[^"]*"');
    expect(lint(parse("\\[.+\\]"), "\\[.+\\]")[0].suggestion).toContain("[^\\]]+");
  });

  it("accepts lazy or negated-class forms between delimiters", () => {
    expect(ids('".*?"')).not.toContain("greedy-between-delimiters");
    expect(ids('"[^"]*"')).not.toContain("greedy-between-delimiters");
    expect(ids("a.*b")).not.toContain("greedy-between-delimiters");
  });

  it("flags nested quantifiers that can backtrack catastrophically", () => {
    for (const p of ["(a+)+$", "(a*)*", "(\\w+\\s?)*$", "(?:[a-z]+)*x", "(a|b+)*c", "((a+))+", "(.*)*", "(a+){2,}"]) {
      expect(ids(p), p).toContain("nested-quantifier");
    }
  });

  it("does not flag repeats that are kept apart by something required", () => {
    for (const p of ["(\\d+,)*", "(a+b)+", "(?:\\.[a-z]+)*", "(ab)+", "(a+){3}", "(?:-[a-z0-9]+)*", "a+b+", "(\\w+)\\s+\\1"]) {
      expect(ids(p), p).not.toContain("nested-quantifier");
    }
  });

  it("does not call a loop catastrophic when an anchor leaves one way through it", () => {
    for (const p of ["(?:\\w+\\b)*x", "(?:\\b\\w+)*x", "(?:\\w+(?!\\w))*x", "(?:(?<!\\w)\\w+)*x"]) {
      expect(ids(p), p).not.toContain("nested-quantifier");
      // The steps tell the same: a text twice as long needs four times as many, not the square of them.
      expect(steps(p, 40), p).toBeLessThan(steps(p, 20) * 5);
    }
    expect(steps("(?:\\w+)*x", 14)).toBeGreaterThan(steps("(?:\\w+)*x", 7) * 50);
    for (const p of ["(?:(?!x)\\w+)*x", "(?:\\B\\w+)*x"]) expect(ids(p), p).toContain("nested-quantifier");
  });

  it("says what an unescaped dot takes, not what the pattern finds", () => {
    const detail = (pattern: string) => lint(parse(pattern), pattern).find((w) => w.id === "unescaped-dot")?.detail;
    expect(detail("\\d\\d.\\d\\d")).toBe('This dot sits between two numbers, but an unescaped . takes any character: the x in "1x2" just as well.');
    expect(detail("www.example\\.org")).toContain('the x in "wwwxexample"');
    expect(detail("\\w+.png")).toContain('the x in "examplexpng"');
  });

  it("flags two identical repeats in a row", () => {
    expect(ids("\\d+\\d+")).toContain("adjacent-repeats");
    expect(ids(".*.*x")).toContain("adjacent-repeats");
    expect(ids("\\d+\\w+")).not.toContain("adjacent-repeats");
    expect(lint(parse("\\d+\\d+"), "\\d+\\d+")[0].suggestion).toContain("\\d{2,}");
  });

  it("flags one-sided anchors, but not on line-oriented searches", () => {
    expect(ids("^\\d+")).toContain("missing-end-anchor");
    expect(ids("\\d+$")).toContain("missing-start-anchor");
    expect(ids("^\\d+$")).toEqual([]);
    expect(ids("^\\d+", "m")).not.toContain("missing-end-anchor");
    expect(ids("^")).toEqual([]);
  });

  it("flags anchors that bind to a single alternative", () => {
    expect(ids("^foo|bar$")).toContain("anchor-alternation");
    expect(ids("^a|b|c$")).toContain("anchor-alternation");
    expect(ids("^foo$|^bar$")).not.toContain("anchor-alternation");
    expect(ids("^(?:foo|bar)$")).not.toContain("anchor-alternation");
    expect(ids("^\\s+|\\s+$", "g")).not.toContain("anchor-alternation");
    expect(lint(parse("^foo|bar$"), "^foo|bar$").find((w) => w.id === "anchor-alternation")?.suggestion).toContain("^(?:foo|bar)$");
  });

  it("uses the tests to spot validation without anchors", () => {
    expect(ids("\\d{4}", "", { partialTestMatches: 2 })).toContain("validation-without-anchors");
    expect(ids("^\\d{4}$", "", { partialTestMatches: 2 })).not.toContain("validation-without-anchors");
    expect(ids("\\d{4}", "", { partialTestMatches: 0 })).not.toContain("validation-without-anchors");
  });

  it("notices anchors used on multi-line text without the m flag", () => {
    expect(ids("^a$", "", { text: "a\nb" })).toContain("anchors-without-multiline");
    expect(ids("^a$", "m", { text: "a\nb" })).not.toContain("anchors-without-multiline");
    expect(ids("^a$", "", { text: "a b" })).not.toContain("anchors-without-multiline");
    expect(ids("a", "", { text: "a\nb" })).not.toContain("anchors-without-multiline");
    // The flag may be on for the part with the anchors only.
    expect(ids("(?m:^a$)", "", { text: "a\nb" })).not.toContain("anchors-without-multiline");
    expect(ids("(?m:^a)$", "", { text: "a\nb" })).toContain("anchors-without-multiline");
  });

  it("flags class mistakes", () => {
    expect(ids("[A-z]")).toContain("range-A-z");
    expect(ids("[A-Za-z]")).not.toContain("range-A-z");
    expect(ids("[a|b]")).toContain("pipe-in-class");
    expect(ids("[|]")).not.toContain("pipe-in-class");
  });

  it("flags an empty alternative at the top level", () => {
    expect(ids("a|")).toContain("empty-alternative");
    expect(ids("a||b")).toContain("empty-alternative");
    expect(ids("(a|)")).not.toContain("empty-alternative");
  });

  it("flags a lazy quantifier with nothing after it", () => {
    expect(ids("a.*?")).toContain("lazy-at-end");
    expect(ids("(a.*?)")).toContain("lazy-at-end");
    expect(ids("a.*?b")).not.toContain("lazy-at-end");
    expect(ids("a.*?$")).not.toContain("lazy-at-end");
    expect(ids("(?:a+?)+")).not.toContain("lazy-at-end");
  });

  it("flags flag combinations and astral characters without u", () => {
    expect(ids("a", "gy")).toContain("sticky-and-global");
    expect(ids("😀+")).toContain("astral-without-u");
    expect(ids("😀+", "u")).not.toContain("astral-without-u");
    expect(ids("[😀]")).toEqual(["astral-without-u"]);
    expect(ids("[a😀😎]").filter((id) => id === "astral-without-u")).toHaveLength(2);
    expect(ids("[😀]", "v")).toEqual([]);
  });

  it("sorts warnings before hints and reports each problem once", () => {
    const result = lint(parse("^(a+)+"), "^(a+)+");
    expect(result.map((w) => w.severity)).toEqual(["warning", "info"]);
    expect(ids("example.com|example.com").filter((id) => id === "unescaped-dot")).toHaveLength(2);
  });

  it("has no warnings for the library patterns", () => {
    for (const entry of LIBRARY) {
      const warnings = lint(parse(entry.pattern, entry.flags), entry.pattern, entry.flags, { text: entry.text });
      expect(warnings.map((w) => `${entry.id}: ${w.id}`)).toEqual([]);
    }
  });
});
