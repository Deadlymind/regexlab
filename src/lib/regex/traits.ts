import type { BackrefNode, ClassItem, ClassNode, DisjunctionNode, ElementNode, GroupNode, PatternNode, RegexNode } from "./ast";
import { flagsAt, walk } from "./ast";

/** What a pattern uses, and what follows from it. The explanation and the code for other languages ask here. */

/** The least and the most characters that a part takes. */
export type Width = readonly [least: number, most: number];

const times = (count: number, width: number) => (count && width ? count * width : 0);

/** Measures the parts of a pattern. Each group is measured once, however many back-references point at it. */
export function measure(ast: PatternNode): (node: RegexNode) => Width {
  const known = new Map<GroupNode, Width>();
  const open = openRefs(ast);
  const ofClass = (node: ClassNode): Width => {
    let [least, most] = [1, 1];
    for (const item of node.items) {
      if (item.type !== "class-string") continue;
      const sizes = item.strings.map((one) => [...one].length);
      [least, most] = [Math.min(least, ...sizes), Math.max(most, ...sizes)];
    }
    return [least, most];
  };
  const measured = (node: RegexNode): Width => {
    switch (node.type) {
      case "pattern":
        return measured(node.body);
      case "disjunction": {
        let [least, most] = [Number.POSITIVE_INFINITY, 0];
        for (const one of node.alternatives) {
          const [a, b] = measured(one);
          [least, most] = [Math.min(least, a), Math.max(most, b)];
        }
        return [least, most];
      }
      case "alternative": {
        let [least, most] = [0, 0];
        for (const one of node.elements) {
          const [a, b] = measured(one);
          least += a;
          most += b;
        }
        return [least, most];
      }
      case "group": {
        if (node.kind !== "capturing" && node.kind !== "non-capturing") return [0, 0];
        const before = known.get(node);
        if (before) return before;
        // A group that refers to itself has no end of its own.
        known.set(node, [0, Number.POSITIVE_INFINITY]);
        const width = measured(node.body);
        known.set(node, width);
        return width;
      }
      case "quantified": {
        const [least, most] = measured(node.element);
        return [times(node.min, least), times(node.max, most)];
      }
      case "anchor":
        return [0, 0];
      case "backref": {
        const widths = ast.groups.filter((one) => isMeant(node, one)).map(measured);
        const least = widths.reduce((sum, [one]) => Math.min(sum, one), Number.POSITIVE_INFINITY);
        const most = widths.reduce((sum, [, one]) => Math.max(sum, one), 0);
        return [open.has(node) || !widths.length ? 0 : least, most];
      }
      case "class":
        return ofClass(node);
      default:
        return [1, 1];
    }
  };
  return measured;
}

const isMeant = (ref: BackrefNode, group: GroupNode) => (typeof ref.ref === "number" ? group.number === ref.ref : group.name === ref.ref);

/** Whether a part behind these parents can be left out: by a repeat of zero, by another way, or because it stands in a negative lookaround. */
const optional = (around: readonly RegexNode[]) => around.some((one) => (one.type === "quantified" && one.min === 0) || one.type === "disjunction" || (one.type === "group" && one.kind.startsWith("negative")));

/** Inside a lookbehind a pattern is read from right to left, as far as the next lookahead. */
function readsBackwards(around: readonly RegexNode[]): boolean {
  for (let nth = around.length - 1; nth >= 0; nth--) {
    const one = around[nth];
    if (one.type === "group" && one.kind.endsWith("lookbehind")) return true;
    if (one.type === "group" && one.kind.endsWith("lookahead")) return false;
  }
  return false;
}

interface Placed<T> {
  node: T;
  around: readonly RegexNode[];
}

/** Whether a group has always taken its part by the time a back-reference is reached. */
function surely(group: Placed<GroupNode>, ref: Placed<BackrefNode>): boolean {
  if (ref.around.includes(group.node)) return false;
  let shared = 0;
  while (group.around[shared] && group.around[shared] === ref.around[shared]) shared += 1;
  const meeting = group.around[shared - 1];
  // Two ways of a switch: whoever takes the one has not been on the other.
  if (!meeting || meeting.type !== "alternative") return false;
  const before = readsBackwards(group.around.slice(0, shared)) ? group.node.start > ref.node.start : group.node.start < ref.node.start;
  return before && !optional(group.around.slice(shared));
}

