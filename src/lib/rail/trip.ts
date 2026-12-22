import { plural, t } from "../../i18n";
import { cleanNativeMessage, tryParse } from "../regex/parser";
import { buildLine, type Line } from "./line";
import { gateName, markName, sign } from "./names";
import { compile, type Journey, type Program, type Step } from "./stepper";

/** A pattern made ready to run, or what is wrong with it. */
export type Trip = { ok: true; line: Line; /** Missing when the step view does not cover the pattern. */ program: Program | null } | { ok: false; message: string; index: number; end: number };

export function planTrip(pattern: string, flags: string): Trip {
  const parsed = tryParse(pattern, flags);
  if (!parsed.ok) return { ok: false, message: parsed.message, index: parsed.index, end: parsed.end };
  const line = buildLine(parsed.ast, pattern, flags);
  try {
    return { ok: true, line, program: line.gaps.length ? null : compile(line) };
  } catch (error) {
    // Only the browser knows every name that \p{…} may have.
    return { ok: false, message: cleanNativeMessage(error instanceof Error ? error.message : String(error)), index: 0, end: pattern.length };
  }
}

/** Where a journey ends when it is shown step by step: one place more than it has steps. */
export const lastOf = (journey: Journey): number => journey.steps.length;

/** What the text looks like at a step: from where to where it is on the train, and what is being asked. */
export interface Scene {
  /** Start of this departure. Everything before it has been left behind. */
  from: number;
  /** The train carries the text up to here. */
  to: number;
  /** The characters the stop asks for, as a range. Empty at a gate. */
  asked: [from: number, to: number] | null;
  fits: boolean;
  scouting: boolean;
  state: "ready" | "running" | "arrived" | "stopped";
}

export function sceneAt(journey: Journey, text: string, at: number): Scene {
  const { steps, arrival } = journey;
  if (at < 0 || (!steps.length && !arrival)) return { from: steps[0]?.from ?? 0, to: steps[0]?.from ?? 0, asked: null, fits: true, scouting: false, state: "ready" };
  if (at >= steps.length) {
    if (arrival) return { from: arrival.index, to: arrival.end, asked: null, fits: true, scouting: false, state: "arrived" };
    const last = steps[steps.length - 1];
    return { from: last.from, to: last.from, asked: null, fits: false, scouting: false, state: "stopped" };
  }
  const step = steps[at];
  const fits = step.to >= 0;
  const next = nextCharacter(text, step.pos);
  const asked: Scene["asked"] = fits ? (step.to === step.pos ? null : [Math.min(step.pos, step.to), Math.max(step.pos, step.to)]) : step.pos < text.length ? [step.pos, next] : null;
  // A scout takes nothing: the train still holds what it had when it came to the gate.
  const held = step.scout ? heldAt(steps, at) : fits ? step.to : step.pos;
  return { from: step.from, to: held, asked, fits, scouting: Boolean(step.scout), state: "running" };
}

function nextCharacter(text: string, pos: number): number {
  const code = text.codePointAt(pos);
  return pos + (code !== undefined && code > 0xffff ? 2 : 1);
}

/** Place in the text at which the train waits while scouts are out. The first step of a scout starts there. */
function heldAt(steps: readonly Step[], at: number): number {
  const outer = (step: Step) => {
    let scout = step.scout;
    while (scout?.before) scout = scout.before;
    return scout;
  };
  const mine = outer(steps[at]);
  let first = at;
  while (first > 0 && steps[first - 1].scout && outer(steps[first - 1])?.route === mine?.route) first -= 1;
  return steps[first].pos;
}

const short = (text: string, most = 32) => {
  const signs = [...text].map((char) => (char.codePointAt(0) as number) < 33 ? sign(char.codePointAt(0) as number) : char);
  return signs.length > most ? `${signs.slice(0, most).join("")}…` : signs.join("");
};

/** What happens at a step, in words: first what was tried, then what follows from it. */
export function tell(line: Line, journey: Journey, text: string, at: number): { tone: "ready" | "fit" | "miss" | "arrived" | "stopped"; now: string; then: string } {
  const { steps, arrival, count, over } = journey;
  if (at < 0) return { tone: "ready", now: t("Ready to depart."), then: "" };
  if (at >= steps.length) {
    if (arrival) {
      const match = short(text.slice(arrival.index, arrival.end));
      return {
        tone: "arrived",
        now: plural(count, "Arrived after {count} step.", "Arrived after {count} steps."),
        then: match ? t("“{match}” matches.", { match }) : t("The match is empty: the pattern is content with nothing."),
      };
    }
    if (over) return { tone: "stopped", now: plural(steps.length, "These were the first {count} step.", "These were the first {count} steps."), then: t("The journey goes on for longer than can be shown.") };
    return { tone: "stopped", now: plural(count, "Stopped after {count} step.", "Stopped after {count} steps."), then: t("Nothing in this text matches.") };
  }
  const step = steps[at];
  const piece = line.pieces[step.at];
  const fits = step.to >= 0;
  let now: string;
  if (piece.type === "gate") now = t(fits ? "This is the place: {place}." : "Not the place: {place}.", { place: gateName(piece) });
  else {
    const mark = piece.type === "stop" ? piece.marks[step.mark] : undefined;
    const stop = mark ? markName(mark, piece.flags) : "";
    if (fits && step.to === step.pos) now = t("Nothing to repeat for “{stop}” yet.", { stop });
    else if (fits) now = t("“{char}” fits “{stop}”.", { char: short(text.slice(Math.min(step.pos, step.to), Math.max(step.pos, step.to))), stop });
    else {
      // A scout that looks back asks for the character behind it.
      const code = piece.type === "stop" && isBack(step) ? text.codePointAt(step.pos - 1) : text.codePointAt(step.pos);
      now = code === undefined ? t("The text ends here, but “{stop}” needs a character.", { stop }) : t("“{char}” does not fit “{stop}”.", { char: short(String.fromCodePoint(code)), stop });
    }
  }
  if (step.scout) return { tone: fits ? "fit" : "miss", now, then: t(isBack(step) ? "This is only a look back: the train waits." : "This is only a look ahead: the train waits.") };
  if (fits) return { tone: "fit", now, then: "" };
  const next = steps[at + 1];
  if (next ? next.from === step.from : arrival?.back) return { tone: "miss", now, then: t("The train backs up and tries another way.") };
  if (next) return { tone: "miss", now, then: t("No other way is left. It starts again one character later.") };
  return { tone: "miss", now, then: over ? "" : t("No other way is left.") };
}

const isBack = (step: Step): boolean => step.scout !== null && Boolean(step.route?.back);

/** Tries at each piece up to and with this step. */
export function heatAt(line: Line, journey: Journey, at: number): number[] {
  if (at >= journey.steps.length) return journey.tries;
  const heat = new Array<number>(line.pieces.length).fill(0);
  for (let i = 0; i <= at; i++) heat[journey.steps[i].at] += 1;
  return heat;
}
