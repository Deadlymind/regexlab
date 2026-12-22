import { walk } from "../regex/ast";
import type { Line, Mark, Piece } from "./line";
import { type Journey, member, type Route, run } from "./stepper";
import { planTrip } from "./trip";

/**
 * Texts that a pattern matches, and texts that it nearly matches. They are made by travelling along the
 * line and choosing a way, a number of rounds and a character at every turn. Then the browser's own
 * engine decides which of them count: nothing is shown that it has not agreed to.
 */

/** A source of chance that gives the same row for the same seed. */
export function chance(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const vowels = "aeiou";
const letters = "bcdfghklmnprstvwzjqxy";
/** Characters to choose from, the most likely ones first. Classes add the ones they name. */
const everything = [...`${vowels}${letters}${(vowels + letters).toUpperCase()}0123456789 .-_,:;/@#+*=!?&%$'"()[]{}<>|\\^~\`\t\n\réüßñçøαβωждя日本語한ع`, "😀", "€", "–"];
const LONGEST = 240;

interface Choice {
  vowels: string[];
  letters: string[];
  capitals: string[];
  digits: string[];
  others: string[];
}

function choicesOf(line: Line, mark: Exclude<Mark, { type: "char" | "backref" }>, flags: string): Choice {
  const unicode = /[uv]/.test(line.flags);
  const inside = member(line.pattern.slice(mark.start, mark.end), flags, unicode);
  const named: string[] = [];
  if (mark.type === "class") {
    walk(mark, (node) => {
      if (node.type === "char") named.push(String.fromCodePoint(node.value));
      if (node.type === "range") for (let nth = 0; nth <= 8; nth++) named.push(String.fromCodePoint(Math.round(node.from.value + ((node.to.value - node.from.value) * nth) / 8)));
    });
  }
  const fits = [...new Set([...everything, ...named])].filter((char) => {
    const value = char.codePointAt(0) as number;
    // Without the u flag, half an emoji may fit. Nobody wants to see that.
    if ((value > 0xffff && !unicode) || (value >= 0xd800 && value <= 0xdfff)) return false;
    return inside(value);
  });
  const choice: Choice = { vowels: [], letters: [], capitals: [], digits: [], others: [] };
  for (const char of fits) (vowels.includes(char) ? choice.vowels : letters.includes(char) ? choice.letters : /[A-Z]/.test(char) ? choice.capitals : /\d/.test(char) ? choice.digits : choice.others).push(char);
  return choice;
}

export class Maker {
  private out = "";
  private caps: (string | undefined)[] = [];
  /** Characters that a look ahead asks for: the stops that take nearly anything should bring them. */
  private wishes: string[] = [];

  constructor(
    private readonly line: Line,
    private readonly random: () => number,
    private readonly known: Map<Mark, Choice> = new Map(),
  ) {}

  /** One text, or null when it became too long. */
  make(piece: Piece = this.line.root, start = ""): string | null {
    this.out = start;
    this.travel(piece, true);
    return this.out.length > LONGEST ? null : this.out;
  }

  /** A text that brings a train just before `goal`: each loop on the way is taken once, all others as rarely as they allow. */
  reach(goal: Piece): string | null {
    const around = (piece: Piece) => piece.start <= goal.start && piece.end >= goal.end;
    const go = (piece: Piece): boolean => {
      if (piece === goal) return true;
      switch (piece.type) {
        case "row":
          return piece.items.some(go);
        case "points":
          return go(piece.ways.find(around) ?? piece.ways[0]);
        case "loop":
          if (around(piece)) return go(piece.body);
          for (let nth = 0; nth < piece.min && this.out.length <= LONGEST; nth++) go(piece.body);
          return false;
        case "zone": {
          const from = this.out.length;
          const there = go(piece.body);
          if (!there && piece.node.number !== undefined) this.caps[piece.node.number - 1] = this.out.slice(from);
          return there;
        }
        default:
          this.travel(piece, false);
          return false;
      }
    };
    this.out = "";
    return go(this.line.root) && this.out.length <= LONGEST ? this.out : null;
  }

  private one<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  private character(mark: Mark, flags: string): string {
    if (mark.type === "char") return String.fromCodePoint(mark.value);
    if (mark.type === "backref") {
      const { ref } = mark;
      if (typeof ref === "number") return this.caps[ref - 1] ?? "";
      return this.line.names.flatMap((name, group) => (name === ref && this.caps[group] !== undefined ? [this.caps[group]] : []))[0] ?? "";
    }
    let choice = this.known.get(mark);
    if (!choice) {
      choice = choicesOf(this.line, mark, flags);
      this.known.set(mark, choice);
    }
    const { digits, capitals, others } = choice;
    if (this.wishes.length && this.random() < 0.4) {
      const wish = this.one(this.wishes);
      if (Object.values(choice).some((list) => list.includes(wish))) return wish;
    }
    // White space is nearly always a plain space.
    if (others[0] === " " && !choice.vowels.length && !digits.length && this.random() < 0.85) return " ";
    const small = choice.vowels.length + choice.letters.length;
    const roll = this.random();
    // Mostly letters and digits, now and then something that only just belongs.
    if (others.length && (roll > 0.94 || !(small + digits.length + capitals.length))) return this.one(others.slice(0, small ? 12 : 4));
    if (digits.length && (roll > 0.8 || !(small + capitals.length))) return this.one(digits);
    if (capitals.length && (roll > 0.74 || !small)) return this.one(capitals);
    if (!small) return this.one(others);
    // Vowels and consonants in turn read like a word.
    const after = this.out.slice(-1);
    const vowel = choice.vowels.length > 0 && (!choice.letters.length || (letters.includes(after) && after !== "" ? this.random() < 0.8 : this.random() < 0.25));
    return this.one(vowel ? choice.vowels : choice.letters);
  }

  private rounds(min: number, max: number, body: Piece): number {
    if (min === max) return min;
    const more = body.type === "stop" ? 6 : 2;
    return Math.min(max, min + Math.floor(this.random() * (more + 1)));
  }

  private travel(piece: Piece, last: boolean): void {
    if (this.out.length > LONGEST) return;
    switch (piece.type) {
      case "stop":
        for (const mark of piece.marks) this.out += this.character(mark, piece.flags);
        break;
      case "gate":
        // A line may only begin after the end of another one.
        if (piece.node.kind === "start" && this.out && piece.flags.includes("m") && !this.out.endsWith("\n")) this.out += "\n";
        if (piece.node.kind === "non-word-boundary" && !this.out && this.random() < 0.5) this.out += this.one(vowels.split(""));
        break;
      case "row":
        piece.items.forEach((item, nth) => this.travel(item, last && nth === piece.items.length - 1));
        break;
      case "points":
        this.travel(this.one(piece.ways), last);
        break;
      case "loop": {
        const rounds = this.rounds(piece.min, piece.max, piece.body);
        for (let nth = 0; nth < rounds && this.out.length <= LONGEST; nth++) this.travel(piece.body, last && nth === rounds - 1);
        break;
      }
      case "zone": {
        const from = this.out.length;
        this.travel(piece.body, last);
        if (piece.node.number !== undefined) this.caps[piece.node.number - 1] = this.out.slice(from);
        break;
      }
      case "lookout": {
        if (piece.negative) break;
        const seen = new Maker(this.line, this.random, this.known).make(piece.body) ?? "";
        // What has to stand before the match or after it is written there. In the middle it is only a wish.
        if (piece.behind ? !this.out : last) this.out += seen;
        else if (!piece.behind) this.wishes.push(...[...seen].slice(-3));
        break;
      }
    }
  }
}

type Edit = (text: string, random: () => number) => string;
const at = (text: string, random: () => number, less = 0) => Math.floor(random() * Math.max(1, text.length - less));
/** The mistakes that people make when they type. */
const edits: Edit[] = [
  (text, random) => {
    const place = at(text, random);
    return text.slice(0, place) + text.slice(place + 1);
  },
  (text, random) => {
    const place = at(text, random);
    return text.slice(0, place) + text.charAt(place) + text.slice(place);
  },
  (text, random) => {
    const place = at(text, random, 1);
    return text.slice(0, place) + text.charAt(place + 1) + text.charAt(place) + text.slice(place + 2);
  },
  (text, random) => {
    const place = at(text, random);
    const char = text.charAt(place);
    const other = /\d/.test(char) ? "x" : /\p{L}/u.test(char) ? String(Math.floor(random() * 10)) : char === " " ? "_" : " ";
    return text.slice(0, place) + other + text.slice(place + 1);
  },
  (text) => `${text} `,
  (text) => ` ${text}`,
  (text) => (text === text.toUpperCase() ? text.toLowerCase() : text.toUpperCase()),
  (text, random) => text.slice(0, 1 + at(text, random, 1)),
];

export interface Examples {
  yes: string[];
  /** Texts with one mistake, and how far the train came in them. Null when it cannot be shown. */
  no: { text: string; stops: number | null }[];
}

const pieces = (route: Route | null): Set<number> => {
  const used = new Set<number>();
  for (let track = route; track; track = track.before) used.add(Number.parseInt(track.track, 10));
  return used;
};

/** Where a text goes wrong: the place at which the train had come furthest. Null when only a scout stopped it. */
function furthest({ steps }: Journey): number | null {
  let best: number | null = null;
  for (const { to, scout, from, pos } of steps) if (to < 0 && !scout && from === 0 && pos > (best ?? -1)) best = pos;
  return best;
}

/** Up to `wanted` texts of each kind. Null when the pattern cannot be read. */
export function makeExamples(pattern: string, flags: string, seed: number, wanted = 6): Examples | null {
  const trip = planTrip(pattern, flags);
  if (!trip.ok) return null;
  const { line, program } = trip;
  let native: RegExp;
  try {
    native = new RegExp(pattern, flags.replace(/[dgy]/g, ""));
  } catch {
    return null;
  }
  const random = chance(seed);
  const known = new Map<Mark, Choice>();
  /** Runs it here first, where a journey without an end can be given up. */
  const travel = (text: string) => (program ? run(program, text, { limit: 20_000, keep: 1 }) : null);

  const found: { text: string; whole: boolean; used: Set<number> }[] = [];
  const seen = new Set<string>();
  for (let nth = 0; nth < 600 && found.length < 6 * wanted; nth++) {
    const text = new Maker(line, random, known).make();
    if (text === null || seen.has(text)) continue;
    seen.add(text);
    const journey = travel(text);
    if (journey && !journey.arrival) continue;
    const hit = native.exec(text);
    if (hit) found.push({ text, whole: hit[0].length === text.length, used: pieces(journey?.arrival?.route ?? null) });
  }
  // First the ones that match as a whole, and among them the ones that show another part of the line.
  const yes: string[] = [];
  const shown = new Set<number>();
  while (yes.length < wanted && found.length) {
    let best = 0;
    let most = -1;
    found.forEach(({ whole, used }, index) => {
      const fresh = [...used].filter((piece) => !shown.has(piece)).length + (whole ? 1000 : 0);
      if (fresh > most) [best, most] = [index, fresh];
    });
    const [{ text, used }] = found.splice(best, 1);
    yes.push(text);
    for (const piece of used) shown.add(piece);
  }

  const no: Examples["no"] = [];
  const kinds = new Array<number>(edits.length).fill(0);
  for (let nth = 0; nth < 800 && no.length < wanted && yes.length; nth++) {
    const kind = Math.floor(random() * edits.length);
    if (kinds[kind] >= 2) continue;
    const text = edits[kind](yes[nth % yes.length], random);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const journey = program ? run(program, text, { limit: 20_000, keep: 3000 }) : null;
    if (journey?.over || journey?.arrival || native.test(text)) continue;
    kinds[kind] += 1;
    no.push({ text, stops: journey ? furthest(journey) : null });
  }
  return { yes, no };
}

