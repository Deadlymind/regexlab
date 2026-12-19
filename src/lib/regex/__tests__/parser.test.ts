import { describe, expect, it } from "vitest";
import type { AlternativeNode, ClassNode, GroupNode, QuantifiedNode } from "../ast";
import { LIBRARY } from "../library";
import { cleanNativeMessage, parse, RegexSyntaxError, tryParse } from "../parser";

function nativeAccepts(pattern: string, flags: string): boolean {
  try {
    new RegExp(pattern, flags);
    return true;
  } catch {
    return false;
  }
}

function elements(pattern: string, flags = "") {
  const body = parse(pattern, flags).body;
  if (body.type !== "alternative") throw new Error("expected a single alternative");
  return body.elements;
}

describe("parse: structure", () => {
  it("parses literals with positions", () => {
    const els = elements("ab");
    expect(els).toEqual([
      { type: "char", value: 97, kind: "literal", start: 0, end: 1 },
      { type: "char", value: 98, kind: "literal", start: 1, end: 2 },
    ]);
  });

  it("parses an empty pattern", () => {
    const ast = parse("");
    expect(ast.body).toEqual({ type: "alternative", start: 0, end: 0, elements: [] });
    expect(ast.groups).toEqual([]);
  });

  it("parses alternation", () => {
    const body = parse("a|bc|").body;
    expect(body.type).toBe("disjunction");
    if (body.type !== "disjunction") return;
    expect(body.alternatives.map((a) => a.elements.length)).toEqual([1, 2, 0]);
    expect(body.alternatives[1]).toMatchObject({ start: 2, end: 4 });
  });

  it("numbers capturing groups by their opening bracket", () => {
    const ast = parse("(a(b))(?:c)(?<n>d)");
    expect(ast.groups.map((g) => [g.number, g.name, g.start])).toEqual([
      [1, undefined, 0],
      [2, undefined, 2],
      [3, "n", 11],
    ]);
  });

  it("recognises every group kind", () => {
    const kinds = elements("(a)(?:a)(?=a)(?!a)(?<=a)(?<!a)(?<x>a)").map((e) => (e as GroupNode).kind);
    expect(kinds).toEqual(["capturing", "non-capturing", "lookahead", "negative-lookahead", "lookbehind", "negative-lookbehind", "capturing"]);
  });

  it("parses inline flag modifiers", () => {
    const [group] = elements("(?i-s:a)") as GroupNode[];
    expect(group.kind).toBe("non-capturing");
    expect(group.modifiers).toEqual({ add: "i", remove: "s" });
    expect(() => parse("(?ii:a)")).toThrow(RegexSyntaxError);
    expect(() => parse("(?-:a)")).toThrow(RegexSyntaxError);
  });

  it("parses quantifiers", () => {
    const q = (p: string) => {
      const el = elements(p)[0] as QuantifiedNode;
      return [el.min, el.max, el.greedy];
    };
    expect(q("a*")).toEqual([0, Infinity, true]);
    expect(q("a+?")).toEqual([1, Infinity, false]);
    expect(q("a?")).toEqual([0, 1, true]);
    expect(q("a{3}")).toEqual([3, 3, true]);
    expect(q("a{2,}")).toEqual([2, Infinity, true]);
    expect(q("a{2,5}?")).toEqual([2, 5, false]);
    const el = elements("ab{2,5}?")[1] as QuantifiedNode;
    expect(el).toMatchObject({ start: 1, end: 8, quantifier: { start: 2, end: 8 } });
  });

  it("treats braces that are not a quantifier as literals in legacy mode", () => {
    expect(elements("a{").map((e) => e.type)).toEqual(["char", "char"]);
    expect(elements("a{1,b}").length).toBe(6);
    expect(elements("x{,5}").length).toBe(5);
  });

  it("parses escapes", () => {
    const values = elements("\\n\\t\\x41\\u00e9\\cJ\\0\\.\\/").map((e) => (e.type === "char" ? [e.value, e.kind] : null));
    expect(values).toEqual([
      [10, "control"],
      [9, "control"],
      [0x41, "hex"],
      [0xe9, "unicode"],
      [10, "control-letter"],
      [0, "null"],
      [46, "identity"],
      [47, "identity"],
    ]);
  });

  it("parses code point escapes and surrogate pairs in unicode mode", () => {
    expect(elements("\\u{1F600}", "u")[0]).toMatchObject({ value: 0x1f600, start: 0, end: 9 });
    expect(elements("\\uD83D\\uDE00", "u")[0]).toMatchObject({ value: 0x1f600, end: 12 });
    expect(elements("\\uD83D\\uDE00").length).toBe(2);
    expect(elements("😀")[0]).toMatchObject({ value: 0x1f600, end: 2 });
  });

  it("parses sets, anchors and backreferences", () => {
    expect(elements("\\d\\W\\s").map((e) => (e.type === "set" ? [e.kind, e.negate] : null))).toEqual([
      ["digit", false],
      ["word", true],
      ["space", false],
    ]);
    expect(elements("^\\b\\B$").map((e) => (e.type === "anchor" ? e.kind : null))).toEqual(["start", "word-boundary", "non-word-boundary", "end"]);
    expect(elements("(a)\\1")[1]).toMatchObject({ type: "backref", ref: 1 });
    expect(elements("(?<q>a)\\k<q>")[1]).toMatchObject({ type: "backref", ref: "q", start: 7, end: 12 });
    expect(elements("\\p{Script=Greek}\\P{L}", "u")).toMatchObject([
      { type: "set", kind: "property", negate: false, property: "Script=Greek" },
      { type: "set", kind: "property", negate: true, property: "L" },
    ]);
  });

  it("reads \\1 as an octal escape when there is no group 1 (legacy mode)", () => {
    expect(elements("\\1")[0]).toMatchObject({ type: "char", value: 1, kind: "octal" });
    expect(elements("\\101")[0]).toMatchObject({ type: "char", value: 0o101 });
    expect(elements("\\8")[0]).toMatchObject({ type: "char", value: 56, kind: "identity" });
    expect(elements("\\k")[0]).toMatchObject({ type: "char", value: 107, kind: "identity" });
  });

  it("parses classes", () => {
    const cls = elements("[^a-z\\d_\\]-]")[0] as ClassNode;
    expect(cls.negate).toBe(true);
    expect(cls.items.map((i) => i.type)).toEqual(["range", "set", "char", "char", "char"]);
    expect(cls.items[0]).toMatchObject({ from: { value: 97 }, to: { value: 122 }, start: 2, end: 5 });
    expect((elements("[]")[0] as ClassNode).items).toEqual([]);
    expect((elements("[^]")[0] as ClassNode).negate).toBe(true);
    expect((elements("[\\b]")[0] as ClassNode).items[0]).toMatchObject({ value: 8 });
    expect((elements("[a-]")[0] as ClassNode).items.map((i) => i.type)).toEqual(["char", "char"]);
    expect((elements("[\\d-z]")[0] as ClassNode).items.map((i) => i.type)).toEqual(["set", "char", "char"]);
  });

  it("parses v-mode classes", () => {
    const cls = elements("[\\p{L}--[a-z]--\\q{ab|c}]", "v")[0] as ClassNode;
    expect(cls.items.map((i) => i.type)).toEqual(["set", "class-op", "class", "class-op", "class-string"]);
    expect(cls.items[4]).toMatchObject({ strings: ["ab", "c"] });
  });

  it("allows a quantified lookahead only in legacy mode", () => {
    expect(elements("(?=a)*")[0].type).toBe("quantified");
    expect(() => parse("(?=a)*", "u")).toThrow(/Nothing to repeat/);
    expect(() => parse("(?<=a)*")).toThrow(/Nothing to repeat/);
  });

  it("keeps the whole tree inside the pattern bounds", () => {
    for (const entry of LIBRARY) {
      const ast = parse(entry.pattern, entry.flags);
      const check = (node: { start: number; end: number }) => {
        expect(node.start).toBeGreaterThanOrEqual(0);
        expect(node.end).toBeLessThanOrEqual(entry.pattern.length);
        expect(node.end).toBeGreaterThanOrEqual(node.start);
      };
      check(ast);
      const alt = ast.body.type === "alternative" ? ast.body : (ast.body.alternatives[0] as AlternativeNode);
      alt.elements.forEach(check);
    }
  });
});