/** The back-references that can be reached while their group has taken no part. In JavaScript they match nothing then. */
export function openRefs(ast: PatternNode): ReadonlySet<BackrefNode> {
  const groups: Placed<GroupNode>[] = [];
  const refs: Placed<BackrefNode>[] = [];
  walk(ast, (node, parents) => {
    if (node.type === "group" && node.kind === "capturing") groups.push({ node, around: parents });
    if (node.type === "backref") refs.push({ node, around: parents });
  });
  if (!refs.length) return new Set();
  return new Set(refs.filter((ref) => !groups.some((group) => isMeant(ref.node, group.node) && surely(group, ref))).map((ref) => ref.node));
}

/** Letters that have an unusual partner, which some engines take as the same when case is ignored and others do not. */
export type OddLetter = "i" | "s" | "k" | "ß" | "ẞ";
const oddLetters: Record<number, OddLetter> = { 0x49: "i", 0x69: "i", 0x130: "i", 0x131: "i", 0x53: "s", 0x73: "s", 0x17f: "s", 0x4b: "k", 0x6b: "k", 0x212a: "k", 0xdf: "ß", 0x1e9e: "ẞ" };

/** The odd letters among the characters from one to the other. */
export const oddLettersIn = (from: number, to = from): OddLetter[] => (from === to ? (oddLetters[from] ? [oddLetters[from]] : []) : Object.entries(oddLetters).flatMap(([code, letter]) => (Number(code) >= from && Number(code) <= to ? [letter] : [])));

const known = new Map<string, boolean>();
/** Whether another character counts as the same one when case is ignored: not so for ß without the u flag, or for İ. */
export function hasTwin(value: number, unicode: boolean): boolean {
  if (value >= 0xd800 && value <= 0xdfff) return false;
  const char = String.fromCodePoint(value);
  const others = [char.toLowerCase(), char.toUpperCase(), value === 0xdf ? "\u1e9e" : char].filter((other) => other !== char);
  if (!others.length) return false;
  const name = char + unicode;
  let answer = known.get(name);
  if (answer === undefined) {
    const same = new RegExp(`^${char}$`, unicode ? "iu" : "i");
    answer = others.some((other) => same.test(other));
    known.set(name, answer);
  }
  return answer;
}
const caseProperty = /^(?:(?:General_Category|gc)=)?(?:Lu|Ll|Lt|(?:Upper|Lower|Title)case_Letter)$|^(?:Upper|Lower)(?:case)?$/;
/** \p{Lu}, \p{Lowercase} and their like: with the i flag they take letters of both cases. */
export const isCaseProperty = (node: RegexNode) => node.type === "set" && caseProperty.test(node.property ?? "");
/** Whether ignoring case makes a difference for a member of a class. */
export function mindsCase(item: ClassItem, unicode: boolean): boolean {
  switch (item.type) {
    case "char":
      return hasTwin(item.value, unicode);
    case "range":
      for (let value = item.from.value; value <= Math.min(item.to.value, item.from.value + 400); value++) if (hasTwin(value, unicode)) return true;
      return false;
    case "class":
      return item.items.some((one) => mindsCase(one, unicode));
    case "class-string":
      return item.strings.some((one) => [...one].some((char) => hasTwin(char.codePointAt(0)!, unicode)));
    default:
      return isCaseProperty(item);
  }
}

