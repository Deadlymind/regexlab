import { HERE } from "../helper";
import { type Examples, makeExamples } from "./examples";
import { type Idea, infer, type Mark } from "./infer";
import { run } from "./stepper";
import { type Strain, strain } from "./strain";
import { planTrip } from "./trip";

/** Everything that may take a while is worked out here, away from the page. */

export interface CountJob {
  id: number;
  pattern: string;
  flags: string;
  texts: string[];
  /** Steps after which a journey is given up. */
  limit: number;
}

/** One answer for each text, as soon as it is there. */
export interface Count {
  id: number;
  nth: number;
  steps: number;
  arrived: boolean;
  /** True when the limit was reached: there are more steps than that. */
  over: boolean;
  /** Milliseconds it took. */
  took: number;
}

/** Questions with a single answer. */
export type Question = { ask: "examples"; pattern: string; flags: string; seed: number } | { ask: "strain"; pattern: string; flags: string } | { ask: "ideas"; text: string; marks: Mark[] };
export type Answer<Q extends Question> = Q extends { ask: "examples" } ? Examples | null : Q extends { ask: "ideas" } ? Idea[] : Strain | "none" | null;

interface WorkerScope {
  onmessage: ((event: MessageEvent<CountJob | (Question & { id: number })>) => void) | null;
  postMessage(message: typeof HERE | Count | { id: number; answer: Answer<Question> }): void;
}
const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  if ("ask" in data) {
    const answer = data.ask === "examples" ? makeExamples(data.pattern, data.flags, data.seed) : data.ask === "ideas" ? infer(data.text, data.marks) : strain(data.pattern, data.flags);
    return scope.postMessage({ id: data.id, answer });
  }
  const trip = planTrip(data.pattern, data.flags);
  if (!trip.ok || !trip.program) return;
  data.texts.forEach((text, nth) => {
    const began = performance.now();
    const { count, arrival, over } = run(trip.program as NonNullable<typeof trip.program>, text, { limit: data.limit, keep: 0 });
    scope.postMessage({ id: data.id, nth, steps: count, arrived: arrival !== null, over, took: performance.now() - began });
  });
};
scope.postMessage(HERE);
