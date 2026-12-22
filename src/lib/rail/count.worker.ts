import { run } from "./stepper";
import { planTrip } from "./trip";

/** Counts the steps of long journeys away from the page. */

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

interface WorkerScope {
  onmessage: ((event: MessageEvent<CountJob>) => void) | null;
  postMessage(message: Count): void;
}
const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  const trip = planTrip(data.pattern, data.flags);
  if (!trip.ok || !trip.program) return;
  data.texts.forEach((text, nth) => {
    const began = performance.now();
    const { count, arrival, over } = run(trip.program as NonNullable<typeof trip.program>, text, { limit: data.limit, keep: 0 });
    scope.postMessage({ id: data.id, nth, steps: count, arrived: arrival !== null, over, took: performance.now() - began });
  });
};