export interface Features {
  lookahead: boolean;
  lookbehind: boolean;
  /** A lookbehind that can take texts of different lengths. */
  variableLookbehind: boolean;
  /** One of the ways through a lookbehind can. */
  looseLookbehind: boolean;
  /** A lookbehind containing an open-ended repeat. */
  unboundedLookbehind: boolean;
  /** Groups in a lookbehind, where it matters that JavaScript reads it from right to left. */
  groupsReadBackwards: boolean;
  /** A back-reference in a lookbehind. */
  refsReadBackwards: boolean;
  /** One of them inside its own group, so PCRE cannot say how long it gets. */
  openRefReadBackwards: boolean;
  /** A repeated group in a lookbehind, with alternatives or a repeat of no fixed number inside: Java cannot say how long it gets, and refuses it. */
  loopReadBackwards: boolean;
  backrefs: boolean;
  names: string[];
  properties: string[];
  /** Classes in classes, &&, -- and \q{…}: the v flag allows them. */
  setOperations: boolean;
  /** One class taken away from another with --. */
  setMinus: boolean;
  /** \q{…} in a class. */
  classStrings: boolean;
  digit: boolean;
  word: boolean;
  space: boolean;
  wordBoundary: boolean;
  /** A dot that stops at line breaks, since the s flag is off there. */
  shortDot: boolean;
  nonAscii: boolean;
  /** A character above U+FFFF inside a class. */
  astralInClass: boolean;
  /** A character above U+FFFF that is repeated. */
  astralRepeated: boolean;
  /** The highest number in a repeat such as {2,500}. */
  maxRepeat: number;
  /** The same with the repeats around it multiplied in. */
  nestedRepeat: number;
  groupCount: number;
  /** \W, \D, a negated class or a dot: something that takes a character without naming it. */
  anyChar: boolean;
  /** The same where one character more or less matters: not repeated without an end. */
  countedChar: boolean;
  /** \D or \W inside a class, which cannot be written out. */
  negatedInClass: boolean;
  /** A ^ or $ that means the ends of a line, since the m flag is on there. */
  lineAnchors: boolean;
  /** A ^ of that kind behind which the pattern can come to its end without taking anything. */
  lineStartAtEnd: boolean;
  /** True when upper and lower case are the same, at least in a part of the pattern. */
  anyCase: boolean;
  /** Letters with an unusual partner where case is ignored. */
  oddLetters: ReadonlySet<OddLetter>;
  /** \w where case is ignored. */
  wordAnyCase: boolean;
  /** Groups that switch flags, such as (?i:…). */
  switches: boolean;
  duplicateNames: boolean;
  /** A back-reference that can be reached before its group has taken anything. */
  emptyBackref: boolean;
  /** A back-reference that stands before the end of its group, or with it in the same lookbehind. */
  earlyBackref: boolean;
  /** A group inside a loop that a later round can pass by. */
  forgetfulLoop: boolean;
  /** A repeated or optional part that can take nothing, where that decides what is found. */
  idleRound: boolean;
  /** A group that can take no part in a match. */
  skippedGroup: boolean;
  /** Halves of character pairs, written as \uD83D. */
  halves: boolean;
  /** Both halves of an emoji in a class: that is what happens to it without the u flag. */
  halvesInClass: boolean;
  /** True when the pattern can match nothing at all. */
  canBeEmpty: boolean;
  /** True when it can match nothing at any place, not only at the end of a line or a word: inside a letter as well, where one is stored as several bytes. */
  emptyAnywhere: boolean;
  /** True when it can match nothing at the very start of a text, and at its very end. */
  emptyAtStart: boolean;
  emptyAtEnd: boolean;
  /** True when it can match something. */
  canTake: boolean;
  /** True when it may settle for nothing although it could take something at the same place, such as a*? or (|a). */
  emptyFirst: boolean;
}

