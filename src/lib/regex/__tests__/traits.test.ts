import { describe, expect, it } from "vitest";
import { parse } from "../parser";
import { analyze, measure, type Features } from "../traits";

const width = (pattern: string, flags = "") => {
  const ast = parse(pattern, flags);
  return measure(ast)(ast);
};
const traits = (pattern: string, flags = "") => analyze(parse(pattern, flags), pattern, flags);

describe("measure", () => {
  it("knows the least and the most characters that a pattern takes", () => {
    const known: [pattern: string, least: number, most: number, flags?: string][] = [
      ["", 0, 0],
      ["abc", 3, 3],
      ["\\$|EU", 1, 2],
      ["\\.|a", 1, 1],
      ["\\x41\\u0042\\cJ", 3, 3],
      ["a?b*c+", 1, Infinity],
      ["(?:ab|c){2,3}", 2, 6],
      ["(?:a*){0}b", 1, 1],
      ["^a$\\b", 1, 1],
      ["a(?=bcd)(?<!x+)", 1, 1],
      ["(ab|c)\\1", 2, 4],
      // The reference is reached before the group, so it takes nothing in the first round.
      ["\\1(ab)", 2, 4],
      ["(a\\1)", 1, Infinity],
      ["😀{2}", 2, 2, "u"],
      ["[\\q{abc|d}x]", 1, 3, "v"],
    ];
    for (const [pattern, least, most, flags] of known) expect(width(pattern, flags), pattern).toEqual([least, most]);
  });

  it("stays quick when references double the length again and again", () => {
    const pattern = `(a?)${Array.from({ length: 60 }, (_, index) => `(\\${index + 1}\\${index + 1})`).join("")}`;
    expect(width(pattern)[0]).toBe(0);
  });
});

describe("analyze", () => {
  const all = (key: keyof Features, yes: [string, string?][], no: [string, string?][]) => {
    for (const [pattern, flags] of yes) expect(Boolean(traits(pattern, flags)[key]), `${key} of /${pattern}/${flags ?? ""}`).toBe(true);
    for (const [pattern, flags] of no) expect(Boolean(traits(pattern, flags)[key]), `${key} of /${pattern}/${flags ?? ""}`).toBe(false);
  };

  it("looks into lookbehinds", () => {
    all("variableLookbehind", [["(?<=\\$|EU)a"], ["(?<=a{1,3})b"], ["(?<!a+)b"]], [["(?<=\\.|a)b"], ["(?<=ab(?=c+))"], ["(?=a+)b"]]);
    // Ways of different, but fixed lengths are fine for older versions of PCRE as well.
    all("looseLookbehind", [["(?<=a?)b"], ["(?<=a(?:b|cd))e"]], [["(?<=\\$|EU)a"]]);
    all("unboundedLookbehind", [["(?<=a*)b"], ["(?<=(a+)|b)c"]], [["(?<=a{0,50})b"]]);
    all("groupsReadBackwards", [["(?<=(\\d{1,3})(\\d{1,3}))$"], ["(?<=\\1(a))b"]], [["(?<=(a)b)c"], ["(?<=a{1,3})b"], ["(a+)(?<=b)"]]);
  });

  it("finds groups that a later round forgets, and rounds without a character", () => {
    all("forgetfulLoop", [["(?:(a)|b)*"], ["(?:a(b)?)+"], ["(?:(a)|b){2}"]], [["(a)+"], ["(?:(a)|b)?"], ["(a)?b"], ["((?:a|b))*"]]);
    all("idleRound", [["(a*)*"], ["(a*)+"], ["(\\w*)?-"], ["(?:|a)+"], ["(?:a*?)*b"]], [["(?:a*)*"], ["(a+)*"], ["(a)?"], ["(a*){2}"]]);
  });

  it("knows what can match nothing, and what settles for it", () => {
    all("canBeEmpty", [["a*"], ["\\b"], ["a|"], ["(?=a)"]], [["a+"], ["^a"], ["(a)\\1"]]);
    all("emptyFirst", [["a*?"], ["|a"], ["^|,"], ["a??b"], ["(?:(?:)|b)"]], [["a*"], ["a|"], ["a+?"], ["\\b"]]);
    all("canTake", [["a*"], ["a|"]], [["\\b"], ["^$"], ["(?=a)"]]);
  });

  it("knows whether nothing can be found at the ends of a text", () => {
    all("emptyAtStart", [["\\b"], ["(?=[A-Z])"], ["(?<=a)(?=b)|(?=c)"], ["(?:(?<=a))?(?=b)"], ["(?<!a)(?=b)"]], [["(?<=a)(?=b)"], ["(?<=a)"], ["(?:(?<=a)(?=b)|(?<=c))"]]);
    all("emptyAtEnd", [["\\b"], ["(?<=a)"], ["x*"]], [["(?=a)"], ["(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])"], ["a(?=b)"]]);
  });

  it("sees where a line may start at the very end", () => {
    all("lineStartAtEnd", [["^", "m"], ["^.*$", "m"], ["^\\s*$", "m"], ["(?m:^)a*"], ["\\n^", "m"]], [["^.*$"], ["^\\d", "m"], ["^a|b", "m"], ["(?-m:^)", "m"], ["(?:^a?)b", "m"]]);
  });

  it("tells characters that are counted from those that are not", () => {
    all("countedChar", [["."], ["^.{5}$"], ["a[^b]"], ["\\W?"]], [[".*"], [".+?"], ["[^a]*b"], ["abc"], ["[a-z]"]]);
    all("halves", [["\\uD83D"], ["[\\uD83D]"]], [["😀"], ["[😀]"], ["\\u{1F600}", "u"]]);
    all("halvesInClass", [["[😀]"], ["[^a😀]"]], [["😀"], ["[😀]", "u"], ["[\\uD83D]"]]);
    expect([...traits("[a-j]|sK", "i").oddLetters].sort()).toEqual(["i", "k", "s"]);
    expect([...traits("sK(?i:ß)").oddLetters]).toEqual(["ß"]);
  });

  it("multiplies repeats that stand in each other", () => {
    expect([traits("a{1000}").maxRepeat, traits("(?:a{101}){10}").nestedRepeat, traits("(?:a+){10}b{5,}").nestedRepeat]).toEqual([1000, 1010, 10]);
  });
});
