import type { CharNode } from "../regex/ast";
import type { Gate, Line, Mark, Piece } from "./line";

/**
 * A matcher that shows its work. It follows the rules of ECMAScript regular expressions: take the
 * first way that is open, remember the others, and back up to the last one when nothing fits.
 * One step is one try of one character, or of one place, at a stop on the line.
 */

/** The way a train has come, as a chain back to where it set off. Two routes share their first part. */
export interface Route {
  track: string;
  /** True when the track is travelled against its direction, which happens inside a lookbehind. */
  back: boolean;
  before: Route | null;
  /** Number of tracks up to here. */
  length: number;
}

/** A lookahead or lookbehind that is being checked while the train waits at its gate. */
export interface Scout {
  /** The piece that sent it. */
  at: number;
  /** How the train came to the gate. */
  route: Route | null;
  /** The scout that sent this one. */
  before: Scout | null;
}

export interface Step {
  /** The stop or gate. */
  at: number;
  /** Which of its characters. */
  mark: number;
  /** Place in the text before the step. */
  pos: number;
  /** Place after it, or -1 when it did not fit. */
  to: number;
  /** Where in the text this departure began. */
  from: number;
  route: Route | null;
  scout: Scout | null;
  /** Start and end of each group so far, -1 where there is none. */
  caps: readonly number[];
  /** True when the train had to back up to get here. */
  back: boolean;
  /** Points passed that still have another way to try. */
  open: number;
}

export interface Arrival {
  index: number;
  end: number;
  caps: readonly number[];
  route: Route | null;
  back: boolean;
}

export interface Journey {
  /** The first steps, as many as were asked for. */
  steps: Step[];
  /** All steps, also those that were not kept. */
  count: number;
  /** How often the train had to back up. */
  backs: number;
  /** Tries for each piece. */
  tries: number[];
  /** Null when nothing matched. */
  arrival: Arrival | null;
  /** True when the limit was reached first: the result is then not known. */
  over: boolean;
}

type Take = (text: string, pos: number, caps: readonly number[]) => number;

type Op =
  | { do: "try"; at: number; mark: number; take: Take }
  | { do: "track"; track: string; back: boolean }
  | { do: "choose"; ways: { to: number; track: string }[]; back: boolean }
  | { do: "go"; to: number }
  | { do: "open" }
  | { do: "close"; group: number }
  | { do: "enter" }
  | { do: "round"; min: number; max: number; greedy: boolean; body: number; next: number; groups: [number, number]; names: Rounds; back: boolean }
  | { do: "scout"; at: number; negative: boolean; body: number }
  | { do: "arrive" };
interface Rounds {
  first: string;
  again: string;
  leave: string;
  skip: string;
}

export interface Program {
  ops: Op[];
  line: Line;
  unicode: boolean;
}

/** Groups that are open and loops that are running, the innermost first. */
interface Frame {
  count: number;
  at: number;
  before: Frame | null;
}
interface State {
  pc: number;
  pos: number;
  caps: readonly number[];
  frames: Frame | null;
  route: Route | null;
}

const isHigh = (unit: number) => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number) => unit >= 0xdc00 && unit <= 0xdfff;
const isLineEnd = (unit: number) => unit === 10 || unit === 13 || unit === 0x2028 || unit === 0x2029;

/** The character in front of the train, or behind it, as [value, new place]. */
function reader(unicode: boolean, behind: boolean): (text: string, pos: number) => [value: number, to: number] | null {
  if (!unicode) return behind ? (text, pos) => (pos > 0 ? [text.charCodeAt(pos - 1), pos - 1] : null) : (text, pos) => (pos < text.length ? [text.charCodeAt(pos), pos + 1] : null);
  if (!behind)
    return (text, pos) => {
      const value = text.codePointAt(pos);
      return value === undefined ? null : [value, pos + (value > 0xffff ? 2 : 1)];
    };
  return (text, pos) => {
    if (pos <= 0) return null;
    const last = text.charCodeAt(pos - 1);
    if (isLow(last) && pos > 1 && isHigh(text.charCodeAt(pos - 2))) return [text.codePointAt(pos - 2) as number, pos - 2];
    return [last, pos - 1];
  };
}

const spelled = (value: number, unicode: boolean) => (unicode ? `\\u{${value.toString(16)}}` : [...String.fromCodePoint(value)].flatMap((sign) => Array.from({ length: sign.length }, (_, i) => `\\u${sign.charCodeAt(i).toString(16).padStart(4, "0")}`)).join(""));

/**
 * Whether one character belongs to a class. The browser answers that, so letters, scripts and upper
 * and lower case are exactly its own; the answers are kept, as a run asks the same thing many times.
 */