describe("parse: errors with positions", () => {
  const cases: [string, string, RegExp, number][] = [
    ["(abc", "", /Unterminated group/, 0],
    ["ab)c", "", /Unmatched \)/, 2],
    ["[abc", "", /Unterminated character class/, 0],
    ["a**", "", /Nothing to repeat/, 2],
    ["+a", "", /Nothing to repeat/, 0],
    ["a|*", "", /Nothing to repeat/, 2],
    ["a{3,1}", "", /out of order/, 1],
    ["[z-a]", "", /Range out of order/, 1],
    ["abc\\", "", /at end of pattern/, 3],
    ["(?<1a>x)", "", /Invalid capture group name/, 3],
    ["(?<name", "", /Unterminated group name/, 0],
    ["(?x)", "", /Invalid group/, 0],
    ["\\k<nope>(?<a>x)", "", /no group is called "nope"/, 0],
    ["a{", "u", /Lone \{|Incomplete quantifier/, 1],
    ["a]", "u", /Lone \]/, 1],
    ["\\q", "u", /Invalid escape/, 0],
    ["(a)\\2", "u", /Invalid reference/, 3],
    ["\\p{}", "u", /Invalid property name/, 0],
    ["\\u{110000}", "u", /Invalid Unicode escape/, 0],
    ["[\\d-z]", "u", /Invalid character class/, 1],
    ["[a&&]", "v", /Invalid set operation/, 2],
    ["[a-z&&[aeiou]]", "v", /Invalid set operation/, 1],
    ["[a&&b--c]", "v", /cannot be mixed/, 5],
    ["[😀-😎]", "", /Range out of order/, 2],
    ["[(]", "v", /must be escaped/, 1],
    ["\\x4", "u", /two hex digits/, 0],
    ["^*", "", /Nothing to repeat/, 1],
  ];
  it.each(cases)("%s with flags '%s'", (pattern, flags, message, index) => {
    const outcome = tryParse(pattern, flags);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.message).toMatch(message);
    expect(outcome.index).toBe(index);
    expect(nativeAccepts(pattern, flags)).toBe(false);
  });
});

