import type {
  AlternativeNode,
  AnchorNode,
  BackrefNode,
  CharNode,
  ClassItem,
  ClassNode,
  DisjunctionNode,
  ElementNode,
  GroupNode,
  PatternNode,
  QuantifiedNode,
  SetNode,
} from "./ast";

export type ExplainKind =
  | "literal"
  | "set"
  | "class"
  | "anchor"
  | "group"
  | "lookaround"
  | "alternative"
  | "backref"
  | "empty";

/** One line of the explanation. Lines nest: a group holds the lines for its contents. */
export interface ExplainItem {
  /** Stable id built from the position in the pattern. */
  key: string;
  start: number;
  end: number;
  /** The piece of the pattern this line is about. */
  source: string;
  kind: ExplainKind;
  /** Plain-language description. */
  text: string;
  /** Extra remark, for example about a repeated capturing group. */
  note?: string;
  /** Capturing groups: the group number. */
  group?: number;
  children: ExplainItem[];
}

const NAMED_CHARS: Record<number, string> = {
  0: "a NUL character",
  8: "a backspace character",
  9: "a tab",
  10: "a line feed (new line)",
  11: "a vertical tab",
  12: "a form feed",
  13: "a carriage return",
  32: "a space",
  34: "a double quote (\")",
  39: "a single quote (')",
  92: "a backslash (\\)",
  160: "a non-breaking space",
};

const PROPERTY_NAMES: Record<string, string> = {
  L: "any letter",
  Letter: "any letter",
  Lu: "an uppercase letter",
  Uppercase_Letter: "an uppercase letter",
  Ll: "a lowercase letter",
  Lowercase_Letter: "a lowercase letter",
  N: "any number character",
  Number: "any number character",
  Nd: "a decimal digit in any script",
  P: "a punctuation character",
  Punctuation: "a punctuation character",
  S: "a symbol",
  Sc: "a currency symbol",
  Z: "a separator (space) character",
  Zs: "a space separator",
  M: "a combining mark",
  Alphabetic: "an alphabetic character",
  White_Space: "a whitespace character",
  Emoji: "an emoji character",
  Emoji_Presentation: "a character shown as emoji by default",
  Extended_Pictographic: "a pictographic (emoji-like) character",
  RGI_Emoji: "a complete emoji, including multi-character sequences",
  ASCII: "an ASCII character",
  Any: "any character",
  Uppercase: "an uppercase character",
  Lowercase: "a lowercase character",
};

function hexCode(value: number): string {
  return `U+${value.toString(16).toUpperCase().padStart(4, "0")}`;
}

/** True for characters that can be shown as themselves. */
function isPrintable(value: number): boolean {
  if (value <= 32 || (value >= 127 && value <= 160)) return false;
  if (value >= 0xd800 && value <= 0xdfff) return false;
  return !/^[\p{C}\p{Z}\p{M}]$/u.test(String.fromCodePoint(value));
}

/** A character as it should appear inside quotes in running text. */
export function showChar(value: number): string {
  return isPrintable(value) ? String.fromCodePoint(value) : hexCode(value);
}

function describeChar(node: CharNode): string {
  const named = NAMED_CHARS[node.value];
  if (named) return named;
  if (!isPrintable(node.value)) return `the character ${hexCode(node.value)}`;
  const ch = String.fromCodePoint(node.value);
  const viaCode = node.kind === "hex" || node.kind === "unicode" || node.kind === "octal" || node.kind === "control-letter";
  return viaCode ? `the character "${ch}" (${hexCode(node.value)})` : `the character "${ch}"`;
}

function describeProperty(property: string): string {
  const eq = property.indexOf("=");
  if (eq !== -1) {
    const name = property.slice(0, eq);
    const value = property.slice(eq + 1).replace(/_/g, " ");
    if (name === "Script" || name === "sc") return `a character in the ${value} script`;
    if (name === "Script_Extensions" || name === "scx") return `a character used in the ${value} script`;
    if (name === "General_Category" || name === "gc") return PROPERTY_NAMES[property.slice(eq + 1)] ?? `a character in the Unicode category ${value}`;
    return `a character whose Unicode property ${name} is ${value}`;
  }
  return PROPERTY_NAMES[property] ?? `a character with the Unicode property ${property}`;
}

function describeSet(node: SetNode): string {
  switch (node.kind) {
    case "digit":
      return node.negate ? "any character that is not a digit" : "a digit (0–9)";
    case "word":
      return node.negate ? "any character that is not a word character" : "a word character (a–z, A–Z, 0–9 or _)";
    case "space":
      return node.negate
        ? "any character that is not whitespace"
        : "a whitespace character (space, tab, line break and other Unicode spaces)";
    case "property": {
      const what = describeProperty(node.property ?? "");
      return node.negate ? `any character that is not ${what}` : what;
    }
  }
}