export function member(source: string, flags: string, unicode: boolean): (value: number) => boolean {
  const known = new Map<number, boolean>();
  const test = new RegExp(`^(?:${source})$`, flags.replace(/[^isuv]/g, ""));
  return (value) => {
    let answer = known.get(value);
    if (answer === undefined) {
      answer = test.test(unicode ? String.fromCodePoint(value) : String.fromCharCode(value));
      known.set(value, answer);
    }
    return answer;
  };
}

function takeChar(node: CharNode, flags: string, unicode: boolean, behind: boolean): Take {
  const read = reader(unicode, behind);
  if (!unicode && node.value > 0xffff) {
    const word = String.fromCodePoint(node.value);
    if (behind) return (text, pos) => (pos >= 2 && text.startsWith(word, pos - 2) ? pos - 2 : -1);
    return (text, pos) => (text.startsWith(word, pos) ? pos + 2 : -1);
  }
  if (!flags.includes("i")) {
    return (text, pos) => {
      const next = read(text, pos);
      return next && next[0] === node.value ? next[1] : -1;
    };
  }
  const same = member(spelled(node.value, unicode), flags, unicode);
  return (text, pos) => {
    const next = read(text, pos);
    return next && same(next[0]) ? next[1] : -1;
  };
}

function takeSame(groups: number[], flags: string, unicode: boolean, behind: boolean): Take {
  const fold = flags.includes("i");
  const pairs = new Map<string, boolean>();
  const equal = (a: string, b: string) => {
    if (a === b) return true;
    if (!fold) return false;
    const key = `${a}\n${b}`;
    let answer = pairs.get(key);
    if (answer === undefined) {
      const signs = unicode ? [...a].map((sign) => spelled(sign.codePointAt(0) as number, true)).join("") : Array.from({ length: a.length }, (_, i) => spelled(a.charCodeAt(i), false)).join("");
      answer = new RegExp(`^${signs}$`, flags.replace(/[^iuv]/g, "")).test(b);
      pairs.set(key, answer);
    }
    return answer;
  };
  return (text, pos, caps) => {
    // With one name in several alternatives, the group that took part counts.
    const group = groups.find((one) => caps[2 * one] >= 0);
    if (group === undefined) return pos;
    const word = text.slice(caps[2 * group], caps[2 * group + 1]);
    if (behind) return pos >= word.length && equal(word, text.slice(pos - word.length, pos)) ? pos - word.length : -1;
    return equal(word, text.slice(pos, pos + word.length)) ? pos + word.length : -1;
  };
}

function takeGate(piece: Gate): Take {
  const lines = piece.flags.includes("m");
  const { kind } = piece.node;
  if (kind === "start") return (text, pos) => (pos === 0 || (lines && isLineEnd(text.charCodeAt(pos - 1))) ? pos : -1);
  if (kind === "end") return (text, pos) => (pos === text.length || (lines && isLineEnd(text.charCodeAt(pos))) ? pos : -1);
  // With i and u together, two more signs count as word characters; the browser knows which.
  const both = piece.flags.includes("i") && /[uv]/.test(piece.flags);
  const word = member("\\w", both ? piece.flags : "", false);
  const edge = (text: string, pos: number) => {
    const left = pos > 0 && word(text.charCodeAt(pos - 1));
    const right = pos < text.length && word(text.charCodeAt(pos));
    return left !== right;
  };
  const wanted = kind === "word-boundary";
  return (text, pos) => (edge(text, pos) === wanted ? pos : -1);
}

