import { describe, expect, it } from "vitest";
import { compile, type Journey, run } from "../stepper";
import { planTrip, sceneAt } from "../trip";
import { chance, randomPattern, randomText } from "./patterns";

function ride(pattern: string, flags: string, text: string, limit = 200_000): Journey {
  const trip = planTrip(pattern, flags);
  if (!trip.ok || !trip.program) throw new Error(`${pattern} is not covered`);
  return run(trip.program, text, { limit });
}

interface Found {
  index: number;
  end: number;
  /** From and to of each group, or null where it took no part. */
  groups: ([number, number] | null)[];
}
/** What the browser's own engine finds. */
function native(pattern: string, flags: string, text: string): Found | null {
  const match = new RegExp(pattern, flags.includes("d") ? flags : `${flags}d`).exec(text);
  if (!match) return null;
  return { index: match.index, end: match.index + match[0].length, groups: (match.indices ?? []).slice(1).map((range) => range ?? null) };
}
/** What the step view finds. */
function own(pattern: string, flags: string, text: string): Found | null {
  const { arrival } = ride(pattern, flags, text);
  if (!arrival) return null;
  const groups: Found["groups"] = [];
  for (let at = 0; at < arrival.caps.length; at += 2) groups.push(arrival.caps[at] < 0 ? null : [arrival.caps[at], arrival.caps[at + 1]]);
  return { index: arrival.index, end: arrival.end, groups };
}

// Mostly the difficult examples of the ECMAScript specification, and the corners around them.
const corners: [pattern: string, flags: string, ...texts: string[]][] = [
  ["(a*)*b", "", "aaab", "aaa", "b"],
  ["(?:a|ab)(?:c|bcd)(d*)", "", "abcd"],
  ["(z)((a+)?(b+)?(c))*", "", "zaacbbbcac"],
  ["(?=(a+))a*b\\1", "", "baaabac"],
  ["(.*?)a(?!(a+)b\\2c)\\2(.*)", "", "baaabaac"],
  ["(?<=(\\d+)(\\d+))$", "", "1053"],
  ["(?<=\\1(.))x", "", "aax"],
  ["(?<!abc)\\w\\w\\w", "", "abcdef"],
  ["(?<=a(?=([^a]{2})d)\\w{3})\\w\\1", "", "aabcdbcd"],
  ["(a{0,2}|b){2,4}?c", "", "aabbc", "bbbbbc", "c"],
  ["(a?){3}", "", "aa", ""],
  ["(?:){3}a", "", "a"],
  ["^b", "m", "a\nb"],
  ["a$", "m", "a\nb"],
  [".", "", "\n\u2028x"],
  [".", "s", "\n"],
  ["\\u{1F600}+", "u", "a😀😀"],
  ["^.$", "", "😀"],
  ["^.$", "u", "😀"],
  ["(?<=.{2})x", "u", "a😀x", "😀x"],
  ["\\p{Lu}\\P{L}", "u", "aB3"],
  ["\\w", "iu", "ſ", "K"],
  ["ß", "i", "ẞ", "SS"],
  ["ß", "iu", "ẞ"],
  ["(a)|b\\1", "", "b"],
  ["(?:(a)|b)*\\1", "", "ab", "abb", "aa"],
  ["(?<y>\\d{4})-\\k<y>", "", "2024-2024", "2024-2025"],
  ["[\\w--[aeiou]]+", "v", "hello"],
  ["foo", "y", "xfoo", "foo"],
  ["(\\2)(\\1)", "", "x"],
  ["(?=.*\\d)(?=.*[a-z]).{4,}", "", "ab1cd", "abcd"],
];

