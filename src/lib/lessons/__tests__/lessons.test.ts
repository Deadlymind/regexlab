import { describe, expect, it } from "vitest";
import { planTrip } from "../../rail/trip";
import { runRegex } from "../../regex/engine";
import { judge, type Lesson, LESSONS, linesOf, underLoad, type Verdict } from "../lessons";

const named = (id: string): Lesson => {
  const lesson = LESSONS.find((one) => one.id === id);
  if (!lesson) throw new Error(id);
  return lesson;
};

/** What the page does with an answer, only without the worker around the engine. */
function answer(lesson: Lesson, pattern: string, shown: string[] = []): Verdict {
  const result = runRegex({ pattern, flags: lesson.flags, text: lesson.find?.text ?? "", tests: linesOf(lesson), mode: "match", replacement: "", template: "" });
  if (!result.ok) throw new Error(pattern);
  return judge(lesson, pattern, result, shown);
}

/** Answers to every lesson: some that are right, written differently, and some that only look right. */
const ANSWERS: Record<string, { right: string[]; wrong: string[] }> = {
  letters: { right: ["cat", "[c][a][t]", "ca(?=t)t", "(?:cat)"], wrong: ["ca", "c.t", "[cat]{3}", "cat|act", "^.*at", "ca?t", "\\bcat|ncat"] },
  dot: { right: ["b.g", "b[^]g", "^b.g$", "b(?:\\w|\\W)g"], wrong: ["b.*g", "b\\wg", "b.?g", "b[aig-]g", "b[a-z -]g", "bag|big|b-g|b g"] },
  escape: { right: ["report\\.pdf", "report[.]pdf", "report\\x2epdf"], wrong: ["report.pdf", "port\\.pdf", "\\.pdf", "report[^x]pdf", "report[^\\w-]pdf", "report\\W+pdf", "report\\W?pdf"] },
  class: { right: ["[bcr]at", "(?:b|c|r)at", "[b-cr]at", "bat|cat|rat"], wrong: ["[b-r]at", "[^hm]at", "[^hmf]at", "[bcr]a", "\\wat", "[bcr]?at", "[bcr]at|mat"] },
  range: { right: ["#[0-9a-f]", "#[a-f\\d]", "#(?:\\d|[a-f])", "#[a-f0123456789]"], wrong: ["#[^gZ-]", "#[0-9a-z]", "#[\\da-e]", "#[0-f]", "#[0-7a-f]", "#[07cf]", "#\\w", "#?[0-9a-f]", "#[a-f]"] },
  digits: { right: ["\\d\\d:\\d\\d", "\\d{2}:\\d{2}", "[0-9]{2}:[0-9]{2}", "[012]\\d:[0-5]\\d"], wrong: ["\\d+:\\d+", "\\d\\d.\\d\\d", "\\d:\\d", "\\d\\d:", "..:\\d\\d", "\\d\\d:..", "\\d\\d[:.]\\d\\d", "\\d\\d:?\\d\\d", ".\\d:\\d\\d"] },
  plus: { right: ["\\d+", "[0-9]+", "\\d{1,}", "\\b\\d+\\b", "\\d\\d*"], wrong: ["\\d*", "\\d{1,3}", "\\d\\d?\\d?", "\\w+", "\\d+?", "\\d+ "] },
  not: { right: ["[^,]+", "[^,]{1,}", "[^,]+?(?=,|$)", "(?<![^,])[^,]+"], wrong: ["\\w+", "[^,]*", ".+?", "[\\w ]+", "[\\w -]+", "[^, ]+", "[^,]+,"] },
  perhaps: { right: ["colou?r", "col(?:ou|o)r", "colo(u)?r", "color|colour"], wrong: ["colou*r", "colo.?r", "colo?u?r", "colo\\w*r", "col.*r", "colo[ou]?r", "colo\\W?u?r"] },
  star: { right: ["- *\\d", "-[ ]*\\d", "- {0,}\\d", "-\\s*[0-9]"], wrong: ["- ?\\d", "- +\\d", "-.*\\d", "-?\\s*\\d", "-(?: {4})?\\s?\\d", "- {0,4}\\d", "-[^.]*\\d", "-\\D?\\d"] },
  count: { right: ["\\d{4}-\\d{2}-\\d{2}", "\\d{4}(?:-\\d\\d){2}", "[0-9]{4}-[0-9]{2}-[0-9]{2}", "\\d\\d\\d\\d-\\d\\d-\\d\\d"], wrong: ["\\d+-\\d{2}-\\d{2}", "\\d{4}-\\d+-\\d{2}", "\\d{4}.\\d{2}.\\d{2}", "\\d{4}-\\d{2}-\\d*", "\\d{3,}-\\d{2,}-\\d{2,}", "\\d{4}-\\d{2}-..", "\\d{4}-?\\d{2}-?\\d{2}"] },
  anchors: { right: ["^\\d+$", "^[0-9]+$", "^\\d\\d*$", "^(?!\\D)\\d+$"], wrong: ["^\\d*$", "^\\d+", "\\d+$", "^\\d{1,4}$", "^\\w+$", "\\b\\d+$", "^\\w*\\d$"] },
  words: { right: ["\\bcat\\b", "(?<!\\w)cat(?!\\w)", "(?<=\\s)cat(?=\\W|$)", "\\b[c]at\\b", "cat(?<=\\bcat)\\b"], wrong: ["cat(?=a| and)", "cat(?=a|,\\sa)", "cat\\b", "\\bcat", " cat", "cat(?=,|$)", "cat(?=, a c|, and)", "cat|\\bcat\\b"] },
  points: { right: ["\\.(jpg|jpeg|png)$", "\\.(?:jpe?g|png)$", "\\.jpe?g$|\\.png$", "(\\.jpg|\\.jpeg|\\.png)$"], wrong: ["\\.(jpg|jpeg|png)", "(jpg|jpeg|png)$", "\\.\\w{3,4}$", ".(jpg|jpeg|png)$", "\\.(jpg|jpeg|png$)", "\\.[jp]\\w*g$", "\\.\\w*g$", "\\.j?p?e?n?g$", "\\.jpg|jpeg|png$", "^\\w+\\.(jpg|jpeg|png)$"] },
  group: { right: ["^\\d+(\\.\\d+)+$", "^\\d+(?:\\.\\d+){1,}$", "^(\\d+\\.)+\\d+$", "^\\d+\\.\\d+(\\.\\d+)*$"], wrong: ["^\\d+(\\.\\d+)*$", "^[\\d.]+$", "\\d+(\\.\\d+)+", "^\\d+(\\.\\d+){1,2}$", "^\\d+\\.\\d+(\\.\\d+)?$", "^\\d(\\.\\d+)+$", "^\\d+(.\\d+)+$", "^\\w+(\\.\\w+)+$", "^\\d+(\\.\\w+)+$"] },
  lazy: { right: ["<b>.+?</b>", "<b>[^<]+</b>", "<b>.*?</b>", "<b>(?:(?!</b>).)+</b>"], wrong: ["<b>.+</b>", "<b>.{3}</b>", "<b>\\w+</b>", ".+?</b>", "<b>\\w*", "(?<=<b>).+?(?=</b>)"] },
  again: { right: ["\\b(\\w+) \\1\\b", "\\b(\\w+)\\s\\1\\b", "\\b(\\w+)(?: \\1)+\\b", "\\b(?<word>\\w+) \\k<word>\\b"], wrong: ["(\\w+) \\1", "\\b(\\w+) \\1", "(\\w+) \\1\\b", "(\\w\\w+) \\1", "\\b(\\w+) \\w+\\b", "\\b\\w+ \\b"] },
  look: { right: ["(?<=\\[)\\w+(?=\\])", "(?<=\\[)[^\\]\\s]+(?=\\])", "(?<=\\[)[^ \\]]+(?=])", "(?<=\\[)\\b\\w+\\b(?=\\])"], wrong: ["\\w+(?=\\])", "(?<=\\[)\\w+", "\\[\\w+\\]", "(?<=\\[).+?(?=\\])", "(?<=\\[)\\w+(?!\\])"] },
  unless: { right: ["^(?!.*\\.tmp$).+$", "^.+$(?<!\\.tmp)", "^.+(?<!\\.tmp)$", "^(?!.*\\.tmp$)"], wrong: ["\\.(txt|zip|bmp)$", "^(?!.*tmp).+$", "^(?!.*\\.tmp).+$", "^(?!.*tmp$).+$", "^(?!.*.tmp$).+$", "[^p]$|bmp$", "[^p]$|bmp$|zip$", "^.+\\.(?!tmp).+$", "^(?!a\\.tmp).+$", "^(?!\\w+(\\.\\w+)?\\.tmp$).+$"] },
  runaway: { right: ["^\\w+( \\w+)*$", "^(\\w+ )*\\w+$", "^\\w+(?:\\s\\w+)*$", "^(?:\\w+(?: |$))+$"], wrong: ["^(\\w+ ?)+$", "^[\\w ]+$", "^\\w+( ?\\w+)*$", "^(\\w+\\s?)*$", "^[a-z ]*$", "^(\\w+|\\w+ \\w+ \\w+)$", "^\\w*( \\w+)*$", "^\\w+( \\w+)?( \\w+)?$", "^\\w+(\\W?\\w+)*$"] },
};

