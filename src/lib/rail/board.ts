import { LIBRARY, type LibraryEntry } from "../regex/library";
import { along, miniature, type Miniature, surveyMiniature } from "./miniature";
import type { Network, Point } from "./network";
import { type Program, run } from "./stepper";
import { planTrip } from "./trip";

/** Lines wider than this go on in a second row on small screens. */
const SHORT = 560;
/** No pattern of the library needs more steps for a text of a few hundred characters, but one never knows. */
const MOST = 5000;

/** A pattern of the library with its line, ready to take a text. */
export interface Departure {
  entry: LibraryEntry;
  program: Program;
  /** One drawing, or a long and a short one where the line is wider than a phone. */
  views: { network: Network; drawing: Miniature }[];
}

/** What the panel shows of a line. Plain data, so that the page can be built with it. */
export interface Panel {
  id: string;
  title: string;
  /** How much of the text the pattern takes. "over" means that it gave up counting. */
  takes: "all" | "part" | "nothing" | "over";
  match: string;
  steps: number;
  /** Where the train went: to its destination, or to the stop where it got furthest. */
  views: { drawing: Miniature; route: { group: number; path: string }[]; red: Point | null }[];
}

/** Patterns of the library, drawn for a panel, in the given order. */
export function departures(ids: readonly string[] = LIBRARY.map((entry) => entry.id)): Departure[] {
  return ids.flatMap((id) => {
    const entry = LIBRARY.find((one) => one.id === id);
    const trip = entry ? planTrip(entry.pattern, entry.flags) : null;
    if (!entry || !trip?.ok || !trip.program) return [];
    const { line, program } = trip;
    const long = surveyMiniature(line);
    const networks = long.width > SHORT ? [long, surveyMiniature(line, SHORT)] : [long];
    return [{ entry, program, views: networks.map((network) => ({ network, drawing: miniature(network) })) }];
  });
}

/** Sends a text along one of the lines. */
export function tryOn({ entry, program, views }: Departure, text: string): Panel {
  const journey = run(program, text, { limit: MOST });
  const { arrival, count: steps } = journey;
  const base = { id: entry.id, title: entry.title, steps };
  if (arrival) {
    const match = text.slice(arrival.index, arrival.end);
    return { ...base, takes: match === text ? "all" : "part", match, views: views.map(({ network, drawing }) => ({ drawing, route: along(network, arrival.route, true), red: null })) };
  }
  // The stop that was reached with the most of the text on board. Scouts do not carry anything.
  let best = journey.steps[0];
  for (const step of journey.steps) if (!step.scout && step.to === -1 && (best.scout || best.to !== -1 || step.pos - step.from > best.pos - best.from)) best = step;
  return {
    ...base,
    takes: journey.over ? "over" : "nothing",
    match: "",
    views: views.map(({ network, drawing }) => {
      const plate = best && !best.scout ? network.plates.find(({ piece }) => piece === best.at) : undefined;
      return { drawing, route: plate ? along(network, best.route) : [], red: plate ? ([plate.x, plate.y] as const) : null };
    }),
  };
}

export const tryAll = (lines: readonly Departure[], text: string): Panel[] => lines.map((line) => tryOn(line, text));
