import { chance, Maker } from "./examples";
import type { Line, Loop } from "./line";
import { type Program, run } from "./stepper";
import { planTrip } from "./trip";

/**
 * How the work grows with the text. For each loop of a pattern a text is made that brings the train to
 * the loop, sends it round again and again, and then fails; that is what makes a matcher try everything.
 * The steps are counted, not guessed, so a pattern is only called dangerous when it was seen to be.
 */

export type Growth = "flat" | "steady" | "square" | "steep" | "runaway";

/** A text that is made to be hard: `before` once, `again` any number of times, then `after`. */
export interface Attack {
  before: string;
  again: string;
  after: string;
}
export const textOf = ({ before, again, after }: Attack, times: number) => before + again.repeat(times) + after;

/** The hardest text that was found, and what it costs. */
export interface Strain extends Attack {
  points: { times: number; steps: number }[];
  growth: Growth;
  /** For a runaway: the steps grow by this factor with each round. For the others: with twice the text. */
  factor: number;
  /** How many texts were tried to find it. */
  tried: number;
}

/** Steps after which a single journey is given up, and after which no new one begins. */
const LIMIT = 400_000;
const BUDGET = 3_000_000;
/** What makes a loop fail at the end, whatever it repeats. */
const ends = ["", "!", "x", "0", " ", "\n", "~"];

const count = (program: Program, text: string, limit = LIMIT) => run(program, text, { limit, keep: 0 });

function attacksOn(line: Line): Attack[] {
  const random = chance(11);
  const loops = line.pieces.filter((piece): piece is Loop => piece.type === "loop" && piece.max > piece.min).sort((a, b) => b.max - b.min - (a.max - a.min));
  const attacks = new Map<string, Attack>();
  for (const loop of loops.slice(0, 24)) {
    for (let nth = 0; nth < 3; nth++) {
      const before = new Maker(line, random).reach(loop);
      const once = new Maker(line, random).make(loop.body);
      if (before === null || !once) continue;
      // The shortest round goes round most often.
      for (const again of new Set([once, once.charAt(0)])) for (const after of ends) attacks.set(`${before}\n${again}\n${after}`, { before, again, after });
    }
  }
  return [...attacks.values()];
}

/** Null when the pattern cannot be run step by step, "none" when nothing in it repeats. */
export function strain(pattern: string, flags: string): Strain | "none" | null {
  const trip = planTrip(pattern, flags);
  if (!trip.ok || !trip.program) return null;
  const { line, program } = trip;
  const attacks = attacksOn(line);
  if (!attacks.length) return "none";

  let spent = 0;
  const measure = (attack: Attack, times: number, limit = LIMIT): number | null => {
    if (spent > BUDGET) return null;
    const { count: steps, over } = count(program, textOf(attack, times), limit);
    spent += steps;
    return over ? null : steps;
  };
  // The hardest one shows itself early. A journey that is over the limit already is harder than any other.
  let worst = attacks[0];
  let most = -1;
  for (const attack of attacks) {
    const steps = measure(attack, 14, 60_000) ?? Number.POSITIVE_INFINITY;
    if (steps > most) [worst, most] = [attack, steps];
    if (spent > BUDGET / 2) break;
  }
  spent = 0;

  const near: { times: number; steps: number }[] = [];
  for (let times = 1; times <= 24; times++) {
    const steps = measure(worst, times);
    if (steps === null) break;
    near.push({ times, steps });
  }
  // The growth of an explosion stays the same from round to round, that of a power gets less and less.
  const rate = (from: number, to: number) => Math.log(near[to].steps / near[from].steps) / (to - from);
  const last = near.length - 1;
  const half = Math.floor(last / 2);
  if (last >= 6) {
    const early = rate(Math.max(1, half - 4), half);
    const late = rate(last - 4, last);
    if (late > Math.log(1.12) && late > 0.8 * early) return { ...worst, points: near, growth: "runaway", factor: Math.exp(rate(half, last)), tried: attacks.length };
  }

  const far: { times: number; steps: number }[] = [];
  for (let times = 25; times <= 1600; times *= 2) {
    const steps = measure(worst, times);
    if (steps === null) break;
    far.push({ times, steps });
  }
  if (far.length < 2) return { ...worst, points: near, growth: "steep", factor: near.length > 8 ? near[last].steps / near[half].steps : 8, tried: attacks.length };
  const factor = far[far.length - 1].steps / far[far.length - 2].steps;
  return { ...worst, points: far, growth: factor > 5.6 ? "steep" : factor > 2.8 ? "square" : factor > 1.3 ? "steady" : "flat", factor, tried: attacks.length };
}
