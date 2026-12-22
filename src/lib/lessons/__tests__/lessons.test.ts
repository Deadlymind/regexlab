import { describe, expect, it } from "vitest";
import { planTrip } from "../../rail/trip";
import { type Lesson, LESSONS, underLoad } from "../lessons";

/** What the page asks: is every line on the right side, are exactly the wanted pieces found, are the steps few enough? */
function solves(lesson: Lesson, pattern: string): boolean {
  const { flags, yes = [], no = [], find, hard } = lesson;
  const passes = (text: string) => new RegExp(pattern, flags.replace("g", "")).test(text);
  if (!yes.every(passes) || no.some(passes)) return false;
  if (find && JSON.stringify([...find.text.matchAll(new RegExp(pattern, flags))].map((match) => match[0])) !== JSON.stringify(find.want)) return false;
  if (!hard) return true;
  const load = underLoad(lesson, pattern);
  return load !== null && !load.over && !load.passes;
}

describe("lessons", () => {
  it("are twenty, each with an address of its own", () => {
    expect(LESSONS).toHaveLength(20);
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(20);
    for (const { id } of LESSONS) expect(id).toMatch(/^[a-z]+$/);
  });

  for (const lesson of LESSONS) {
    it(`${lesson.id}: the solution solves it, and what the field starts with does not`, () => {
      expect(solves(lesson, lesson.solution)).toBe(true);
      // The runaway starts with a pattern that finds the right lines. Only its steps are too many.
      expect(solves(lesson, lesson.start || "(?!)")).toBe(false);
      expect((lesson.yes?.length ?? 0) + (lesson.find?.want.length ?? 0)).toBeGreaterThan(0);
      const trip = planTrip(lesson.solution, lesson.flags);
      expect(trip.ok && trip.program).toBeTruthy();
    });
  }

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
