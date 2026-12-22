import { describe, expect, it } from "vitest";
import { LIBRARY } from "../../regex/library";
import { makeExamples } from "../examples";
import { infer, type Mark } from "../infer";
import { strain, textOf } from "../strain";

describe("examples made from a pattern", () => {
  it("fit where they should fit, and do not where they should not", () => {
    for (const { id, pattern, flags } of LIBRARY) {
      const made = makeExamples(pattern, flags, 7);
      expect(made, id).not.toBeNull();
      expect(made?.yes.length, id).toBeGreaterThan(0);
      const one = new RegExp(pattern, flags.replace(/[gy]/g, ""));
      for (const text of made?.yes ?? []) expect([id, text, one.test(text)]).toEqual([id, text, true]);
      for (const { text } of made?.no ?? []) expect([id, text, one.test(text)]).toEqual([id, text, false]);
    }
  });

  it("are the same for the same number, and others for another", () => {
    const first = makeExamples("[a-z]{4,9}\\d+", "", 1);
    expect(makeExamples("[a-z]{4,9}\\d+", "", 1)).toEqual(first);
    expect(makeExamples("[a-z]{4,9}\\d+", "", 2)?.yes).not.toEqual(first?.yes);
  });

  it("reach groups that are used again, lookaheads and anchors", () => {
    for (const [pattern, flags] of [["(['\"])\\w+\\1", ""], ["^(?=.*\\d)(?=.*[A-Z]).{8,}$", ""], ["(?<=\\$)\\d+", ""], ["\\p{Lu}\\p{Ll}+", "u"], ["^a$\\n^b$", "m"]] as const) {
      const made = makeExamples(pattern, flags, 3);
      expect(made?.yes.length, pattern).toBeGreaterThan(0);
      for (const text of made?.yes ?? []) expect(new RegExp(pattern, flags).test(text), `${pattern}: ${text}`).toBe(true);
    }
  });

  it("are not made up for a pattern that nothing fits, or that is broken", () => {
    expect(makeExamples("(?!)", "", 1)?.yes).toEqual([]);
    expect(makeExamples("a(b", "", 1)).toBeNull();
  });
});

describe("the load test", () => {
  const growth = (pattern: string, flags = "") => {
    const made = strain(pattern, flags);
    return made && made !== "none" ? made.growth : made;
  };

  it("tells apart how the steps grow with the text", () => {
    expect(growth("^a+$")).toBe("steady");
    expect(growth("a+b")).toBe("square");
    expect(growth("(.*)(.*)(.*)x")).toBe("steep");
    for (const wild of ["(a+)+b", "^(\\w+\\s?)*$", "^(a|aa)+$", "(x+x+)+y", "^(([a-z])+.)+[A-Z]([a-z])+$"]) expect(growth(wild), wild).toBe("runaway");
  });

  it("finds no runaway among the patterns of the library", () => {
    for (const { id, pattern, flags } of LIBRARY) expect(["none", "flat", "steady"], id).toContain(growth(pattern, flags));
  });

  it("gives a text that the browser has trouble with, too", () => {
    const made = strain("(a+)+b", "");
    if (!made || made === "none") throw new Error("no attack found");
    const took = (times: number) => {
      const text = textOf(made, times);
      const began = performance.now();
      expect(/(a+)+b/.test(text)).toBe(false);
      return performance.now() - began;
    };
    took(12);
    expect(took(25)).toBeGreaterThan(took(12) * 8);
  });

  it("has nothing to say where nothing repeats, or where it cannot count", () => {
    expect(growth("abc|de")).toBe("none");
    expect(growth("\\d{3}-\\d{4}")).toBe("none");
    expect(growth("\\p{RGI_Emoji}+", "v")).toBeNull();
  });
});

