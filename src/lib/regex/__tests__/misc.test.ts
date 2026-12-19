import { describe, expect, it } from "vitest";
import { CHEATSHEET, searchCheatsheet } from "../cheatsheet";
import { FLAGS, normalizeFlags, toggleFlag } from "../flags";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from "../history";
import { LIBRARY, libraryState, searchLibrary } from "../library";
import { parse } from "../parser";
import { buildDiagram } from "../railroad";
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

describe("history", () => {
  it("undoes and redoes", () => {
    let h = createHistory("a");
    expect(canUndo(h)).toBe(false);
    h = pushHistory(h, "b", { now: 0 });
    h = pushHistory(h, "c", { now: 10 });
    expect(h.present).toBe("c");
    h = undoHistory(h);
    expect(h.present).toBe("b");
    expect(canRedo(h)).toBe(true);
    h = undoHistory(h);
    expect(h.present).toBe("a");
    expect(undoHistory(h)).toBe(h);
    h = redoHistory(redoHistory(h));
    expect(h.present).toBe("c");
    expect(redoHistory(h)).toBe(h);
  });

  it("drops the redo list on a new edit", () => {
    let h = pushHistory(pushHistory(createHistory(1), 2), 3);
    h = pushHistory(undoHistory(h), 9);
    expect(h.present).toBe(9);
    expect(canRedo(h)).toBe(false);
    expect(undoHistory(h).present).toBe(2);
  });

  it("merges quick edits of the same kind into one step", () => {
    let h = createHistory("");
    h = pushHistory(h, "a", { key: "pattern", now: 1000 });
    h = pushHistory(h, "ab", { key: "pattern", now: 1200 });
    h = pushHistory(h, "abc", { key: "pattern", now: 1500 });
    expect(h.past).toEqual([""]);
    h = pushHistory(h, "abcd", { key: "pattern", now: 5000 });
    expect(h.past).toEqual(["", "abc"]);
    h = pushHistory(h, "x", { key: "text", now: 5100 });
    expect(h.past).toEqual(["", "abc", "abcd"]);
    expect(undoHistory(h).present).toBe("abcd");
  });

  it("does not merge after an undo, and caps its length", () => {
    let h = pushHistory(createHistory("a"), "b", { key: "k", now: 0 });
    h = pushHistory(undoHistory(h), "c", { key: "k", now: 1 });
    expect(h.past).toEqual(["a"]);
    let long = createHistory(0);
    for (let i = 1; i <= 500; i++) long = pushHistory(long, i);
    expect(long.past.length).toBe(200);
    expect(long.present).toBe(500);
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

describe("buildDiagram", () => {
  it("lays out every library pattern with finite coordinates inside the canvas", () => {
    const patterns = [...LIBRARY.map((e) => [e.pattern, e.flags]), ["", ""], ["a|", ""], ["(a|b)*c{2,3}?d??", ""], ["(?i:a)(?<=b)\\1?", ""]];
    for (const [pattern, flags] of patterns) {
      const d = buildDiagram(parse(pattern, flags), flags);
      expect(d.width).toBeGreaterThan(40);
      expect(d.height).toBeGreaterThan(20);
      for (const shape of d.shapes) {
        if (shape.type === "path") {
          expect(shape.d).not.toMatch(/NaN|Infinity|undefined/);
        } else {
          expect(Number.isFinite(shape.x) && Number.isFinite(shape.y)).toBe(true);
          expect(shape.x).toBeGreaterThanOrEqual(0);
          expect(shape.y).toBeGreaterThanOrEqual(0);
          expect(shape.x).toBeLessThanOrEqual(d.width);
          expect(shape.y).toBeLessThanOrEqual(d.height);
          if (shape.type === "rect") {
            expect(shape.x + shape.width).toBeLessThanOrEqual(d.width);
            expect(shape.y + shape.height).toBeLessThanOrEqual(d.height);
          }
        }
      }
    }
  });

  it("draws boxes, loops, choices and groups", () => {
    const d = buildDiagram(parse("(?<n>a|b)+\\d?"), "");
    const texts = d.shapes.filter((s) => s.type === "text").map((s) => (s.type === "text" ? s.text : ""));
    expect(texts).toEqual(expect.arrayContaining(["group 1 “n”", "“a”", "“b”", "digit"]));
    expect(d.shapes.filter((s) => s.type === "rect" && s.style === "group")).toHaveLength(1);
    expect(d.shapes.some((s) => s.type === "path" && s.style === "arrow")).toBe(true);
    const labels = buildDiagram(parse("a{2,5}?b{3}c*?"), "")
      .shapes.filter((s) => s.type === "text" && s.style === "label")
      .map((s) => (s.type === "text" ? s.text : ""));
    expect(labels).toEqual(["2 to 5 times, lazy", "3 times", "lazy"]);
  });

  it("links shapes back to the pattern", () => {
    const d = buildDiagram(parse("ab\\d"), "");
    const boxes = d.shapes.filter((s) => s.type === "rect");
    expect(boxes.map((s) => (s.type === "rect" ? [s.span.start, s.span.end] : []))).toEqual([
      [0, 2],
      [2, 4],
    ]);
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
