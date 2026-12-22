import type {
  AlternativeNode,
  AnchorNode,
  BackrefNode,
  CharNode,
  ClassNode,
  DisjunctionNode,
  DotNode,
  ElementNode,
  GroupNode,
  PatternNode,
  QuantifiedNode,
  SetNode,
} from "../regex/ast";
import { walk } from "../regex/ast";

/**
 * A pattern as a railway line. The parser's tree is turned into numbered pieces: stops that take a
 * character, gates that only look, points where the line divides, loops and zones. The stepper runs
 * the pieces and the network draws them, so a step can always be shown at its place on the line.
 */

/** A part of a pattern that takes one character, or repeats what a group has taken. */
export type Mark = CharNode | SetNode | DotNode | ClassNode | BackrefNode;

interface Base {
  /** Position in {@link Line.pieces}. Tracks are named after it. */
  id: number;
  start: number;
  end: number;
  /** The flags that count here: `(?i:…)` changes them inside a group. */
  flags: string;
}
/** Takes characters: a run of literal ones, or one of a kind. */
export interface Stop extends Base {
  type: "stop";
  marks: Mark[];
}
/** Looks at the place between two characters and takes nothing. */
export interface Gate extends Base {
  type: "gate";
  node: AnchorNode;
}
/** Sends a scout ahead (or back) while the train waits. */
export interface Lookout extends Base {
  type: "lookout";
  node: GroupNode;
  behind: boolean;
  negative: boolean;
  body: Piece;
}
export interface Row extends Base {
  type: "row";
  items: Piece[];
}
/** The line divides: one way for each alternative. */
export interface Points extends Base {
  type: "points";
  ways: Piece[];
}
export interface Loop extends Base {
  type: "loop";
  node: QuantifiedNode;
  min: number;
  max: number;
  greedy: boolean;
  body: Piece;
  /** Capture groups inside, which are forgotten at the start of each round: from the first to before the last. */
  groups: [from: number, to: number];
}
/** A capture group, or a group that changes flags. */
export interface Zone extends Base {
  type: "zone";
  node: GroupNode;
  body: Piece;
}
export type Piece = Stop | Gate | Lookout | Row | Points | Loop | Zone;

export interface Line {
  root: Piece;
  pieces: Piece[];
  pattern: string;
  flags: string;
  /** Number of capture groups, and their names. */
  names: (string | undefined)[];
  /** What the step view cannot run. Empty when it covers all of the pattern. */
  gaps: Gap[];
}

export type Gap = "strings" | "half" | "long";

/** More pieces than this are neither readable as a line nor quick to draw. */
export const MOST_PIECES = 1200;
/** `\p{…}` names that stand for sequences of several characters. */
const SEQUENCES = /^(?:Basic_Emoji|Emoji_Keycap_Sequence|RGI_\w+)$/;

class Builder {
  readonly pieces: Piece[] = [];
  readonly gaps = new Set<Gap>();
  private groups = 0;

  constructor(private readonly unicode: boolean) {}

  private add<P extends Piece>(piece: Omit<P, "id">): P {
    const whole = { ...piece, id: this.pieces.length } as P;
    this.pieces.push(whole);
    return whole;
  }

  body(node: DisjunctionNode | AlternativeNode, flags: string): Piece {
    if (node.type === "alternative") return this.row(node, flags);
    const ways = node.alternatives.map((way) => this.row(way, flags));
    return this.add<Points>({ type: "points", start: node.start, end: node.end, flags, ways });
  }

  /** Neighbouring characters share one stop, as people read them as one word. */
  private row(node: AlternativeNode, flags: string): Piece {
    const items: Piece[] = [];
    let run: CharNode[] = [];
    const flush = () => {
      if (run.length) items.push(this.stop(run, flags));
      run = [];
    };
    for (const element of node.elements) {
      if (element.type === "char" && run.length < 16) run.push(element);
      else {
        flush();
        if (element.type === "char") run.push(element);
        else items.push(this.element(element, flags));
      }
    }
    flush();
    if (items.length === 1) return items[0];
    return this.add<Row>({ type: "row", start: node.start, end: node.end, flags, items });
  }

  private stop(marks: Mark[], flags: string): Stop {
    for (const mark of marks) {
      if (mark.type !== "class" && mark.type !== "set") continue;
      walk(mark, (node) => {
        if (node.type === "class-string" && node.strings.some((text) => [...text].length !== 1)) this.gaps.add("strings");
        if (node.type === "set" && node.kind === "property" && SEQUENCES.test(node.property ?? "")) this.gaps.add("strings");
      });
    }
    return this.add<Stop>({ type: "stop", start: marks[0].start, end: marks[marks.length - 1].end, flags, marks });
  }

  private element(node: ElementNode, flags: string): Piece {
    switch (node.type) {
      case "quantified": {
        // Without the u flag an emoji is two halves, and the repeat only counts for the second one.
        if (node.element.type === "char" && node.element.value > 0xffff && !this.unicode) this.gaps.add("half");
        const from = this.groups;
        const body = this.element(node.element, flags);
        return this.add<Loop>({ type: "loop", start: node.start, end: node.end, flags, node, min: node.min, max: node.max, greedy: node.greedy, body, groups: [from, this.groups] });
      }
      case "anchor":
        return this.add<Gate>({ type: "gate", start: node.start, end: node.end, flags, node });
      case "group":
        return this.group(node, flags);
      default:
        return this.stop([node], flags);
    }
  }

  private group(node: GroupNode, flags: string): Piece {
    const span = { start: node.start, end: node.end, flags, node };
    if (node.kind === "capturing") {
      this.groups += 1;
      return this.add<Zone>({ type: "zone", ...span, body: this.body(node.body, flags) });
    }
    if (node.kind === "non-capturing") {
      if (!node.modifiers) return this.body(node.body, flags);
      const { add, remove } = node.modifiers;
      const inside = [...new Set(flags + add)].filter((flag) => !remove.includes(flag)).join("");
      return this.add<Zone>({ type: "zone", ...span, body: this.body(node.body, inside) });
    }
    const behind = node.kind.endsWith("lookbehind");
    return this.add<Lookout>({ type: "lookout", ...span, behind, negative: node.kind.startsWith("negative"), body: this.body(node.body, flags) });
  }
}

/** Turns a parsed pattern into the pieces of a line. */
export function buildLine(ast: PatternNode, pattern: string, flags: string): Line {
  const builder = new Builder(/[uv]/.test(flags));
  const root = builder.body(ast.body, flags);
  if (builder.pieces.length > MOST_PIECES) builder.gaps.add("long");
  return { root, pieces: builder.pieces, pattern, flags, names: ast.groups.map((group) => group.name), gaps: [...builder.gaps] };
}

/** The piece that best stands for a place in the pattern: the smallest one around it. */
export function pieceAt(line: Line, start: number, end = start + 1): Piece | undefined {
  let best: Piece | undefined;
  for (const piece of line.pieces) {
    if (piece.start > start || piece.end < end || piece.type === "row") continue;
    if (!best || piece.end - piece.start < best.end - best.start) best = piece;
  }
  return best;
}
