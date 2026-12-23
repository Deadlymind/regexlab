import { locale, plural, t } from "../../i18n";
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
import { flagsInside } from "./ast";
import { hasTwin, isCaseProperty, mindsCase, oddLettersIn, openRefs } from "./traits";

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

/** One of the two halves in which characters above U+FFFF are stored. */
const isHalf = (value: number) => value >= 0xd800 && value <= 0xdfff;

/** True for characters that can be shown as themselves. */
function isPrintable(value: number): boolean {
  if (value <= 32 || (value >= 127 && value <= 160)) return false;
  if (isHalf(value)) return false;
  return !/^[\p{C}\p{Z}\p{M}]$/u.test(String.fromCodePoint(value));
}

/** A character as it should appear inside quotes in running text. */
export function showChar(value: number): string {
  return isPrintable(value) ? String.fromCodePoint(value) : hexCode(value);
}

function describeChar(node: CharNode): string {
  const named = NAMED_CHARS[node.value];
  if (named) return t(named);
  if (isHalf(node.value)) return t("half of a character pair ({value})", { value: hexCode(node.value) });
  if (!isPrintable(node.value)) return t("the character {value}", { value: hexCode(node.value) });
  const ch = String.fromCodePoint(node.value);
  const viaCode = node.kind === "hex" || node.kind === "unicode" || node.kind === "octal" || node.kind === "control-letter";
  const description = t('the character "{value}"', { value: ch });
  return viaCode ? `${description} (${hexCode(node.value)})` : description;
}

function describeProperty(property: string): string {
  const eq = property.indexOf("=");
  if (eq !== -1) {
    const name = property.slice(0, eq);
    const value = property.slice(eq + 1).replace(/_/g, " ");
    if (name === "Script" || name === "sc") return t("a character in the {value} script", { value });
    if (name === "Script_Extensions" || name === "scx") return t("a character used in the {value} script", { value });
    if (name === "General_Category" || name === "gc") return Object.hasOwn(PROPERTY_NAMES, property.slice(eq + 1))
      ? t(PROPERTY_NAMES[property.slice(eq + 1)])
      : t("a character in the Unicode category {value}", { value });
    return t("a character whose Unicode property {name} is {value}", { name, value });
  }
  return Object.hasOwn(PROPERTY_NAMES, property) ? t(PROPERTY_NAMES[property]) : t("a character with the Unicode property {value}", { value: property });
}

function describeSet(node: SetNode): string {
  switch (node.kind) {
    case "digit":
      return node.negate ? t("any character that is not a digit") : t("a digit (0–9)");
    case "word":
      return node.negate ? t("any character that is not a word character") : t("a word character (a–z, A–Z, 0–9 or _)");
    case "space":
      return node.negate
        ? t("any character that is not whitespace")
        : t("a whitespace character (space, tab, line break and other Unicode spaces)");
    case "property": {
      const what = describeProperty(node.property ?? "");
      return node.negate ? t("any character that is not {value}", { value: what }) : what;
    }
  }
}

/** Short form used inside a class list: `"a"`, `a tab`, `a digit`. */
function describeClassItem(item: ClassItem, flags: string): string {
  switch (item.type) {
    case "char": {
      const named = NAMED_CHARS[item.value];
      if (isHalf(item.value)) return t("half of a character pair ({value})", { value: hexCode(item.value) });
      return named ? t(named) : `"${showChar(item.value)}"`;
    }
    case "range":
      return t('"{from}" to "{to}"', { from: showChar(item.from.value), to: showChar(item.to.value) });
    case "set":
      return describeSet(item);
    case "class":
      return `(${describeClass(item, flags, true)})`;
    case "class-string":
      return item.strings.map((value) => t('the string "{value}"', { value })).join(` ${t("or")} `);
    case "class-op":
      return item.op;
  }
}

/** The members of a class in words. Without the u flag an emoji stands there as its two halves. */
function describeMembers(items: readonly ClassItem[], flags: string): string[] {
  const texts: string[] = [];
  items.forEach((item, index) => {
    const next = items[index + 1];
    const isPair = (one?: ClassItem, two?: ClassItem) => one?.type === "char" && two?.type === "char" && one.kind === "literal" && two.kind === "literal" && one.value >= 0xd800 && one.value <= 0xdbff && two.value >= 0xdc00 && two.value <= 0xdfff;
    if (isPair(items[index - 1], item)) return;
    if (item.type === "char" && next?.type === "char" && isPair(item, next)) texts.push(t('either half of "{value}" (without the u flag)', { value: String.fromCharCode(item.value, next.value) }));
    else texts.push(describeClassItem(item, flags));
  });
  return texts;
}