export function analyze(ast: PatternNode | null, pattern: string, flags: string): Features {
  const odd = new Set<OddLetter>();
  const f: Features = {
    lookahead: false,
    lookbehind: false,
    variableLookbehind: false,
    looseLookbehind: false,
    unboundedLookbehind: false,
    groupsReadBackwards: false,
    refsReadBackwards: false,
    openRefReadBackwards: false,
    loopReadBackwards: false,
    backrefs: false,
    names: [],
    properties: [],
    setOperations: false,
    setMinus: false,
    classStrings: false,
    digit: false,
    word: false,
    space: false,
    wordBoundary: false,
    shortDot: false,
    nonAscii: /[^\x00-\x7f]/.test(pattern),
    astralInClass: false,
    astralRepeated: false,
    maxRepeat: 0,
    nestedRepeat: 0,
    groupCount: ast?.groups.length ?? 0,
    anyChar: false,
    countedChar: false,
    negatedInClass: false,
    lineAnchors: false,
    lineStartAtEnd: false,
    anyCase: flags.includes("i"),
    oddLetters: odd,
    wordAnyCase: false,
    switches: false,
    duplicateNames: false,
    emptyBackref: false,
    earlyBackref: false,
    forgetfulLoop: false,
    idleRound: false,
    skippedGroup: false,
    halves: false,
    halvesInClass: false,
    canBeEmpty: false,
    emptyAnywhere: false,
    emptyAtStart: false,
    emptyAtEnd: false,
    canTake: false,
    emptyFirst: false,
  };
  if (!ast) return f;
  const width = measure(ast);
  const [least, most] = width(ast);
  f.canBeEmpty = least === 0;
  f.emptyAnywhere = passesAnywhere(ast.body);
  f.canTake = most > 0;
  const [before, after] = neighbours(ast.body, width);
  f.emptyAtStart = f.canBeEmpty && !before;
  f.emptyAtEnd = f.canBeEmpty && !after;
  const groups: Placed<GroupNode>[] = [];
  const refs: Placed<BackrefNode>[] = [];
  const lookbehinds: { node: GroupNode; varies: boolean }[] = [];
  /** Where a round of an endless repeat ends does not matter, only that there are enough. */
  const isCounted = (parents: readonly RegexNode[]) => {
    const parent = parents[parents.length - 1];
    return !(parent?.type === "quantified" && parent.max === Infinity && parent.min <= 1);
  };
  /** Whether the pattern can come to its end behind a part without taking anything more. */
  const nothingMore = (node: RegexNode, parents: readonly RegexNode[]) => parents.every((one, index) => one.type !== "alternative" || one.elements.slice(one.elements.indexOf((parents[index + 1] ?? node) as ElementNode) + 1).every((next) => width(next)[0] === 0));
  walk(ast, (node, parents) => {
    const inClass = parents.some((one) => one.type === "class");
    const parent = parents[parents.length - 1];
    switch (node.type) {
      case "group":
        if (node.kind.endsWith("lookahead")) f.lookahead = true;
        if (node.kind.endsWith("lookbehind")) {
          f.lookbehind = true;
          const ways = node.body.type === "disjunction" ? node.body.alternatives.map(width) : [width(node.body)];
          const loose = ways.some(([a, b]) => a !== b);
          const varies = loose || ways.some(([a]) => a !== ways[0][0]);
          if (loose) f.looseLookbehind = true;
          if (varies) f.variableLookbehind = true;
          lookbehinds.push({ node, varies });
          if (ways.some(([, b]) => b === Infinity)) f.unboundedLookbehind = true;
        }
        if (node.name) f.names.push(node.name);
        if (node.modifiers) f.switches = true;
        if (node.modifiers?.add.includes("i")) f.anyCase = true;
        if (node.kind === "capturing") groups.push({ node, around: parents });
        break;
      case "quantified": {
        if (node.element.type === "group" && pattern[node.quantifier.start] !== "?" && readsBackwards(parents) && varies(node.element.body)) f.loopReadBackwards = true;
        const most = (one: RegexNode) => (one.type !== "quantified" ? 1 : one.max === Infinity ? one.min : one.max);
        f.maxRepeat = Math.max(f.maxRepeat, most(node));
        f.nestedRepeat = Math.max(f.nestedRepeat, parents.reduce((product, one) => product * Math.max(1, most(one)), most(node)));
        const [leastOnce, mostOnce] = width(node.element);
        if (!node.greedy && node.max > node.min && mostOnce > 0 && (node.min === 0 || leastOnce === 0)) f.emptyFirst = true;
        if (node.max > node.min && leastOnce === 0) {
          let decides = false;
          walk(node.element, (one) => {
            if (one.type === "group" && one.kind === "capturing") decides = true;
            if (one.type === "quantified" && !one.greedy) decides = true;
            if (one.type === "disjunction" && emptyWayFirst(one, width)) decides = true;
          });
          if (decides) f.idleRound = true;
        }
        break;
      }
      case "disjunction":
        if (emptyWayFirst(node, width)) f.emptyFirst = true;
        break;
      case "backref":
        f.backrefs = true;
        refs.push({ node, around: parents });
        break;
      case "set":
        if (node.negate) f.anyChar = true;
        if ((node.negate || node.kind === "property") && !inClass && isCounted(parents)) f.countedChar = true;
        if (node.negate && inClass && (node.kind === "digit" || node.kind === "word")) f.negatedInClass = true;
        if (node.kind === "digit") f.digit = true;
        else if (node.kind === "word") {
          f.word = true;
          if (flagsAt(parents, flags).includes("i")) f.wordAnyCase = true;
        } else if (node.kind === "space") f.space = true;
        else if (node.property) f.properties.push(node.property);
        break;
      case "anchor":
        if (node.kind === "word-boundary" || node.kind === "non-word-boundary") f.wordBoundary = true;
        else if (flagsAt(parents, flags).includes("m")) {
          f.lineAnchors = true;
          if (node.kind === "start" && nothingMore(node, parents)) f.lineStartAtEnd = true;
        }
        break;
      case "dot":
        if (!flagsAt(parents, flags).includes("s")) f.shortDot = true;
        f.anyChar = true;
        if (isCounted(parents)) f.countedChar = true;
        break;
      case "char":
        if (node.value > 0x7f) f.nonAscii = true;
        if (node.value > 0xffff && inClass) f.astralInClass = true;
        if (node.value > 0xffff && parent?.type === "quantified") f.astralRepeated = true;
        if (node.value >= 0xd800 && node.value <= 0xdfff) {
          if (node.kind === "literal") f.halvesInClass = true;
          else f.halves = true;
        }
        if (parent?.type !== "range" && flagsAt(parents, flags).includes("i")) for (const letter of oddLettersIn(node.value)) odd.add(letter);
        break;
      case "range":
        if (flagsAt(parents, flags).includes("i")) for (const letter of oddLettersIn(node.from.value, node.to.value)) odd.add(letter);
        break;
      case "class":
        if (node.negate) f.anyChar = true;
        if (!inClass && (node.negate || node.items.some((one) => one.type === "set" && (one.negate || one.kind === "property"))) && isCounted(parents)) f.countedChar = true;
        if (inClass) f.setOperations = true;
        break;
      case "class-op":
        f.setOperations = true;
        if (node.op === "--") f.setMinus = true;
        break;
      case "class-string":
        f.setOperations = true;
        f.classStrings = true;
        break;
      default:
    }
  });
  f.duplicateNames = new Set(f.names).size < f.names.length;
  f.emptyBackref = openRefs(ast).size > 0;
  f.earlyBackref = refs.some((ref) => {
    const own = groups.filter((group) => isMeant(ref.node, group.node));
    const lookbehind = ref.around.find((one) => one.type === "group" && one.kind.endsWith("lookbehind"));
    return own.every((group) => ref.node.start < group.node.end || (lookbehind !== undefined && group.around.includes(lookbehind)));
  });
  const refsBehind = refs.filter((ref) => readsBackwards(ref.around));
  f.refsReadBackwards = refsBehind.length > 0;
  f.openRefReadBackwards = refsBehind.some((ref) => groups.some((group) => isMeant(ref.node, group.node) && ref.around.includes(group.node)));
  f.groupsReadBackwards = lookbehinds.some(({ node, varies }) => {
    const inside = groups.filter((group) => group.around.includes(node));
    return inside.length > 0 && (varies || refs.some((ref) => ref.around.includes(node) && inside.some((group) => isMeant(ref.node, group.node))));
  });
  f.skippedGroup = groups.some((group) => optional(group.around));
  f.forgetfulLoop = groups.some((group) => group.around.some((one, index) => one.type === "quantified" && one.max > 1 && optional(group.around.slice(index + 1))));
  return f;
}

