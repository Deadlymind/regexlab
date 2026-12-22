import { describe, expect, it } from "vitest";
import { describeQuantifier, explain, explainItemAt, flattenExplain } from "../explain";
import { LIBRARY } from "../library";
import { parse } from "../parser";

function lines(pattern: string, flags = ""): string[] {
  return flattenExplain(explain(parse(pattern, flags), pattern, flags)).map(({ item, depth }) => `${"  ".repeat(depth)}${item.source} = ${item.text}`);
}

describe("explain", () => {
  it("merges neighbouring literals into one line", () => {
    expect(lines("hello world")).toEqual(['hello world = the text "hello world"']);
    expect(lines("a")).toEqual(['a = the character "a"']);
    expect(lines("3\\.14")).toEqual(['3\\.14 = the text "3.14"']);
  });

  it("names special characters", () => {
    expect(lines(" ")).toEqual(["  = a space"]);
    expect(lines("\\n\\t")).toEqual(["\\n = a line feed (new line)", "\\t = a tab"]);
    expect(lines("\\x41")).toEqual(['\\x41 = the character "A" (U+0041)']);
    expect(lines("\\u{1F600}", "u")).toEqual(['\\u{1F600} = the character "😀" (U+1F600)']);
    expect(lines("\\0")).toEqual(["\\0 = a NUL character"]);
    expect(lines('"')[0]).toContain("double quote");
  });

  it("minds flags that are switched for a part of the pattern", () => {
    const [group, start, letter, dot, end, outside] = lines("(?ims:^a.$)$");
    expect(group).toContain("i, m, s switched on");
    expect(start).toContain("the start of a line");
    expect(letter).toContain("(upper or lower case)");
    expect(dot).toContain("including line breaks");
    expect(end).toContain("the end of a line");
    expect(outside).toContain("the end of the text");
    expect(lines("(?-m:^)(?-m:(?m:$))", "m").map((line) => line.replace(/.*= /, ""))).toEqual([expect.stringContaining("switched off"), expect.stringContaining("the start of the text"), expect.stringContaining("switched off"), expect.stringContaining("switched on"), expect.stringContaining("the end of a line")]);
  });

  it("describes shorthand sets and the dot, taking flags into account", () => {
    expect(lines("\\d")[0]).toBe("\\d = a digit (0–9)");
    expect(lines("\\W")[0]).toContain("not a word character");
    expect(lines(".")[0]).toContain("except a line break");
    expect(lines(".", "s")[0]).toContain("including line breaks");
    expect(lines("^")[0]).toContain("start of the text");
    expect(lines("^", "m")[0]).toContain("start of a line");
    expect(lines("$", "m")[0]).toContain("end of a line");
    expect(lines("abc", "i")[0]).toContain("upper or lower case");
    expect(lines("123", "i")[0]).not.toContain("case");
    expect(lines("\\p{Lu}", "u")[0]).toContain("an uppercase letter");
    expect(lines("\\p{Script=Greek}", "u")[0]).toContain("Greek script");
    expect(lines("\\P{L}", "u")[0]).toContain("not any letter");
  });

  it("describes quantifiers", () => {
    expect(describeQuantifier({ min: 0, max: Infinity, greedy: true })).toBe("zero or more times, as many as possible (greedy)");
    expect(describeQuantifier({ min: 1, max: Infinity, greedy: false })).toBe("one or more times, as few as possible (lazy)");
    expect(describeQuantifier({ min: 0, max: 1, greedy: true })).toContain("optional");
    expect(describeQuantifier({ min: 3, max: 3, greedy: true })).toBe("exactly 3 times");
    expect(describeQuantifier({ min: 1, max: 1, greedy: true })).toBe("exactly once");
    expect(describeQuantifier({ min: 2, max: Infinity, greedy: true })).toContain("2 or more times");
    expect(describeQuantifier({ min: 2, max: 5, greedy: false })).toBe("between 2 and 5 times, as few as possible (lazy)");
    expect(lines("\\d{4}")).toEqual(["\\d{4} = a digit (0–9), exactly 4 times"]);
  });

  it("describes classes", () => {
    expect(lines("[a-z0-9_]")[0]).toBe('[a-z0-9_] = any single character from: "a" to "z", "0" to "9", "_"');
    expect(lines("[^\\s,]")[0]).toMatch(/^\[\^\\s,\] = any single character except: a whitespace character.*, ","$/);
    expect(lines("[]")[0]).toContain("can never match");
    expect(lines("[^]")[0]).toContain("any character at all");
    expect(lines("[\\p{L}--[a-z]]", "v")[0]).toContain("but not in");
    expect(lines("[\\p{L}&&\\p{ASCII}]", "v")[0]).toContain("that is also in");
  });

  it("nests groups and alternatives", () => {
    expect(lines("(?<year>\\d{4})-(0[1-9]|1[0-2])")).toEqual([
      '(?<year>\\d{4}) = capturing group 1, named "year": remembers the text it matches',
      "  \\d{4} = a digit (0–9), exactly 4 times",
      '- = the character "-"',
      "(0[1-9]|1[0-2]) = capturing group 2: remembers the text it matches",
      "  0[1-9] = 1st alternative of 2",
      '    0 = the character "0"',
      '    [1-9] = any single character from: "1" to "9"',
      "  1[0-2] = 2nd alternative of 2",
      '    1 = the character "1"',
      '    [0-2] = any single character from: "0" to "2"',
    ]);
  });

  it("puts a group's repeat next to the group and warns about repeated captures", () => {
    const [item] = explain(parse("(ab)+"), "(ab)+");
    expect(item.text).toBe("capturing group 1, repeated one or more times, as many as possible (greedy): remembers the text it matches");
    expect(item.note).toMatch(/last repetition/);
    expect(item.group).toBe(1);
    expect(lines("(?:ab)?")[0]).toBe("(?:ab)? = non-capturing group, optional: groups these tokens without remembering the match");
  });

  it("describes lookarounds, backreferences and modifiers", () => {
    expect(lines("(?=a)")[0]).toContain("positive lookahead");
    expect(lines("(?!a)")[0]).toContain("negative lookahead");
    expect(lines("(?<=a)")[0]).toContain("positive lookbehind");
    expect(lines("(?<!a)")[0]).toContain("negative lookbehind");
    expect(lines("(a)\\1")[2]).toContain("group 1 matched");
    expect(lines("(?<q>a)\\k<q>")[2]).toContain('group named "q"');
    expect(lines("(?i-s:a)")[0]).toContain("i switched on; s switched off");
    expect(lines("\\b")[0]).toContain("word boundary");
  });

  it("explains an empty pattern and empty alternatives", () => {
    expect(lines("")).toEqual([" = An empty pattern matches the empty string at every position."]);
    expect(lines("a|")[2]).toContain("matches the empty string");
  });

  it("finds the deepest line for a position in the pattern", () => {
    const pattern = "(?<year>\\d{4})-x";
    const items = explain(parse(pattern), pattern);
    expect(explainItemAt(items, 9)?.source).toBe("\\d{4}");
    expect(explainItemAt(items, 0)?.source).toBe("(?<year>\\d{4})");
    expect(explainItemAt(items, 15)?.source).toBe("-x");
    expect(explainItemAt(items, 99)).toBeNull();
  });

  it("gives every line a unique key and a span that matches its source", () => {
    for (const entry of LIBRARY) {
      const flat = flattenExplain(explain(parse(entry.pattern, entry.flags), entry.pattern, entry.flags));
      const keys = flat.map((f) => f.item.key);
      expect(new Set(keys).size, entry.id).toBe(keys.length);
      for (const { item } of flat) {
        expect(entry.pattern.slice(item.start, item.end)).toBe(item.source);
        expect(item.text.length).toBeGreaterThan(0);
      }
    }
  });
});
