/** Syntax tree for a JavaScript (ECMAScript) regular expression. Every node records where it sits in the pattern. */

export interface Span {
  /** Index of the first character of the node in the pattern source. */
  start: number;
  /** Index just past the last character. */
  end: number;
}

export type GroupKind =
  | "capturing"
  | "non-capturing"
  | "lookahead"
  | "negative-lookahead"
  | "lookbehind"
  | "negative-lookbehind";

export interface PatternNode extends Span {
  type: "pattern";
  body: DisjunctionNode | AlternativeNode;
  /** Capturing groups in order, so `groups[0]` is group 1. */
  groups: GroupNode[];
}

export interface DisjunctionNode extends Span {
  type: "disjunction";
  alternatives: AlternativeNode[];
}

export interface AlternativeNode extends Span {
  type: "alternative";
  elements: ElementNode[];
}

export interface GroupNode extends Span {
  type: "group";
  kind: GroupKind;
  /** 1-based number, capturing groups only. */
  number?: number;
  name?: string;
  /** Inline flag changes such as `(?i-s:…)`. */
  modifiers?: { add: string; remove: string };
  body: DisjunctionNode | AlternativeNode;
}

export interface QuantifiedNode extends Span {
  type: "quantified";
  element: AtomNode;
  min: number;
  /** `Infinity` when there is no upper limit. */
  max: number;
  greedy: boolean;
  /** Where the quantifier itself (`+`, `{2,5}?`, …) is written. */
  quantifier: Span;
}

export type CharKind = "literal" | "identity" | "control" | "control-letter" | "hex" | "unicode" | "octal" | "null";

export interface CharNode extends Span {
  type: "char";
  /** Code point the node matches. */
  value: number;
  kind: CharKind;
}

export interface SetNode extends Span {
  type: "set";
  kind: "digit" | "word" | "space" | "property";
  negate: boolean;
  /** Contents of `\p{…}`, for example `L` or `Script=Greek`. */
  property?: string;
}

export interface DotNode extends Span {
  type: "dot";
}

export interface AnchorNode extends Span {
  type: "anchor";
  kind: "start" | "end" | "word-boundary" | "non-word-boundary";
}

export interface BackrefNode extends Span {
  type: "backref";
  ref: number | string;
}

export interface ClassNode extends Span {
  type: "class";
  negate: boolean;
  items: ClassItem[];
}

export interface RangeNode extends Span {
  type: "range";
  from: CharNode;
  to: CharNode;
}

/** `\q{abc|def}` inside a `v`-mode class. */
export interface ClassStringNode extends Span {
  type: "class-string";
  strings: string[];
}

/** `&&` (intersection) or `--` (subtraction) inside a `v`-mode class. */
export interface ClassOpNode extends Span {
  type: "class-op";
  op: "&&" | "--";
}

export type ClassItem = CharNode | SetNode | RangeNode | ClassNode | ClassStringNode | ClassOpNode;
export type AtomNode = GroupNode | CharNode | SetNode | DotNode | BackrefNode | ClassNode;
export type ElementNode = AtomNode | AnchorNode | QuantifiedNode;
export type RegexNode =
  | PatternNode
  | DisjunctionNode
  | AlternativeNode
  | ElementNode
  | RangeNode
  | ClassStringNode
  | ClassOpNode;

/** Direct children of a node, in source order. */
export function childrenOf(node: RegexNode): RegexNode[] {
  switch (node.type) {
    case "pattern":
      return [node.body];
    case "disjunction":
      return node.alternatives;
    case "alternative":
      return node.elements;
    case "group":
      return [node.body];
    case "quantified":
      return [node.element];
    case "class":
      return node.items;
    case "range":
      return [node.from, node.to];
    default:
      return [];
  }
}

/** The flags that count inside a group: (?i:…) and (?-i:…) change them for what the group holds. */
export function flagsInside(node: GroupNode, flags: string): string {
  if (!node.modifiers) return flags;
  const { add, remove } = node.modifiers;
  return [...new Set(flags + add)].filter((flag) => !remove.includes(flag)).join("");
}

/** The flags that count for a node with these parents, the outermost first. */
export const flagsAt = (parents: readonly RegexNode[], flags: string): string => parents.reduce((now, parent) => (parent.type === "group" ? flagsInside(parent, now) : now), flags);

/** Calls `visit` for the node and everything below it. Return `false` from `visit` to skip a node's children. */
export function walk(node: RegexNode, visit: (node: RegexNode, parents: RegexNode[]) => boolean | void, parents: RegexNode[] = []): void {
  if (visit(node, parents) === false) return;
  const next = [...parents, node];
  for (const child of childrenOf(node)) walk(child, visit, next);
}