/** Whether a part offers a choice: alternatives, or a repeat of no fixed number. */
function varies(node: RegexNode): boolean {
  switch (node.type) {
    case "disjunction":
      return true;
    case "alternative":
      return node.elements.some(varies);
    case "group":
      return !node.kind.includes("look") && varies(node.body);
    case "quantified":
      return node.min !== node.max || varies(node.element);
    default:
      return false;
  }
}

/** Whether a part can match nothing without asking for the end of a line or a word, or for a character beside it. */
function passesAnywhere(node: RegexNode): boolean {
  switch (node.type) {
    case "disjunction":
      return node.alternatives.some(passesAnywhere);
    case "alternative":
      return node.elements.every(passesAnywhere);
    case "group":
      return node.kind.startsWith("negative") || passesAnywhere(node.body);
    case "quantified":
      return node.min === 0 || passesAnywhere(node.element);
    case "anchor":
      return node.kind === "non-word-boundary";
    case "backref":
      return true;
    default:
      return false;
  }
}

/** Whether each match of nothing needs a character before it, and one behind it: `(?<=a)(?=b)` needs both. */
function neighbours(node: RegexNode, width: (node: RegexNode) => Width): readonly [before: boolean, after: boolean] {
  switch (node.type) {
    case "disjunction": {
      const ways = node.alternatives.filter((one) => width(one)[0] === 0).map((one) => neighbours(one, width));
      return [ways.every(([before]) => before), ways.every(([, after]) => after)];
    }
    case "alternative": {
      const parts = node.elements.map((one) => neighbours(one, width));
      return [parts.some(([before]) => before), parts.some(([, after]) => after)];
    }
    case "group":
      if (node.kind === "lookbehind") return [width(node.body)[0] > 0, false];
      if (node.kind === "lookahead") return [false, width(node.body)[0] > 0];
      return node.kind.startsWith("negative") ? [false, false] : neighbours(node.body, width);
    case "quantified":
      return node.min > 0 ? neighbours(node.element, width) : [false, false];
    default:
      return [false, false];
  }
}

/** Whether a way that can take nothing is tried before one that could take something. */
function emptyWayFirst(node: DisjunctionNode, width: (node: RegexNode) => Width): boolean {
  const ways = node.alternatives.map(width);
  const first = ways.findIndex(([least]) => least === 0);
  return first >= 0 && ways.slice(first + 1).some(([, most]) => most > 0);
}
