/**
 * A first pattern from examples: pieces of a text are marked, and patterns are made that fit them all.
 * Several are tried, from narrow to wide, and each is run over the text to see what else it finds.
 */

export interface Mark {
  start: number;
  end: number;
}
export type Kind = "shape" | "loose" | "signs" | "words";
export interface Idea {
  pattern: string;
  flags: string;
  /** How it was made: from the shape of the pieces, with free lengths, from their characters, or as a list of them. */
  kind: Kind;
  /** Places of everything it finds. */
  finds: Mark[];
  /** Marked pieces that it does not find exactly. */
  missed: number;
  /** What it finds besides. */
  extra: number;
}

type Sort = "digit" | "lower" | "upper" | "letter" | "word" | "space" | "sign";
interface Token {
  sort: Sort;
  text: string;
}
type Classes = Record<Exclude<Sort, "sign">, string>;
const ascii: Classes = { digit: "\\d", lower: "[a-z]", upper: "[A-Z]", letter: "[A-Za-z]", word: "\\w", space: "\\s" };
/** For pieces with letters such as é or ж, which \w does not take. */
const unicode: Classes = { digit: "\\d", lower: "\\p{Ll}", upper: "\\p{Lu}", letter: "\\p{L}", word: "[\\p{L}\\d_]", space: "\\s" };
/** From narrow to wide: which kinds of characters are told apart. */
const levels: ((sort: Sort) => Sort)[] = [(sort) => sort, (sort) => (sort === "lower" || sort === "upper" ? "letter" : sort), (sort) => (sort === "space" || sort === "sign" ? sort : "word")];

const sortOf = (char: string): Sort => (/\d/.test(char) ? "digit" : /\p{Ll}/u.test(char) ? "lower" : /\p{Lu}/u.test(char) ? "upper" : /\p{L}/u.test(char) ? "letter" : /\s/.test(char) ? "space" : "sign");
export const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replaceAll("\n", "\\n").replaceAll("\t", "\\t").replaceAll("\r", "\\r");
const escapedInClass = (char: string) => (/[\\\]^-]/.test(char) ? `\\${char}` : escaped(char).replace(/^\\([$.*+?()[{}|/])$/, "$1"));

/** Runs of the same kind. Signs stand alone: the ones in a row are seldom the same in all pieces. */
function tokens(text: string, level: (sort: Sort) => Sort): Token[] {
  const list: Token[] = [];
  for (const char of text) {
    const sort = level(sortOf(char));
    const last = list[list.length - 1];
    if (last?.sort === sort && (sort !== "sign" || last.text === char)) last.text += char;
    else list.push({ sort, text: char });
  }
  return list;
}

function repeat(body: string, lengths: number[], free: boolean): string {
  const min = Math.min(...lengths);
  const max = Math.max(...lengths);
  if (max === 1 && !free) return body;
  if (free) return `${body}+`;
  return min === max ? `${body}{${min}}` : `${body}{${min},${max}}`;
}

/** One position of the shape, from what each of the pieces has there. */
function position(values: Token[], free: boolean, classes: Classes): string {
  const [{ sort, text }] = values;
  const same = values.every((one) => one.text === text);
  // A single piece does not say which of its letters are always the same. Digits hardly ever are.
  if (sort === "sign" || (same && values.length > 1 && sort !== "digit" && sort !== "word")) return escaped(text);
  if (sort === "space" && same) return escaped(text);
  return repeat(classes[sort], values.map((one) => one.text.length), free);
}

const fits = (a: Token, b: Token) => a.sort === b.sort && (a.sort !== "sign" || a.text === b.text);

/** Pieces of the same build, or pieces that only end earlier than others. */
function fromShape(rows: Token[][], free: boolean, classes: Classes): string | null {
  const longest = rows.reduce((a, b) => (b.length > a.length ? b : a));
  if (!rows.every((row) => row.every((token, index) => fits(token, longest[index])))) return null;
  const shortest = Math.min(...rows.map((row) => row.length));
  const part = (from: number, to: number) => {
    let out = "";
    for (let index = from; index < to; index++) out += position(rows.filter((row) => row.length > index).map((row) => row[index]), free, classes);
    return out;
  };
  if (shortest === longest.length) return part(0, shortest);
  // The rest is there or not: that only works when every piece ends at one of the two places.
  if (!rows.every((row) => row.length === shortest || row.length === longest.length)) return null;
  const rest = part(shortest, longest.length);
  return `${part(0, shortest)}(?:${rest})?`;
}

