import { describe, expect, it } from "vitest";
import { CHEATSHEET, searchCheatsheet } from "../cheatsheet";
import { FLAGS, normalizeFlags, toggleFlag } from "../flags";
import { LIBRARY, libraryState, searchLibrary } from "../library";
import { decodeShare, encodeShare } from "../share";
import { DEFAULT_STATE, EMPTY_STATE, sameState, sanitizeState, type LabState } from "../state";
import { bracketPairAt, tokenize } from "../tokenize";

describe("flags", () => {
  it("lists the eight JavaScript flags with an explanation each", () => {
    expect(FLAGS.map((f) => f.flag).join("")).toBe("gimsuvyd");
    for (const f of FLAGS) expect(f.summary.length).toBeGreaterThan(20);
  });

  it("normalises flag strings", () => {
    expect(normalizeFlags("ygig")).toBe("giy");
    expect(normalizeFlags("xyz!")).toBe("y");
    expect(normalizeFlags("uv")).toBe("v");
    expect(() => new RegExp("a", normalizeFlags("dgimsuvy"))).not.toThrow();
  });

  it("toggles flags and keeps u and v apart", () => {
    expect(toggleFlag("g", "i")).toBe("gi");
    expect(toggleFlag("gi", "g")).toBe("i");
    expect(toggleFlag("gu", "v")).toBe("gv");
    expect(toggleFlag("gv", "u")).toBe("gu");
  });
});

describe("share links", () => {
  const state: LabState = {
    pattern: "(?<名前>\\p{L}+)😀|a\\/b",
    flags: "giu",
    text: "line one\nline two — ünïcödé 😀\ttab",
    mode: "replace",
    replacement: "$<名前>\\n",
    template: "$1,",
    tests: [
      { id: "x", text: "must match", expect: "match" },
      { id: "y", text: "must not", expect: "none" },
    ],
  };

  it("round-trips a state through the URL fragment", () => {
    const fragment = encodeShare(state);
    expect(fragment).toMatch(/^s=1\.[A-Za-z0-9_-]+$/);
    const back = decodeShare(`#${fragment}`);
    expect(back).not.toBeNull();
    expect(sameState(back!, state)).toBe(true);
    expect(sameState(decodeShare(fragment)!, state)).toBe(true);
  });

  it("round-trips the defaults, an empty state and every library entry", () => {
    for (const s of [DEFAULT_STATE, EMPTY_STATE, ...LIBRARY.map(libraryState)]) {
      expect(sameState(decodeShare(encodeShare(s))!, s)).toBe(true);
    }
  });

  it("survives large text", () => {
    const big = { ...EMPTY_STATE, pattern: "a", text: "é😀\n".repeat(50_000) };
    expect(decodeShare(encodeShare(big))?.text).toBe(big.text);
  });

  it("carries every test, however many there are", () => {
    const tests = Array.from({ length: 800 }, (_, nth) => ({ id: `t${nth}`, text: `line ${nth}`, expect: nth % 2 ? ("none" as const) : ("match" as const) }));
    const many: LabState = { ...EMPTY_STATE, pattern: "a", tests };
    expect(sameState(decodeShare(encodeShare(many))!, many)).toBe(true);
  });

  it("rejects fragments that are not share links", () => {
    for (const bad of ["", "#", "#features", "s=1.", "s=1.!!!", "s=2.abcd", "s=1.bm90IGpzb24", "s=1.eyJ4IjoxfQ"]) {
      expect(decodeShare(bad), bad).toBeNull();
    }
  });
});

describe("sanitizeState", () => {
  it("fills in defaults and drops what it does not understand", () => {
    expect(sanitizeState(null)).toBeNull();
    expect(sanitizeState({ flags: "g" })).toBeNull();
    const s = sanitizeState({ pattern: "a", flags: "ggzu v", mode: "explode", tests: [{ text: "x", expect: "none" }, { nope: 1 }, "bad", { text: "y" }] })!;
    expect(s.flags).toBe("gv");
    expect(s.mode).toBe("match");
    expect(s.text).toBe("");
    expect(s.template).toBe(EMPTY_STATE.template);
    expect(s.tests.map((t) => [t.text, t.expect])).toEqual([
      ["x", "none"],
      ["y", "match"],
    ]);
    expect(new Set(s.tests.map((t) => t.id)).size).toBe(2);
  });
});