describe("a pattern from examples", () => {
  const marksOf = (text: string, pieces: string[]): Mark[] => {
    let from = 0;
    return pieces.map((piece) => {
      const start = text.indexOf(piece, from);
      from = start + piece.length;
      return { start, end: from };
    });
  };
  const best = (text: string, ...pieces: string[]) => infer(text, marksOf(text, pieces))[0];

  it("finds the marked pieces and nothing else where that is possible", () => {
    expect(best("Order AB-1234 and order XY-77 but not ab-12, see page 1234.", "AB-1234", "XY-77")).toMatchObject({ pattern: "[A-Z]{2}-\\d{2,4}", missed: 0, extra: 0 });
    expect(best("price: 7 EUR, price: 7.50 EUR, room 12", "7", "7.50")).toMatchObject({ missed: 0, extra: 0 });
    expect(best("name=Ada; age=36; name=Grace; age=85", "Ada", "Grace")).toMatchObject({ missed: 0, extra: 0 });
    expect(best("v1.2, v1.2.3 and v10.0.1.7", "1.2", "1.2.3", "10.0.1.7")).toMatchObject({ pattern: "\\d{1,2}(?:\\.\\d{1,2})+", missed: 0, extra: 0 });
    expect(best("ada@example.com wrote to bob.b@mail.example.org", "ada@example.com", "bob.b@mail.example.org")).toMatchObject({ kind: "loose", missed: 0, extra: 0 });
  });

  it("goes by the shape of a single piece", () => {
    const idea = best("Released 2024-03-15, patched 2024-04-02.", "2024-03-15");
    expect(idea).toMatchObject({ pattern: "\\b\\d{4}-\\d{2}-\\d{2}\\b", missed: 0, extra: 1 });
  });

  it("takes letters beyond A to Z whole", () => {
    const idea = best("für Größe Ärger", "für", "Größe");
    expect(idea.flags).toBe("gu");
    expect([..."für Größe Ärger".matchAll(new RegExp(idea.pattern, idea.flags))].map(([found]) => found)).toContain("Größe");
  });

  it("counts honestly what an idea finds", () => {
    const text = "red green blue yellow a1 (b) [c] 2.5";
    for (const pieces of [["red", "blue"], ["green"], ["(b)", "[c]"], ["a1", "2.5"], ["green blue"]]) {
      const marks = marksOf(text, pieces);
      const ideas = infer(text, marks);
      expect(ideas.length, pieces.join()).toBeGreaterThan(0);
      for (const { pattern, flags, finds, missed, extra } of ideas) {
        const found = [...text.matchAll(new RegExp(pattern, flags))].map((match) => `${match.index}-${match.index + match[0].length}`);
        expect(finds.map(({ start, end }) => `${start}-${end}`)).toEqual(found);
        const hits = marks.filter(({ start, end }) => found.includes(`${start}-${end}`)).length;
        expect([pattern, missed, extra]).toEqual([pattern, marks.length - hits, found.length - hits]);
      }
    }
  });

  it("counts to the end of a text that is full of finds", () => {
    const ideas = infer("a ".repeat(6000), [{ start: 0, end: 1 }, { start: 11_998, end: 11_999 }]);
    expect(ideas.length).toBeGreaterThan(0);
    for (const { finds, missed, extra } of ideas) expect([finds.length, missed, extra]).toEqual([6000, 0, 5998]);
  });

  it("escapes what has a meaning in a pattern, also inside a class", () => {
    for (const piece of ["a.b", "[x]", "c++", "2*3", "why?", "1^2", "a|b", "$5", "x\\y", "-3", "a-b]", "(?=)", "{2}"]) {
      const text = `before ${piece} after`;
      const ideas = infer(text, marksOf(text, [piece]));
      expect(ideas.every(({ missed }) => missed === 0), `${piece}: ${ideas.map(({ pattern }) => pattern).join("  ")}`).toBe(true);
    }
  });

  it("has no idea without a mark", () => {
    expect(infer("abc", [])).toEqual([]);
    expect(infer("abc", [{ start: 1, end: 1 }])).toEqual([]);
  });
});