/** The same thing again and again with one sign between: 1.2.3, or red-green-blue. */
function fromChain(rows: Token[][], free: boolean, classes: Classes): string | null {
  const [item, between] = rows.reduce((a, b) => (b.length > a.length ? b : a));
  if (!item || between?.sort !== "sign" || item.sort === "sign") return null;
  if (!rows.every((row) => row.length % 2 === 1 && row.every((token, index) => fits(token, index % 2 ? between : { ...item, text: token.text }) && token.sort === (index % 2 ? "sign" : item.sort)))) return null;
  const items = rows.flatMap((row) => row.filter((_, index) => index % 2 === 0));
  const one = repeat(classes[item.sort as Exclude<Sort, "sign">], items.map((token) => token.text.length), free);
  return `${one}(?:${escaped(between.text)}${one})${rows.some((row) => row.length === 1) ? "*" : "+"}`;
}

/**
 * Pieces with the same signs in the same order, such as the @ of an address, and something else on both
 * sides of them each time: every part between the signs gets a pattern of its own.
 */
function fromParts(pieces: string[], classes: Classes): string | null {
  const signs = pieces.map((piece) => [...piece].filter((char) => sortOf(char) === "sign"));
  const counts = (char: string) => signs.map((list) => list.filter((one) => one === char).length);
  const anchors = [...new Set(signs[0])].filter((char) => counts(char).every((count) => count === counts(char)[0]));
  const order = signs.map((list) => list.filter((char) => anchors.includes(char)).join(""));
  if (!order[0] || order[0].length > 6 || order.some((one) => one !== order[0])) return null;
  const cut = pieces.map((piece) => {
    const parts = [""];
    for (const char of piece) {
      if (anchors.includes(char)) parts.push("");
      else parts[parts.length - 1] += char;
    }
    return parts;
  });
  let out = "";
  for (let nth = 0; nth <= order[0].length; nth++) {
    const parts = cut.map((one) => one[nth]);
    if (nth) out += escaped(order[0][nth - 1]);
    if (parts.every((part) => !part)) continue;
    const full = parts.filter(Boolean);
    const body = firstFit(full, true, classes)?.body ?? fromSigns(full, classes);
    out += full.length === parts.length ? body : `(?:${body})?`;
  }
  return out;
}

/** The narrowest kinds of characters with which all pieces have the same build. */
function firstFit(pieces: string[], free: boolean, classes: Classes): { body: string; level: number } | null {
  for (const [level, sorts] of levels.entries()) {
    const rows = pieces.map((piece) => tokens(piece, sorts));
    const body = fromShape(rows, free, classes) ?? fromChain(rows, free, classes);
    if (body) return { body, level };
  }
  return null;
}

/** Any mixture of the characters that are there. */
function fromSigns(pieces: string[], classes: Classes): string {
  const sorts = new Set<Sort>();
  const signs = new Set<string>();
  for (const char of pieces.join("")) {
    const sort = sortOf(char);
    if (sort === "sign") signs.add(char);
    else sorts.add(sort);
  }
  const letters = classes === ascii && sorts.has("lower") && sorts.has("upper") && sorts.has("digit");
  const all = classes === unicode && (sorts.has("letter") || (sorts.has("lower") && sorts.has("upper")));
  const take = (sort: "lower" | "upper") => (sorts.has(sort) && !all ? classes[sort].replace(/^\[(.*)\]$/, "$1") : "");
  const inside =
    (letters ? "\\w" : `${sorts.has("digit") ? "\\d" : ""}${all ? "\\p{L}" : ""}${take("lower")}${take("upper")}`) +
    (sorts.has("space") ? "\\s" : "") +
    [...signs].filter((sign) => !letters || sign !== "_").sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a < b ? -1 : 1)).map(escapedInClass).join("");
  return `[${inside}]+`;
}

/** What stands on one side of every mark, as far as it is the same. Words are only taken whole. */
function common(sides: string[], fromEnd: boolean): string {
  let shared = "";
  for (let nth = 0; nth < 16; nth++) {
    const chars = new Set(sides.map((side) => (fromEnd ? side.charAt(side.length - 1 - nth) : side.charAt(nth))));
    const [char] = chars;
    if (chars.size !== 1 || !char || char === "\n" || char === "\r") break;
    shared = fromEnd ? char + shared : shared + char;
  }
  const next = sides.some((side) => /\w/.test(fromEnd ? side.charAt(side.length - 1 - shared.length) : side.charAt(shared.length)));
  return next ? shared.replace(fromEnd ? /^\w+/ : /\w+$/, "") : shared;
}

const MOST_FINDS = 5000;
function findsOf(pattern: string, flags: string, text: string): Mark[] | null {
  try {
    const finds: Mark[] = [];
    for (const { index, 0: found } of text.matchAll(new RegExp(pattern, flags))) {
      if (found) finds.push({ start: index, end: index + found.length });
      if (finds.length >= MOST_FINDS) break;
    }
    return finds;
  } catch {
    return null;
  }
}