describe("parse: agrees with the JavaScript engine on validity", () => {
  const patterns = [
    "", "a", "a|b", "(a)(b)\\2", "(?:a)+?", "a{1,2}", "a{,2}", "a{2", "{", "}", "]", "a{1}{2}", "x*?+",
    "[a-z]", "[]", "[^]", "[a-]", "[-a]", "[\\w-a]", "[a-\\w]", "[\\d-\\d]", "[z-a]", "[\\b]", "[[]", "[\\]]", "[a",
    "\\d\\D\\w\\W\\s\\S", "\\b\\B", "\\1", "\\8", "\\0", "\\00", "\\012", "\\c", "\\cA", "\\c1", "[\\c1]", "\\x", "\\x4g", "\\x41",
    "\\u", "\\u00e9", "\\u{61}", "\\uD83D\\uDE00", "\\k", "\\k<a>", "(?<a>x)\\k<a>", "(?<a>x)\\k<b>", "(?<a>x)\\k", "(?<a>x)|\\1",
    "\\p{L}", "\\P{Lu}", "\\p{Script=Greek}", "\\p", "\\pL", "\\-", "\\/", "\\a", "\\e", "\\_", "\\ ", "\\é",
    "(?=a)", "(?!a)", "(?<=a)", "(?<!a)", "(?=a)*", "(?!a){2}", "(?<=a)+", "(?<!a)?", "(?<n>a)", "(?<n>a)(?<m>b)", "(?<1>a)", "(?<>a)",
    "(", ")", "(?", "(?:", "(?<", "(?<a", "(?<a>", "a)", "(a", "a**", "a+*", "*", "+", "?", "a??", "a|*", "^*", "$+", "\\b+", "\\B*",
    "^$", "^a$|^b$", "a\\", "[a\\", ".", ".*?", "(a|b)*c", "(?:(?:(?:a)))", "((((a))))\\4", "\\12", "(a)\\12", "(a)\\1\\2",
    "[\\q]", "[a-z&&[aeiou]]", "[\\p{L}--[a-z]]", "[\\q{abc}]", "[a--b]", "[a&&b]", "[[a-z]&&[aeiou]]", "[a&&b--c]", "[ab&&c]", "[a&&b&&c]", "[a-z--b]", "[\\d--5]", "[a&&&b]", "[(]", "[a|b]", "[-]", "[a-b-c]", "[\\-]", "[&]", "[a&b]",
    "😀+", "[😀-😎]", "\\u{1F600}", "a{2,1}", "a{99999999999999999999}", "(?<$_a1>x)", "(?<a-b>x)", "[\\s-\\d]", "\\0a", "\\08",
  ];
  const flagSets = ["", "u", "v", "i", "gimsy"];
  const cases = flagSets.flatMap((flags) => patterns.map((p): [string, string] => [p, flags]));
  it.each(cases)("%j with flags %j", (pattern, flags) => {
    const mine = tryParse(pattern, flags);
    const native = nativeAccepts(pattern, flags);
    if (mine.ok !== native) {
      throw new Error(`parser says ${mine.ok ? "valid" : `invalid (${mine.message})`}, engine says ${native ? "valid" : "invalid"}`);
    }
  });

  it("accepts every library pattern", () => {
    for (const entry of LIBRARY) {
      expect(nativeAccepts(entry.pattern, entry.flags), entry.id).toBe(true);
      expect(tryParse(entry.pattern, entry.flags).ok, entry.id).toBe(true);
    }
  });
});

describe("cleanNativeMessage", () => {
  it("keeps only the reason", () => {
    expect(cleanNativeMessage("Invalid regular expression: /(a/: Unterminated group")).toBe("Unterminated group");
    expect(cleanNativeMessage("Invalid regular expression: /a: b(/u: Unterminated group")).toBe("Unterminated group");
    expect(cleanNativeMessage("Something else")).toBe("Something else");
  });
});