function describeClass(node: ClassNode, flags: string, nested = false): string {
  if (node.items.length === 0) {
    return node.negate
      ? t("any character at all, including line breaks (an empty negated class)")
      : t("nothing: an empty class can never match");
  }
  const lead = nested ? (node.negate ? "not one of: " : "one of: ") : node.negate ? "any single character except: " : "any single character from: ";
  const hasOps = node.items.some((i) => i.type === "class-op");
  if (!hasOps) return t(lead.trim()) + " " + describeMembers(node.items, flags).join(", ");
  // v-mode set operations read left to right.
  let text = "";
  for (const item of node.items) {
    if (item.type === "class-op") text += ` ${t(item.op === "&&" ? "that is also in" : "but not in")} `;
    else text += describeClassItem(item, flags);
  }
  if (nested) return node.negate ? t("not {value}", { value: text }) : text;
  return t(node.negate ? "any single character that is not" : "any single character that is") + " " + text;
}

function describeAnchor(node: AnchorNode, flags: string): string {
  const multiline = flags.includes("m");
  switch (node.kind) {
    case "start":
      return multiline ? t("the start of a line (position only, matches no characters)") : t("the start of the text (position only, matches no characters)");
    case "end":
      return multiline ? t("the end of a line (position only, matches no characters)") : t("the end of the text (position only, matches no characters)");
    case "word-boundary":
      return t("a word boundary: the position between a word character and a non-word character (or an edge of the text)");
    case "non-word-boundary":
      return t("a position that is not a word boundary: both sides are word characters, or neither is");
  }
}