/** Short form used inside a class list: `"a"`, `a tab`, `a digit`. */
function describeClassItem(item: ClassItem, flags: string): string {
  switch (item.type) {
    case "char": {
      const named = NAMED_CHARS[item.value];
      return named ?? `"${showChar(item.value)}"`;
    }
    case "range":
      return `"${showChar(item.from.value)}" to "${showChar(item.to.value)}"`;
    case "set":
      return describeSet(item);
    case "class":
      return `(${describeClass(item, flags, true)})`;
    case "class-string":
      return item.strings.map((s) => `the string "${s}"`).join(" or ");
    case "class-op":
      return item.op;
  }
}

function describeClass(node: ClassNode, flags: string, nested = false): string {
  if (node.items.length === 0) {
    return node.negate
      ? "any character at all, including line breaks (an empty negated class)"
      : "nothing: an empty class can never match";
  }
  const lead = nested ? (node.negate ? "not one of: " : "one of: ") : node.negate ? "any single character except: " : "any single character from: ";
  const hasOps = node.items.some((i) => i.type === "class-op");
  if (!hasOps) return lead + node.items.map((i) => describeClassItem(i, flags)).join(", ");
  // v-mode set operations read left to right.
  let text = "";
  for (const item of node.items) {
    if (item.type === "class-op") text += item.op === "&&" ? " that is also in " : " but not in ";
    else text += describeClassItem(item, flags);
  }
  return (nested ? (node.negate ? "not " : "") : node.negate ? "any single character that is not " : "any single character that is ") + text;
}

function describeAnchor(node: AnchorNode, flags: string): string {
  const multiline = flags.includes("m");
  switch (node.kind) {
    case "start":
      return multiline ? "the start of a line (position only, matches no characters)" : "the start of the text (position only, matches no characters)";
    case "end":
      return multiline ? "the end of a line (position only, matches no characters)" : "the end of the text (position only, matches no characters)";
    case "word-boundary":
      return "a word boundary: the position between a word character and a non-word character (or an edge of the text)";
    case "non-word-boundary":
      return "a position that is not a word boundary: both sides are word characters, or neither is";
  }
}