describe("lessons", () => {
  it("are twenty, each with an address of its own", () => {
    expect(LESSONS).toHaveLength(20);
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(20);
    for (const { id } of LESSONS) expect(id).toMatch(/^[a-z]+$/);
    expect(Object.keys(ANSWERS)).toEqual(LESSONS.map(({ id }) => id));
  });

  for (const lesson of LESSONS) {
    it(`${lesson.id}: the solution solves it, and what the field starts with does not`, () => {
      expect(answer(lesson, lesson.solution).solved).toBe(true);
      // The runaway starts with a pattern that finds the right lines. Only its steps are too many.
      expect(answer(lesson, lesson.start || "(?!)").solved).toBe(false);
      expect((lesson.yes?.length ?? 0) + (lesson.find?.want.length ?? 0)).toBeGreaterThan(0);
      const trip = planTrip(lesson.solution, lesson.flags);
      expect(trip.ok && trip.program).toBeTruthy();
    });

    it(`${lesson.id}: takes other right answers, and none that only looks right`, () => {
      const { right, wrong } = ANSWERS[lesson.id];
      expect(right.filter((pattern) => !answer(lesson, pattern).solved), "refused").toEqual([]);
      expect(wrong.filter((pattern) => answer(lesson, pattern).solved), "accepted").toEqual([]);
      expect(Math.min(right.length - 2, wrong.length - 1)).toBeGreaterThanOrEqual(0);
    });

    it(`${lesson.id}: no line stands there twice, and each piece is where it is said to be`, () => {
      const lines = linesOf(lesson).map(({ text }) => text);
      expect(new Set(lines).size).toBe(lines.length);
      for (const { text, at } of lesson.find?.want ?? []) expect(lesson.find?.text.slice(at, at + text.length)).toBe(text);
      expect(lesson.find?.text ?? "").not.toMatch(/[‹›]/);
    });
  }

  it("lets a further line turn up when a pattern gets only the lines right that are shown", () => {
    const lesson = named("letters");
    expect(answer(lesson, "ca")).toMatchObject({ right: 6, all: 7, another: null, solved: false });
    const first = answer(lesson, "c.t");
    expect(first).toMatchObject({ right: 7, all: 7, another: "none cut", solved: false });
    // Once it stands there it counts like the others, also after it is right.
    expect(answer(lesson, "c.t", ["none cut"])).toMatchObject({ right: 7, all: 8, another: null, solved: false });
    expect(answer(lesson, "cat", ["none cut"])).toMatchObject({ right: 8, all: 8, another: null, solved: true });
  });

  it("finds a piece only where it is wanted", () => {
    const lesson = named("words");
    expect(lesson.find?.want).toEqual([{ text: "cat", at: 2 }, { text: "cat", at: 43 }]);
    // The cats of catalogue and bobcat: as many as wanted, and the same letters.
    expect(answer(lesson, "cat(?=a|, and)")).toMatchObject({ pieces: [false, false], extra: 0, right: 0, all: 2, solved: false });
    expect(answer(lesson, "cat")).toMatchObject({ pieces: [true, true], extra: 2, solved: false });
  });

  it("the runaway needs far more steps than it may, and the solution far less", () => {
    const lesson = LESSONS[19];
    expect(underLoad(lesson, lesson.start)).toMatchObject({ over: true, steps: 400 });
    const load = underLoad(lesson, lesson.solution);
    expect(load?.over).toBe(false);
    expect(load?.steps).toBeLessThan(200);
    // Turned away for the right reason: the text does not pass.
    expect(load?.passes).toBe(false);
    expect(underLoad(LESSONS[0], "cat")).toBeNull();
  });
});