function describeBackref(node: BackrefNode): string {
  return typeof node.ref === "number"
    ? t("the same text that group {group} matched most recently", { group: node.ref })
    : t('the same text that the group named "{group}" matched most recently', { group: node.ref });
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

/** The quantifier in words, for example "one or more times, as many as possible (greedy)". */
export function describeQuantifier(node: Pick<QuantifiedNode, "min" | "max" | "greedy">): string {
  const { min, max, greedy } = node;
  if (locale() !== "en") {
    if (min === 0 && max === 1) return t(greedy
      ? "optional (zero or one time), preferring to match it (greedy)"
      : "optional (zero or one time), preferring to skip it (lazy)");
    if (min === max) return plural(min, "exactly {n} time", "exactly {n} times", { n: min });
    const timesText = max === Infinity
      ? min === 0 ? t("zero or more times") : min === 1 ? t("one or more times") : plural(min, "{n} or more times", "{n} or more times", { n: min })
      : plural(max, "between {min} and {max} times", "between {min} and {max} times", { min, max });
    return timesText + t(greedy ? ", as many as possible (greedy)" : ", as few as possible (lazy)");
  }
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

const REMARKS = {
  repeated: "A repeated capturing group keeps only its last repetition. Wrap the whole repetition in a group to capture all of it.",
  never: "Repeating zero times means this token never takes part in the match.",
  openRef: "While its group holds no text, a backreference takes no character and never fails.",
  odd: "With the flags i and u together, s also stands for ſ (U+017F) and k for the Kelvin sign (U+212A).",
  bothCases: "With the i flag it takes letters of both cases all the same.",
};

class Explainer {
  /** The back-references that can be reached before their group has taken anything. */
  private readonly open: ReadonlySet<BackrefNode>;

  constructor(
    ast: PatternNode,
    private readonly src: string,
    /** The flags that count at the moment. A group may change them for what it holds. */
    private flags: string,
  ) {
    this.open = openRefs(ast);
  }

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
      const label = locale() === "en" ? `${ordinal(i + 1)} alternative of ${count}` : t("Alternative {index} of {count}", { index: i + 1, count });
      const text = alt.elements.length === 0 ? label + t(": nothing (matches the empty string)") : label;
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
        items.push(this.char(run[0]));
      } else {
        const text = run.map((c) => showCharInText(c.value)).join("");
        const span = { start: run[0].start, end: run[run.length - 1].end };
        items.push(this.odd(this.item(span, "literal", this.withCase(t('the text "{value}"', { value: text }), run.some((c) => hasTwin(c.value, this.unicode)))), run));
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

  private get unicode(): boolean {
    return /[uv]/.test(this.flags);
  }

  /** Says that case does not matter, where the i flag is on and there is another case. */
  private withCase(text: string, matters: boolean): string {
    return matters && this.flags.includes("i") ? `${text} ${t("(upper or lower case)")}` : text;
  }

  /** The one thing nobody expects from the i flag: with u it takes two more signs for s and k. */
  private odd(item: ExplainItem, items: readonly ClassItem[]): ExplainItem {
    const has = (one: ClassItem): boolean => {
      if (one.type === "char") return /[sk]/.test(oddLettersIn(one.value).join(""));
      if (one.type === "range") return /[sk]/.test(oddLettersIn(one.from.value, one.to.value).join(""));
      if (one.type === "class") return one.items.some(has);
      return one.type === "set" && one.kind === "word" && !one.negate;
    };
    return this.unicode && this.flags.includes("i") && items.some(has) ? { ...item, note: REMARKS.odd } : item;
  }

  private char(node: CharNode): ExplainItem {
    return this.odd(this.item(node, "literal", this.withCase(describeChar(node), hasTwin(node.value, this.unicode))), [node]);
  }

  private element(node: ElementNode): ExplainItem {
    switch (node.type) {
      case "quantified": {
        const inner = this.element(node.element);
        if (node.element.type === "char" && node.element.value > 0xffff && !this.unicode) {
          inner.text = t('the character "{value}" (without the u flag the repeat applies to its second half only)', { value: String.fromCodePoint(node.element.value) });
        }
        const item: ExplainItem = {
          ...inner,
          key: `${node.start}-${node.end}-q`,
          start: node.start,
          end: node.end,
          source: this.src.slice(node.start, node.end),
          text: this.quantifiedText(inner, node),
        };
        if (node.element.type === "group" && node.element.kind === "capturing" && node.max > 1) item.note = REMARKS.repeated;
        if (node.max === 0) item.note = REMARKS.never;
        return item;
      }
      case "char":
        return this.char(node);
      case "set": {
        const item = this.odd(this.item(node, "set", this.withCase(describeSet(node), isCaseProperty(node) && !node.negate)), [node]);
        // \P{Lu} takes the lower-case letters, and with them their capitals. The v flag reads it the other way round.
        return node.negate && isCaseProperty(node) && this.flags.includes("i") && !this.flags.includes("v") ? { ...item, note: REMARKS.bothCases } : item;
      }
      case "dot":
        return this.item(
          node,
          "set",
          this.flags.includes("s") ? t("any character, including line breaks (s flag)") : t("any character except a line break"),
        );
      case "anchor":
        return this.item(node, "anchor", describeAnchor(node, this.flags));
      case "backref":
        return { ...this.item(node, "backref", this.withCase(describeBackref(node), true)), ...(this.open.has(node) ? { note: REMARKS.openRef } : {}) };
      case "class":
        return this.odd(this.item(node, "class", this.withCase(describeClass(node, this.flags), mindsCase(node, this.unicode))), node.negate ? [] : [node]);
      case "group":
        return this.group(node);
    }
  }

  /** Joins a token description and its quantifier. For groups the repeat goes before the colon, next to the group it applies to. */
  private quantifiedText(inner: ExplainItem, node: QuantifiedNode): string {
    if (locale() !== "en") return `${inner.text} · ${describeQuantifier(node)}`;
    const colon = inner.text.indexOf(": ");
    if ((inner.kind !== "group" && inner.kind !== "lookaround") || colon === -1) return `${inner.text}, ${describeQuantifier(node)}`;
    const optional = node.min === 0 && node.max === 1;
    const how = optional ? (node.greedy ? "optional" : "optional (lazy: skipped when possible)") : `repeated ${describeQuantifier(node)}`;
    return `${inner.text.slice(0, colon)}, ${how}${inner.text.slice(colon)}`;
  }

  private group(node: GroupNode): ExplainItem {
    const outside = this.flags;
    this.flags = flagsInside(node, outside);
    const children = this.body(node.body);
    this.flags = outside;
    const empty = node.body.type === "alternative" && node.body.elements.length === 0;
    switch (node.kind) {
      case "capturing": {
        const title = node.name
          ? t('capturing group {n}, named "{name}": remembers the text it matches', { n: node.number ?? "?", name: node.name })
          : t("capturing group {n}: remembers the text it matches", { n: node.number ?? "?" });
        const item = this.item(node, "group", title + (empty ? " " + t("(empty, so it always captures an empty string)") : ""), children);
        item.group = node.number;
        return item;
      }
      case "non-capturing": {
        let text = t("non-capturing group: groups these tokens without remembering the match");
        if (node.modifiers) {
          const parts: string[] = [];
          if (node.modifiers.add) parts.push(`${[...node.modifiers.add].join(", ")} ${t("switched on")}`);
          if (node.modifiers.remove) parts.push(`${[...node.modifiers.remove].join(", ")} ${t("switched off")}`);
          text = t("non-capturing group with flags changed inside it ({flags})", { flags: parts.join("; ") });
        }
        return this.item(node, "group", text, children);
      }
      case "lookahead":
        return this.item(node, "lookaround", t("positive lookahead: what follows this position must match the contents, but it is not consumed"), children);
      case "negative-lookahead":
        return this.item(node, "lookaround", t("negative lookahead: what follows this position must not match the contents"), children);
      case "lookbehind":
        return this.item(node, "lookaround", t("positive lookbehind: what comes just before this position must match the contents"), children);
      case "negative-lookbehind":
        return this.item(node, "lookaround", t("negative lookbehind: what comes just before this position must not match the contents"), children);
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
  const items = new Explainer(ast, pattern, flags).body(ast.body);
  if (items.length === 0) {
    return [
      {
        key: "empty",
        start: 0,
        end: 0,
        source: "",
        kind: "empty",
        text: t("An empty pattern matches the empty string at every position."),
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