/** Writes the program that runs a line. */
export function compile(line: Line): Program {
  const ops: Op[] = [];
  const unicode = /[uv]/.test(line.flags);

  const takeMark = (mark: Mark, flags: string, behind: boolean): Take => {
    if (mark.type === "char") return takeChar(mark, flags, unicode, behind);
    if (mark.type === "backref") {
      const { ref } = mark;
      const groups = typeof ref === "number" ? [ref - 1] : line.names.flatMap((name, group) => (name === ref ? [group] : []));
      return takeSame(groups, flags, unicode, behind);
    }
    const read = reader(unicode, behind);
    const inside = member(line.pattern.slice(mark.start, mark.end), flags, unicode);
    return (text, pos) => {
      const next = read(text, pos);
      return next && inside(next[0]) ? next[1] : -1;
    };
  };

  const track = (name: string, back: boolean) => ops.push({ do: "track", track: name, back });
  /** The way into a piece and out of it, swapped where the scout walks backwards. */
  const sides = (id: number, back: boolean, inside: () => void) => {
    track(`${id}.${back ? "out" : "in"}`, back);
    inside();
    track(`${id}.${back ? "in" : "out"}`, back);
  };

  const write = (piece: Piece, back: boolean): void => {
    const { id } = piece;
    switch (piece.type) {
      case "stop":
        sides(id, back, () => {
          const marks = piece.marks.map((mark, index) => ({ mark, index }));
          if (back) marks.reverse();
          for (const { mark, index } of marks) ops.push({ do: "try", at: id, mark: index, take: takeMark(mark, piece.flags, back) });
        });
        break;
      case "gate":
        sides(id, back, () => ops.push({ do: "try", at: id, mark: 0, take: takeGate(piece) }));
        break;
      case "row": {
        // A long row is broken into several lines: then there is a track before the first piece, one to each
        // new line with the number of the piece before it, and one back up to where the row ends.
        const { items } = piece;
        if (!items.length) track(`${id}.empty`, back);
        else track(`${id}.${back ? "rise" : "lead"}`, back);
        for (let nth = 0; nth < items.length; nth++) {
          const index = back ? items.length - 1 - nth : nth;
          if (nth) track(`${id}.turn${back ? index : index - 1}`, back);
          write(items[index], back);
        }
        if (items.length) track(`${id}.${back ? "lead" : "rise"}`, back);
        break;
      }
      case "points": {
        const choose: Extract<Op, { do: "choose" }> = { do: "choose", ways: [], back };
        const goes: Extract<Op, { do: "go" }>[] = [];
        ops.push(choose);
        piece.ways.forEach((way, index) => {
          choose.ways.push({ to: ops.length, track: `${id}.${back ? "out" : "in"}${index}` });
          write(way, back);
          track(`${id}.${back ? "in" : "out"}${index}`, back);
          const go: Extract<Op, { do: "go" }> = { do: "go", to: 0 };
          goes.push(go);
          ops.push(go);
        });
        for (const go of goes) go.to = ops.length;
        break;
      }
      case "loop": {
        ops.push({ do: "enter" });
        const names = { first: `${id}.${back ? "out" : "in"}`, again: `${id}.again`, leave: `${id}.${back ? "in" : "out"}`, skip: `${id}.skip` };
        const at = ops.length;
        const round: Extract<Op, { do: "round" }> = { do: "round", min: piece.min, max: piece.max, greedy: piece.greedy, body: at + 1, next: 0, groups: piece.groups, names, back };
        ops.push(round);
        write(piece.body, back);
        ops.push({ do: "go", to: at });
        round.next = ops.length;
        break;
      }
      case "zone": {
        const group = piece.node.number;
        sides(id, back, () => {
          if (group === undefined) return write(piece.body, back);
          ops.push({ do: "open" });
          write(piece.body, back);
          ops.push({ do: "close", group: group - 1 });
        });
        break;
      }
      case "lookout":
        sides(id, back, () => {
          const scout: Extract<Op, { do: "scout" }> = { do: "scout", at: id, negative: piece.negative, body: ops.length + 2 };
          const go: Extract<Op, { do: "go" }> = { do: "go", to: 0 };
          ops.push(scout, go);
          track(`${id}.${piece.behind ? "to" : "from"}`, piece.behind);
          write(piece.body, piece.behind);
          track(`${id}.${piece.behind ? "from" : "to"}`, piece.behind);
          ops.push({ do: "arrive" });
          go.to = ops.length;
        });
        break;
    }
  };
  write(line.root, false);
  ops.push({ do: "arrive" });
  return { ops, line, unicode };
}

/** Thrown inside a run when it has taken as many steps as it may. */
class Over extends Error {}

export interface RunOptions {
  /** Place in the text of the first departure. */
  from?: number;
  /** Stop after this many steps. */
  limit?: number;
  /** Keep this many steps, with their routes. */
  keep?: number;
}