function describeBackref(node: BackrefNode): string {
  return typeof node.ref === "number"
    ? `the same text that group ${node.ref} matched most recently`
    : `the same text that the group named "${node.ref}" matched most recently`;
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

/** The quantifier in words, for example "one or more times, as many as possible (greedy)". */
export function describeQuantifier(node: Pick<QuantifiedNode, "min" | "max" | "greedy">): string {
  const { min, max, greedy } = node;
  let text: string;
  if (min === 0 && max === 1) text = "optional (zero or one time)";
  else if (min === 0 && max === Infinity) text = "zero or more times";
  else if (min === 1 && max === Infinity) text = "one or more times";
  else if (max === Infinity) text = `${min} or more times`;
  else if (min === max) text = `exactly ${times(min)}`;
  else text = `between ${min} and ${max} times`;
  if (min === max) return text;
  if (min === 0 && max === 1) return greedy ? `${text}, preferring to match it (greedy)` : `${text}, preferring to skip it (lazy)`;
  return greedy ? `${text}, as many as possible (greedy)` : `${text}, as few as possible (lazy)`;
}

const ORDINALS = ["1st", "2nd", "3rd"];
function ordinal(n: number): string {
  return ORDINALS[n - 1] ?? `${n}th`;
}

class Explainer {
  constructor(
    private readonly src: string,
    private readonly flags: string,
  ) {}

  private item(node: { start: number; end: number }, kind: ExplainKind, text: string, children: ExplainItem[] = []): ExplainItem {
    return {
      key: `${node.start}-${node.end}-${kind}`,
      start: node.start,
      end: node.end,
      source: this.src.slice(node.start, node.end),
      kind,
      text,
      children,
    };
  }

  body(node: DisjunctionNode | AlternativeNode): ExplainItem[] {
    if (node.type === "alternative") return this.alternative(node);
    const count = node.alternatives.length;
    return node.alternatives.map((alt, i) => {
      const children = this.alternative(alt);
      const text =
        alt.elements.length === 0
          ? `${ordinal(i + 1)} alternative of ${count}: nothing (matches the empty string)`
          : `${ordinal(i + 1)} alternative of ${count}`;
      const item = this.item(alt, "alternative", text, children);
      item.key = `${alt.start}-${alt.end}-alt${i}`;
      return item;
    });
  }

  private alternative(node: AlternativeNode): ExplainItem[] {
    const items: ExplainItem[] = [];
    let run: CharNode[] = [];
    const flush = () => {
      if (run.length === 0) return;
      if (run.length === 1) {
        items.push(this.item(run[0], "literal", this.withCase(describeChar(run[0]), run)));
      } else {
        const text = run.map((c) => showCharInText(c.value)).join("");
        const span = { start: run[0].start, end: run[run.length - 1].end };
        items.push(this.item(span, "literal", this.withCase(`the text "${text}"`, run)));
      }
      run = [];
    };
    for (const element of node.elements) {
      if (element.type === "char" && (isPrintable(element.value) || element.value === 32)) run.push(element);
      else {
        flush();
        items.push(this.element(element));
      }
    }
    flush();
    return items;
  }

  private withCase(text: string, chars: CharNode[]): string {
    if (!this.flags.includes("i")) return text;
    const hasLetter = chars.some((c) => /\p{L}/u.test(String.fromCodePoint(c.value)));
    return hasLetter ? `${text} (upper or lower case)` : text;
  }

  private element(node: ElementNode): ExplainItem {
    switch (node.type) {
      case "quantified": {
        const inner = this.element(node.element);
        const item: ExplainItem = {
          ...inner,
          key: `${node.start}-${node.end}-q`,
          start: node.start,
          end: node.end,
          source: this.src.slice(node.start, node.end),
          text: this.quantifiedText(inner, node),
        };
        if (node.element.type === "group" && node.element.kind === "capturing" && node.max > 1) {
          item.note = "A repeated capturing group keeps only its last repetition. Wrap the whole repetition in a group to capture all of it.";
        }
        if (node.max === 0) item.note = "Repeating zero times means this token never takes part in the match.";
        return item;
      }
      case "char":
        return this.item(node, "literal", this.withCase(describeChar(node), [node]));
      case "set":
        return this.item(node, "set", describeSet(node));
      case "dot":
        return this.item(
          node,
          "set",
          this.flags.includes("s") ? "any character, including line breaks (s flag)" : "any character except a line break",
        );
      case "anchor":
        return this.item(node, "anchor", describeAnchor(node, this.flags));
      case "backref":
        return this.item(node, "backref", describeBackref(node));
      case "class":
        return this.item(node, "class", describeClass(node, this.flags));
      case "group":
        return this.group(node);
    }
  }

  /** Joins a token description and its quantifier. For groups the repeat goes before the colon, next to the group it applies to. */
  private quantifiedText(inner: ExplainItem, node: QuantifiedNode): string {
    const colon = inner.text.indexOf(": ");
    if ((inner.kind !== "group" && inner.kind !== "lookaround") || colon === -1) return `${inner.text}, ${describeQuantifier(node)}`;
    const optional = node.min === 0 && node.max === 1;
    const how = optional ? (node.greedy ? "optional" : "optional (lazy: skipped when possible)") : `repeated ${describeQuantifier(node)}`;
    return `${inner.text.slice(0, colon)}, ${how}${inner.text.slice(colon)}`;
  }

  private group(node: GroupNode): ExplainItem {
    const children = this.body(node.body);
    const empty = node.body.type === "alternative" && node.body.elements.length === 0;
    switch (node.kind) {
      case "capturing": {
        const title = node.name ? `capturing group ${node.number}, named "${node.name}"` : `capturing group ${node.number}`;
        const item = this.item(node, "group", `${title}: remembers the text it matches${empty ? " (empty, so it always captures an empty string)" : ""}`, children);
        item.group = node.number;
        return item;
      }
      case "non-capturing": {
        let text = "non-capturing group: groups these tokens without remembering the match";
        if (node.modifiers) {
          const parts: string[] = [];
          if (node.modifiers.add) parts.push(`${[...node.modifiers.add].join(", ")} switched on`);
          if (node.modifiers.remove) parts.push(`${[...node.modifiers.remove].join(", ")} switched off`);
          text = `non-capturing group with flags changed inside it (${parts.join("; ")})`;
        }
        return this.item(node, "group", text, children);
      }
      case "lookahead":
        return this.item(node, "lookaround", "positive lookahead: what follows this position must match the contents, but it is not consumed", children);
      case "negative-lookahead":
        return this.item(node, "lookaround", "negative lookahead: what follows this position must not match the contents", children);
      case "lookbehind":
        return this.item(node, "lookaround", "positive lookbehind: what comes just before this position must match the contents", children);
      case "negative-lookbehind":
        return this.item(node, "lookaround", "negative lookbehind: what comes just before this position must not match the contents", children);
    }
  }
}

/** Characters inside a quoted run of text: spaces stay spaces, everything else is shown as itself. */
function showCharInText(value: number): string {
  return String.fromCodePoint(value);
}

/**
 * Explains a parsed pattern in plain language, token by token.
 * The result is a tree that mirrors the nesting of groups and alternatives.
 */
export function explain(ast: PatternNode, pattern: string, flags = ""): ExplainItem[] {
  const items = new Explainer(pattern, flags).body(ast.body);
  if (items.length === 0) {
    return [
      {
        key: "empty",
        start: 0,
        end: 0,
        source: "",
        kind: "empty",
        text: "An empty pattern matches the empty string at every position.",
        children: [],
      },
    ];
  }
  return items;
}

/** The deepest explanation line that covers the character at `index`. */
export function explainItemAt(items: ExplainItem[], index: number): ExplainItem | null {
  for (const item of items) {
    if (index >= item.start && index < item.end) return explainItemAt(item.children, index) ?? item;
  }
  return null;
}

/** All lines of the tree in display order. */
export function flattenExplain(items: ExplainItem[], depth = 0, out: { item: ExplainItem; depth: number }[] = []): { item: ExplainItem; depth: number }[] {
  for (const item of items) {
    out.push({ item, depth });
    flattenExplain(item.children, depth + 1, out);
  }
  return out;
}