/** Up to five ideas. The ones that find all marked pieces and nothing else come first, a mere list of them last. */
export function infer(text: string, marks: readonly Mark[]): Idea[] {
  const wanted = [...marks].filter(({ start, end }) => end > start).sort((a, b) => a.start - b.start);
  if (!wanted.length) return [];
  const places = new Set(wanted.map(({ start, end }) => `${start}-${end}`));
  const pieces = [...new Set(wanted.map(({ start, end }) => text.slice(start, end)))];
  const before = common(wanted.map(({ start }) => text.slice(Math.max(0, start - 16), start)), true);
  const after = common(wanted.map(({ end }) => text.slice(end, end + 16)), false);

  const drafts: { body: string; kind: Kind }[] = [];
  const add = (body: string | null, kind: Kind) => {
    if (body && body.length < 400 && !drafts.some((draft) => draft.body === body)) drafts.push({ body, kind });
  };
  const classes = pieces.some((piece) => /[^\x00-\x7f]/.test(piece) && /\p{L}/u.test(piece.replace(/[\x00-\x7f]/g, ""))) ? unicode : ascii;
  const flags = classes === unicode ? "gu" : "g";
  const narrow = firstFit(pieces, false, classes);
  if (narrow) {
    add(narrow.body, "shape");
    // The same with any lengths, and once more with wider kinds of characters.
    for (const sorts of levels.slice(narrow.level)) {
      const rows = pieces.map((piece) => tokens(piece, sorts));
      add(fromShape(rows, true, classes) ?? fromChain(rows, true, classes), "loose");
    }
  } else add(fromParts(pieces, classes), "loose");
  add(fromSigns(pieces, classes), "signs");
  add([...pieces].sort((a, b) => b.length - a.length).map(escaped).join("|"), "words");

  /** What keeps a pattern from starting or ending in the middle of a word. */
  const edge = (atEnd: boolean) => {
    if (!pieces.every((piece) => /[\p{L}\d_]/u.test(atEnd ? piece.charAt(piece.length - 1) : piece.charAt(0)))) return atEnd ? "(?!\\S)" : "(?<!\\S)";
    if (classes === ascii) return "\\b";
    return atEnd ? "(?![\\p{L}\\d])" : "(?<![\\p{L}\\d])";
  };
  const ideas: Idea[] = [];
  for (const { body, kind } of drafts) {
    const whole = kind === "words" && pieces.length > 1 ? `(?:${body})` : body;
    const start = edge(false);
    const end = edge(true);
    const behind = before.trim() ? `(?<=${escaped(before)})` : "";
    const ahead = after.trim() ? `(?=${escaped(after)})` : "";
    // A single piece says nothing about what should be kept out. With more of them, the pattern may
    // ask for what stands beside every one, as long as that keeps other places out.
    const tries = wanted.length === 1 ? new Set([`${start}${whole}${end}`, body]) : new Set([body, `${start}${whole}${end}`, `${start}${whole}`, `${whole}${end}`, ...(behind ? [`${behind}${whole}`, `${behind}${whole}${end}`] : []), ...(ahead ? [`${whole}${ahead}`, `${start}${whole}${ahead}`] : []), ...(behind && ahead ? [`${behind}${whole}${ahead}`] : [])]);
    let best: Idea | null = null;
    for (const pattern of tries) {
      const finds = findsOf(pattern, flags, text);
      if (!finds) continue;
      const hits = finds.filter((one) => places.has(`${one.start}-${one.end}`)).length;
      const idea: Idea = { pattern, flags, kind, finds, missed: wanted.length - hits, extra: finds.length - hits };
      if (!best || idea.missed < best.missed || (wanted.length > 1 && idea.missed === best.missed && idea.extra < best.extra)) best = idea;
      if (!best.missed && !best.extra) break;
    }
    if (best) ideas.push(best);
  }
  const order: Record<Kind, number> = { shape: 0, loose: 0, signs: 1, words: 3 };
  const rank = (idea: Idea) => (idea.missed ? 10 : 0) + order[idea.kind] + (wanted.length > 1 && idea.extra && idea.kind !== "words" ? 1.5 : 0);
  const known = new Set<string>();
  return ideas
    .map((idea, index) => ({ idea, index }))
    .sort((a, b) => rank(a.idea) - rank(b.idea) || a.index - b.index)
    .map(({ idea }) => idea)
    .filter(({ pattern }) => !known.has(pattern) && known.add(pattern))
    .slice(0, 5);
}