/** Runs a pattern through a text until it arrives, or until there is nowhere left to depart from. */
export function run(program: Program, text: string, { from = 0, limit = 5000, keep = limit }: RunOptions = {}): Journey {
  const { ops, line, unicode } = program;
  const steps: Step[] = [];
  const tries = new Array<number>(line.pieces.length).fill(0);
  const none: readonly number[] = new Array<number>(2 * line.names.length).fill(-1);
  const drawn = keep > 0;
  let count = 0;
  let backs = 0;
  /** Rounds that take nothing are not steps, but `(?:){999999999}` must come to an end too. */
  let moves = 0;
  const mostMoves = 40 * limit + 20_000;
  let departure = from;
  /** True from the moment the train backs up until it tries something again. */
  let back = false;

  const extend = (route: Route | null, track: string, reversed: boolean): Route | null => (drawn ? { track, back: reversed, before: route, length: (route?.length ?? 0) + 1 } : null);

  const travel = (start: State, scout: Scout | null): State | null => {
    const waiting: State[] = [];
    let { pc, pos, caps, frames, route } = start;
    /** Back to the last points with another way. False when there are none left. */
    const retreat = (): boolean => {
      const other = waiting.pop();
      if (!other) return false;
      ({ pc, pos, caps, frames, route } = other);
      back = true;
      return true;
    };
    for (;;) {
      const op = ops[pc];
      moves += 1;
      if (moves > mostMoves) throw new Over();
      switch (op.do) {
        case "try": {
          if (count >= limit) throw new Over();
          count += 1;
          tries[op.at] += 1;
          const to = op.take(text, pos, caps);
          if (back) backs += 1;
          if (steps.length < keep) steps.push({ at: op.at, mark: op.mark, pos, to, from: departure, route, scout, caps, back, open: waiting.length });
          back = false;
          if (to < 0) {
            if (!retreat()) return null;
          } else {
            pos = to;
            pc += 1;
          }
          break;
        }
        case "track":
          route = extend(route, op.track, op.back);
          pc += 1;
          break;
        case "choose": {
          for (let way = op.ways.length - 1; way > 0; way--) waiting.push({ pc: op.ways[way].to, pos, caps, frames, route: extend(route, op.ways[way].track, op.back) });
          route = extend(route, op.ways[0].track, op.back);
          pc = op.ways[0].to;
          break;
        }
        case "go":
          pc = op.to;
          break;
        case "open":
          frames = { count: 0, at: pos, before: frames };
          pc += 1;
          break;
        case "close": {
          const began = frames as Frame;
          const changed = caps.slice();
          changed[2 * op.group] = Math.min(began.at, pos);
          changed[2 * op.group + 1] = Math.max(began.at, pos);
          caps = changed;
          frames = began.before;
          pc += 1;
          break;
        }
        case "enter":
          frames = { count: 0, at: -1, before: frames };
          pc += 1;
          break;
        case "round": {
          const rounds = frames as Frame;
          // A round that was not needed and took nothing would go on for ever.
          if (rounds.count > op.min && rounds.at === pos) {
            if (!retreat()) return null;
            break;
          }
          const leave = (): State => ({ pc: op.next, pos, caps, frames: rounds.before, route: extend(route, rounds.count ? op.names.leave : op.names.skip, op.back) });
          const again = (): State => {
            let kept = caps;
            for (let group = op.groups[0]; group < op.groups[1]; group++) {
              if (kept[2 * group] < 0) continue;
              if (kept === caps) kept = caps.slice();
              (kept as number[])[2 * group] = -1;
              (kept as number[])[2 * group + 1] = -1;
            }
            return { pc: op.body, pos, caps: kept, frames: { count: rounds.count + 1, at: pos, before: rounds.before }, route: extend(route, rounds.count ? op.names.again : op.names.first, op.back) };
          };
          let next: State;
          if (rounds.count < op.min) next = again();
          else if (rounds.count >= op.max) next = leave();
          else {
            waiting.push(op.greedy ? leave() : again());
            next = op.greedy ? again() : leave();
          }
          ({ pc, pos, caps, frames, route } = next);
          break;
        }
        case "scout": {
          const found = travel({ pc: op.body, pos, caps, frames: null, route: null }, { at: op.at, route, before: scout });
          if ((found !== null) === op.negative) {
            if (!retreat()) return null;
          } else {
            if (found && !op.negative) caps = found.caps;
            pc += 1;
          }
          break;
        }
        case "arrive":
          return { pc, pos, caps, frames, route };
      }
    }
  };

  const journey = (arrival: Arrival | null, over: boolean): Journey => ({ steps, count, backs, tries, arrival, over });
  try {
    for (;;) {
      back = false;
      const end = travel({ pc: 0, pos: departure, caps: none, frames: null, route: null }, null);
      if (end) {
        if (back) backs += 1;
        return journey({ index: departure, end: end.pos, caps: end.caps, route: end.route, back }, false);
      }
      if (line.flags.includes("y") || departure >= text.length) return journey(null, false);
      departure += unicode && isHigh(text.charCodeAt(departure)) && isLow(text.charCodeAt(departure + 1)) ? 2 : 1;
    }
  } catch (error) {
    if (error instanceof Over) return journey(null, true);
    throw error;
  }
}

/** Where two routes part: the points a train has to back up to when it changes from one to the other. */
export function parting(a: Route | null, b: Route | null): Route | null {
  while (a !== b) {
    if ((a?.length ?? 0) >= (b?.length ?? 0)) a = a?.before ?? null;
    else b = b?.before ?? null;
  }
  return a;
}