describe("the step-by-step matcher against the engine of the browser", () => {
  it("finds the same place and the same groups in the difficult corners", () => {
    for (const [pattern, flags, ...texts] of corners) {
      for (const text of texts) expect(own(pattern, flags, text), `/${pattern}/${flags} in ${JSON.stringify(text)}`).toEqual(native(pattern, flags, text));
    }
  });

  it("finds the same in 3000 patterns made by chance", () => {
    const luck = chance(2026);
    let compared = 0;
    for (let nth = 0; nth < 3000; nth++) {
      const pattern = randomPattern(luck);
      const flags = luck.pick(["", "", "i", "m", "s", "im", "u", "iu", "v", "y"]);
      const text = randomText(luck);
      let wanted: Found | null;
      try {
        wanted = native(pattern, flags, text);
      } catch {
        continue;
      }
      const trip = planTrip(pattern, flags);
      expect(trip.ok, pattern).toBe(true);
      expect(own(pattern, flags, text), `/${pattern}/${flags} in ${JSON.stringify(text)}`).toEqual(wanted);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(2500);
  });
});

describe("counting", () => {
  it("counts a step for every character that is asked for, and every way back", () => {
    // a fits, b fits, c does not fit d: three steps, and nowhere to go back to within this start.
    const journey = ride("abc", "y", "abd");
    expect(journey.count).toBe(3);
    expect(journey.arrival).toBeNull();
    expect(journey.steps.map(({ pos, to }) => [pos, to])).toEqual([[0, 1], [1, 2], [2, -1]]);
  });

  it("shows how a loop in a loop doubles the work with every letter", () => {
    const steps = [10, 11, 12].map((length) => ride("(a+)+b", "", "a".repeat(length)).count);
    expect(steps[1] / steps[0]).toBeGreaterThan(1.9);
    expect(steps[2] / steps[1]).toBeGreaterThan(1.9);
    expect(ride("a+b", "", "a".repeat(12)).count).toBeLessThan(200);
  });

  it("gives up at the limit and says so", () => {
    const journey = ride("(a+)+b", "", "a".repeat(40), 5000);
    expect(journey.over).toBe(true);
    expect(journey.count).toBe(5000);
    expect(journey.arrival).toBeNull();
  });

  it("keeps no more steps than it is asked to, but counts all of them", () => {
    const trip = planTrip("(a+)+b", "");
    if (!trip.ok || !trip.program) throw new Error("not covered");
    const all = run(trip.program, "aaaaaaaa", { limit: 100_000 });
    const few = run(trip.program, "aaaaaaaa", { limit: 100_000, keep: 7 });
    expect(few.steps).toHaveLength(7);
    expect(few.count).toBe(all.count);
    expect(few.steps).toEqual(all.steps.slice(0, 7));
  });

  it("starts where it is told to, for the second match and the ones after it", () => {
    const trip = planTrip("\\d+", "g");
    if (!trip.ok || !trip.program) throw new Error("not covered");
    expect(run(trip.program, "12 345", { from: 2 }).arrival).toMatchObject({ index: 3, end: 6 });
  });
});

describe("the scene of a step", () => {
  const text = "x 9:45 late";
  const trip = planTrip("\\d{1,2}:\\d\\d (?:now|late)", "");
  if (!trip.ok || !trip.program) throw new Error("not covered");
  const journey = run(trip.program, text);

  it("begins in the depot and ends at the destination with the match on board", () => {
    expect(sceneAt(journey, text, -1).state).toBe("ready");
    expect(sceneAt(journey, text, journey.steps.length)).toMatchObject({ state: "arrived", from: 2, to: 11 });
  });

  it("carries only what fitted, and points at the character that is asked for", () => {
    const second = journey.steps.findIndex((step) => step.pos === 3 && step.from === 2);
    // The second digit is optional: the colon does not fit it.
    expect(sceneAt(journey, text, second)).toMatchObject({ from: 2, to: 3, asked: [3, 4], fits: false, state: "running" });
    // a+ takes both, wants a third, goes back for nothing, and then the b fits.
    const short = planTrip("a+b", "");
    if (!short.ok || !short.program) throw new Error("not covered");
    const ride = run(short.program, "aab");
    const carried = ride.steps.map((_, at) => sceneAt(ride, "aab", at)).map(({ from, to, fits }) => `${"aab".slice(from, to)}${fits ? "" : " stopped"}`);
    expect(carried).toEqual(["a", "aa", "aa stopped", "aab"]);
  });

  it("does not let a scout load anything", () => {
    const ahead = planTrip("(?=ab)a", "");
    if (!ahead.ok || !ahead.program) throw new Error("not covered");
    const scouting = run(ahead.program, "ab");
    const scenes = scouting.steps.map((_, at) => sceneAt(scouting, "ab", at));
    expect(scenes.filter(({ scouting: out }) => out).map(({ from, to }) => to - from)).toEqual([0, 0]);
    expect(scouting.arrival).toMatchObject({ index: 0, end: 1 });
  });
});

describe("what the step view does not cover", () => {
  it("says so instead of guessing", () => {
    const trip = planTrip("(?<a>x)|\\p{RGI_Emoji}", "v");
    expect(trip.ok && trip.program).toBe(null);
    expect(trip.ok && trip.line.gaps.length).toBeGreaterThan(0);
  });

  it("reports a broken pattern with the place", () => {
    const trip = planTrip("a(b", "");
    expect(trip).toMatchObject({ ok: false, index: 1 });
  });

  it("compiles every flag combination of a covered pattern", () => {
    for (const flags of ["", "d", "g", "i", "m", "s", "u", "v", "y", "gimsuy"]) {
      const trip = planTrip("^a.b$", flags);
      expect(trip.ok && trip.program && compile(trip.line).ops.length, flags).toBeGreaterThan(0);
    }
  });
});