describe("tokenize", () => {
  const types = (p: string, f = "") => tokenize(p, f).map((t) => `${p.slice(t.start, t.end)}:${t.type}`);

  it("classifies the pieces of a pattern", () => {
    expect(types("^(?<n>ab|\\d+?)[^a-z\\]]{2,3}\\1$")).toEqual([
      "^:anchor",
      "(?<n>:group",
      "ab:literal",
      "|:alternation",
      "\\d:set",
      "+?:quantifier",
      "):group",
      "[^:class",
      "a:class-char",
      "-:class-range",
      "z:class-char",
      "\\]:escape",
      "]:class",
      "{2,3}:quantifier",
      "\\1:backref",
      "$:anchor",
    ]);
    expect(types("a{b}")).toEqual(["a{b}:literal"]);
    expect(types("\\p{L}\\u{1F600}\\x41\\k<n>\\b.")).toEqual(["\\p{L}:set", "\\u{1F600}:escape", "\\x41:escape", "\\k<n>:backref", "\\b:anchor", ".:set"]);
    expect(types("[\\b-]")).toEqual(["[:class", "\\b:escape", "-:class-char", "]:class"]);
  });

  it("covers the whole pattern without gaps or overlaps", () => {
    for (const p of [...LIBRARY.map((e) => e.pattern), "((", "[a", "a)\\", "(?<x", "[[a]&&[b]]", "😀+"]) {
      const tokens = tokenize(p, p.includes("&&") ? "v" : "");
      let at = 0;
      for (const t of tokens) {
        expect(t.start).toBe(at);
        expect(t.end).toBeGreaterThan(t.start);
        at = t.end;
      }
      expect(at).toBe(p.length);
    }
  });

  it("pairs brackets and numbers capturing groups", () => {
    const tokens = tokenize("(a(?:b)(?<n>c))[d]");
    const open = tokens.filter((t) => t.open && t.type === "group");
    expect(open.map((t) => t.group)).toEqual([1, undefined, 2]);
    expect(tokens[tokens[0].pair!]).toMatchObject({ start: 14, group: 1 });
    expect(tokens.every((t) => !t.unmatched)).toBe(true);
  });

  it("marks unmatched brackets", () => {
    expect(tokenize("(a").find((t) => t.type === "group")?.unmatched).toBe(true);
    expect(tokenize("a)").find((t) => t.type === "group")?.unmatched).toBe(true);
    expect(tokenize("[a").find((t) => t.type === "class")?.unmatched).toBe(true);
  });

  it("nests classes only with the v flag", () => {
    expect(types("[[a]]")).toEqual(["[:class", "[:class-char", "a:class-char", "]:class", "]:literal"]);
    expect(types("[[a]--b]", "v")).toEqual(["[:class", "[:class", "a:class-char", "]:class", "--:class-range", "b:class-char", "]:class"]);
  });

  it("finds the bracket pair next to the caret", () => {
    const p = "x(a[b])";
    const tokens = tokenize(p);
    const at = (caret: number) => bracketPairAt(tokens, caret)?.map((i) => tokens[i].start);
    expect(at(2)).toEqual([1, 6]);
    expect(at(1)).toEqual([1, 6]);
    expect(at(7)).toEqual([1, 6]);
    expect(at(4)).toEqual([3, 5]);
    expect(at(6)).toEqual([3, 5]);
    expect(at(0)).toBeUndefined();
  });
});

describe("search", () => {
  it("filters the library by every word of the query", () => {
    expect(searchLibrary("")).toHaveLength(LIBRARY.length);
    expect(searchLibrary("email").map((e) => e.id)).toContain("email");
    expect(searchLibrary("date iso").map((e) => e.id)).toEqual(expect.arrayContaining(["iso-date", "iso-datetime"]));
    expect(searchLibrary("zzzz")).toEqual([]);
  });

  it("filters the cheat sheet and drops empty sections", () => {
    expect(searchCheatsheet("")).toBe(CHEATSHEET);
    const hits = searchCheatsheet("lookbehind");
    expect(hits.map((s) => s.id)).toEqual(["lookaround"]);
    expect(hits[0].entries).toHaveLength(2);
    expect(searchCheatsheet("lazy")[0].entries[0].syntax).toContain("*?");
    expect(searchCheatsheet("qqqq")).toEqual([]);
  });

  it("has cheat sheet examples that really match", () => {
    for (const section of CHEATSHEET) {
      for (const entry of section.entries) {
        if (!entry.example) continue;
        const flags = /\\p\{/.test(entry.example.pattern) ? "u" : "";
        expect(new RegExp(entry.example.pattern, flags).test(entry.example.text), `${entry.syntax}: ${entry.example.pattern}`).toBe(true);
      }
    }
  });
});
