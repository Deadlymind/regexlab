import { t, locale } from "../../i18n";
import type {
  AlternativeNode,
  AnchorNode,
  AtomNode,
  BackrefNode,
  CharKind,
  CharNode,
  ClassItem,
  ClassNode,
  ClassStringNode,
  DisjunctionNode,
  ElementNode,
  GroupKind,
  GroupNode,
  PatternNode,
  SetNode,
} from "./ast";

/** A syntax error with the place in the pattern where it was found. */
export class RegexSyntaxError extends Error {
  readonly index: number;
  readonly end: number;
  constructor(message: string, index: number, end: number = index + 1) {
    super(message);
    this.name = "RegexSyntaxError";
    this.index = index;
    this.end = Math.max(end, index);
  }
}

const SYNTAX_CHARS = "^$\\.*+?()[]{}|/";
/** Punctuation that may be escaped inside a `v`-mode class. */
const CLASS_SET_PUNCTUATORS = "&-!#%,:;<=>@`~";
/** Characters that must be escaped inside a `v`-mode class. */
const CLASS_SET_SYNTAX = "()[]{}/-|";
const GROUP_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*$/u;
const HEX = /^[0-9a-fA-F]+$/;
/** Deeper nesting than this overflows the stack in the explanation, the diagram and the checks. */
const MAX_DEPTH = 250;

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

/** Counts capturing groups and notes whether any is named, without building a tree. */
function prescan(src: string, unicodeSets: boolean): { count: number; named: boolean } {
  let count = 0;
  let named = false;
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (depth > 0) {
      if (c === "[" && unicodeSets) depth++;
      else if (c === "]") depth--;
      continue;
    }
    if (c === "[") depth = 1;
    else if (c === "(") {
      if (src[i + 1] !== "?") count++;
      else if (src[i + 2] === "<" && src[i + 3] !== "=" && src[i + 3] !== "!") {
        count++;
        named = true;
      }
    }
  }
  return { count, named };
}

class Parser {
  private pos = 0;
  private readonly src: string;
  private readonly unicode: boolean;
  private readonly unicodeSets: boolean;
  private readonly namedGroups: boolean;
  private readonly groupCount: number;
  private readonly groups: GroupNode[] = [];
  private readonly backrefs: BackrefNode[] = [];
  private depth = 0;
  private nest(): void {
    if (++this.depth > MAX_DEPTH) throw new RegexSyntaxError("Pattern is nested too deeply to analyse", 0, this.src.length);
  }

  constructor(src: string, flags: string) {
    this.src = src;
    this.unicodeSets = flags.includes("v");
    this.unicode = this.unicodeSets || flags.includes("u");
    const scan = prescan(src, this.unicodeSets);
    this.groupCount = scan.count;
    this.namedGroups = this.unicode || scan.named;
  }

  parse(): PatternNode {
    const body = this.parseDisjunction();
    if (this.pos < this.src.length) {
      throw new RegexSyntaxError("Unmatched ): there is no group open here. To match a literal bracket, write \\)", this.pos);
    }
    const names = new Set(this.groups.map((g) => g.name).filter((n): n is string => n !== undefined));
    for (const ref of this.backrefs) {
      if (typeof ref.ref === "string" && !names.has(ref.ref)) {
        throw new RegexSyntaxError(t('Invalid named reference: no group is called "{name}"', { name: ref.ref }), ref.start, ref.end);
      }
    }
    return { type: "pattern", start: 0, end: this.src.length, body, groups: this.groups };
  }

  private parseDisjunction(): DisjunctionNode | AlternativeNode {
    const start = this.pos;
    const alternatives = [this.parseAlternative()];
    while (this.src[this.pos] === "|") {
      this.pos++;
      alternatives.push(this.parseAlternative());
    }
    if (alternatives.length === 1) return alternatives[0];
    return { type: "disjunction", start, end: this.pos, alternatives };
  }

  private parseAlternative(): AlternativeNode {
    const start = this.pos;
    const elements: ElementNode[] = [];
    while (this.pos < this.src.length && this.src[this.pos] !== "|" && this.src[this.pos] !== ")") {
      elements.push(this.parseTerm());
    }
    return { type: "alternative", start, end: this.pos, elements };
  }

  private parseTerm(): ElementNode {
    const start = this.pos;
    const c = this.src[this.pos];
    let atom: AtomNode;
    switch (c) {
      case "^":
        this.pos++;
        return { type: "anchor", kind: "start", start, end: this.pos };
      case "$":
        this.pos++;
        return { type: "anchor", kind: "end", start, end: this.pos };
      case "(": {
        const group = this.parseGroup();
        const lookbehind = group.kind === "lookbehind" || group.kind === "negative-lookbehind";
        const lookahead = group.kind === "lookahead" || group.kind === "negative-lookahead";
        // A lookbehind can never be repeated; a lookahead only in legacy (non-Unicode) mode.
        if (lookbehind || (lookahead && this.unicode)) return group;
        atom = group;
        break;
      }
      case ".":
        this.pos++;
        atom = { type: "dot", start, end: this.pos };
        break;
      case "[":
        atom = this.unicodeSets ? this.parseClassV() : this.parseClass();
        break;
      case "\\": {
        const escaped = this.parseEscape();
        if (escaped.type === "anchor") return escaped;
        atom = escaped;
        break;
      }
      case "*":
      case "+":
      case "?":
        throw new RegexSyntaxError(`Nothing to repeat: ${c} needs a token before it. To match a literal ${c}, write \\${c}`, start);
      case "{": {
        if (this.unicode) {
          throw new RegexSyntaxError("Lone { is not allowed with the u or v flag. To match a literal brace, write \\{", start);
        }
        if (this.readBraces(false)) {
          throw new RegexSyntaxError("Nothing to repeat: this {…} quantifier has no token before it", start);
        }
        this.pos++;
        atom = { type: "char", value: 123, kind: "literal", start, end: this.pos };
        break;
      }
      case "}":
      case "]":
        if (this.unicode) {
          throw new RegexSyntaxError(`Lone ${c} is not allowed with the u or v flag. To match it literally, write \\${c}`, start);
        }
        this.pos++;
        atom = { type: "char", value: c.charCodeAt(0), kind: "literal", start, end: this.pos };
        break;
      default:
        atom = this.readLiteral();
    }
    return this.parseQuantifier(atom);
  }

  private readLiteral(): CharNode {
    const start = this.pos;
    const value = this.src.codePointAt(start)!;
    this.pos += value > 0xffff ? 2 : 1;
    return { type: "char", value, kind: "literal", start, end: this.pos };
  }

  /** Reads `{n}`, `{n,}` or `{n,m}` at the current position. Leaves the position alone when `consume` is false. */
  private readBraces(consume: boolean): { min: number; max: number } | null {
    const re = /\{(\d+)(?:(,)(\d*))?\}/y;
    re.lastIndex = this.pos;
    const m = re.exec(this.src);
    if (!m) return null;
    if (consume) this.pos = re.lastIndex;
    const min = Number(m[1]);
    const max = m[2] === undefined ? min : m[3] === "" ? Infinity : Number(m[3]);
    return { min, max };
  }

  private parseQuantifier(atom: AtomNode): ElementNode {
    const qStart = this.pos;
    const c = this.src[this.pos];
    let min: number;
    let max: number;
    if (c === "*") {
      min = 0;
      max = Infinity;
      this.pos++;
    } else if (c === "+") {
      min = 1;
      max = Infinity;
      this.pos++;
    } else if (c === "?") {
      min = 0;
      max = 1;
      this.pos++;
    } else if (c === "{") {
      const braces = this.readBraces(true);
      if (!braces) {
        if (this.unicode) {
          throw new RegexSyntaxError("Incomplete quantifier: expected {n}, {n,} or {n,m}. To match a literal brace, write \\{", qStart);
        }
        return atom;
      }
      min = braces.min;
      max = braces.max;
    } else {
      return atom;
    }
    let greedy = true;
    if (this.src[this.pos] === "?") {
      greedy = false;
      this.pos++;
    }
    if (min > max) {
      throw new RegexSyntaxError(t("Numbers out of order in quantifier: {min} is greater than {max}", { min, max }), qStart, this.pos);
    }
    return {
      type: "quantified",
      element: atom,
      min,
      max,
      greedy,
      quantifier: { start: qStart, end: this.pos },
      start: atom.start,
      end: this.pos,
    };
  }

  private parseGroup(): GroupNode {
    const start = this.pos;
    this.nest();
    this.pos++;
    let kind: GroupKind = "capturing";
    let name: string | undefined;
    let modifiers: GroupNode["modifiers"];
    if (this.src[this.pos] === "?") {
      const next = this.src[this.pos + 1];
      const after = this.src[this.pos + 2];
      if (next === ":") {
        kind = "non-capturing";
        this.pos += 2;
      } else if (next === "=") {
        kind = "lookahead";
        this.pos += 2;
      } else if (next === "!") {
        kind = "negative-lookahead";
        this.pos += 2;
      } else if (next === "<" && after === "=") {
        kind = "lookbehind";
        this.pos += 3;
      } else if (next === "<" && after === "!") {
        kind = "negative-lookbehind";
        this.pos += 3;
      } else if (next === "<") {
        const nameStart = this.pos + 2;
        const close = this.src.indexOf(">", nameStart);
        if (close === -1) {
          throw new RegexSyntaxError("Unterminated group name: a named group is written (?<name>…)", start, this.src.length);
        }
        name = this.src.slice(nameStart, close);
        if (!GROUP_NAME.test(name)) {
          throw new RegexSyntaxError(
            t('Invalid capture group name "{name}": use letters, digits, _ or $, and do not start with a digit', { name }),
            nameStart,
            Math.max(close, nameStart + 1),
          );
        }
        this.pos = close + 1;
      } else {
        const re = /\?([ims]*)(?:-([ims]*))?:/y;
        re.lastIndex = this.pos;
        const m = re.exec(this.src);
        const add = m?.[1] ?? "";
        const remove = m?.[2] ?? "";
        const all = add + remove;
        if (!m || all === "" || new Set(all).size !== all.length) {
          throw new RegexSyntaxError(
            "Invalid group: after (? expected one of ?: ?= ?! ?<= ?<! ?<name> or flag modifiers such as ?i:",
            start,
            Math.min(this.src.length, start + 3),
          );
        }
        kind = "non-capturing";
        modifiers = { add, remove };
        this.pos = re.lastIndex;
      }
    }
    const group: GroupNode = { type: "group", kind, start, end: start, body: { type: "alternative", start, end: start, elements: [] } };
    if (name !== undefined) group.name = name;
    if (modifiers) group.modifiers = modifiers;
    if (kind === "capturing") {
      this.groups.push(group);
      group.number = this.groups.length;
    }
    group.body = this.parseDisjunction();
    if (this.src[this.pos] !== ")") {
      throw new RegexSyntaxError("Unterminated group: this ( is never closed with )", start);
    }
    this.pos++;
    group.end = this.pos;
    this.depth--;
    return group;
  }

  /** An escape outside a character class. The position is on the backslash. */
  private parseEscape(): AtomNode | AnchorNode {
    const start = this.pos;
    if (start + 1 >= this.src.length) {
      throw new RegexSyntaxError("\\ at end of pattern: a backslash must be followed by a character. To match a backslash, write \\\\", start);
    }
    const c = this.src[start + 1];
    switch (c) {
      case "b":
        this.pos += 2;
        return { type: "anchor", kind: "word-boundary", start, end: this.pos };
      case "B":
        this.pos += 2;
        return { type: "anchor", kind: "non-word-boundary", start, end: this.pos };
      case "k":
        if (this.namedGroups) return this.parseNamedBackref();
        break;
      default:
    }
    const set = this.tryParseSet();
    if (set) return set;
    if (isDigit(c)) return this.parseDecimalEscape();
    return this.parseCharEscape(false);
  }

  private parseNamedBackref(): BackrefNode {
    const start = this.pos;
    const close = this.src[start + 2] === "<" ? this.src.indexOf(">", start + 3) : -1;
    if (close === -1) {
      throw new RegexSyntaxError("Invalid named reference: a named backreference is written \\k<name>", start, start + 2);
    }
    const name = this.src.slice(start + 3, close);
    if (!GROUP_NAME.test(name)) {
      throw new RegexSyntaxError(t('Invalid named reference: "{name}" is not a valid group name', { name }), start, close + 1);
    }
    this.pos = close + 1;
    const node: BackrefNode = { type: "backref", ref: name, start, end: this.pos };
    this.backrefs.push(node);
    return node;
  }

  /** `\d \D \w \W \s \S` and, in Unicode mode, `\p{…} \P{…}`. Returns null when the escape is something else. */
  private tryParseSet(): SetNode | null {
    const start = this.pos;
    const c = this.src[start + 1];
    const lower = c.toLowerCase();
    if (lower === "d" || lower === "w" || lower === "s") {
      this.pos += 2;
      const kind = lower === "d" ? "digit" : lower === "w" ? "word" : "space";
      return { type: "set", kind, negate: c !== lower, start, end: this.pos };
    }
    if (lower === "p" && this.unicode) {
      const close = this.src[start + 2] === "{" ? this.src.indexOf("}", start + 3) : -1;
      const property = close === -1 ? "" : this.src.slice(start + 3, close);
      if (!/^[A-Za-z0-9_]+(?:=[A-Za-z0-9_]+)?$/.test(property)) {
        throw new RegexSyntaxError(
          t("Invalid property name: a Unicode property escape is written {simple} or {pair}", { simple: `\\${c}{Name}`, pair: `\\${c}{Name=Value}` }),
          start,
          close === -1 ? start + 2 : close + 1,
        );
      }
      this.pos = close + 1;
      return { type: "set", kind: "property", negate: c === "P", property, start, end: this.pos };
    }
    return null;
  }

  /** `\0`, backreferences such as `\2`, and legacy octal escapes. */
  private parseDecimalEscape(): AtomNode {
    const start = this.pos;
    const first = this.src[start + 1];
    if (first === "0" && !isDigit(this.src[start + 2])) {
      this.pos += 2;
      return { type: "char", value: 0, kind: "null", start, end: this.pos };
    }
    if (first !== "0") {
      let end = start + 1;
      while (isDigit(this.src[end])) end++;
      const n = Number(this.src.slice(start + 1, end));
      if (this.unicode || n <= this.groupCount) {
        if (n > this.groupCount) {
          throw new RegexSyntaxError(
            locale() === "en" ? `Invalid reference: \\${n} points at group ${n}, but the pattern has ${this.groupCount === 0 ? "no capturing groups" : `only ${this.groupCount}`}` : t("Invalid reference {ref}. Capturing groups: {count}", { ref: `\\${n}`, count: this.groupCount }),
            start,
            end,
          );
        }
        this.pos = end;
        const node: BackrefNode = { type: "backref", ref: n, start, end };
        this.backrefs.push(node);
        return node;
      }
    }
    return this.parseLegacyOctal();
  }

  /** Legacy octal escape (`\101`), or `\8` and `\9` which match the digit itself. Not allowed in Unicode mode. */
  private parseLegacyOctal(): CharNode {
    const start = this.pos;
    if (this.unicode) {
      throw new RegexSyntaxError("Invalid escape: octal escapes are not allowed with the u or v flag. Use \\xHH or \\u{…}", start, start + 2);
    }
    const first = this.src[start + 1];
    if (first >= "8") {
      this.pos += 2;
      return { type: "char", value: first.charCodeAt(0), kind: "identity", start, end: this.pos };
    }
    const maxDigits = first <= "3" ? 3 : 2;
    let end = start + 1;
    while (end - start - 1 < maxDigits && this.src[end] >= "0" && this.src[end] <= "7") end++;
    this.pos = end;
    return { type: "char", value: parseInt(this.src.slice(start + 1, end), 8), kind: "octal", start, end };
  }

  /** Escapes that stand for one character. The position is on the backslash. */
  private parseCharEscape(inClass: boolean): CharNode {
    const start = this.pos;
    const c = this.src[start + 1];
    const make = (value: number, kind: CharKind, length: number): CharNode => {
      this.pos = start + length;
      return { type: "char", value, kind, start, end: this.pos };
    };
    switch (c) {
      case "t":
        return make(9, "control", 2);
      case "n":
        return make(10, "control", 2);
      case "v":
        return make(11, "control", 2);
      case "f":
        return make(12, "control", 2);
      case "r":
        return make(13, "control", 2);
      case "c": {
        const letter = this.src[start + 2] ?? "";
        if (/^[A-Za-z]$/.test(letter) || (inClass && !this.unicode && /^[0-9_]$/.test(letter))) {
          return make(letter.charCodeAt(0) % 32, "control-letter", 3);
        }
        if (this.unicode) {
          throw new RegexSyntaxError("Invalid escape: \\c must be followed by a letter, as in \\cJ", start, start + 2);
        }
        // Legacy mode: the backslash is taken literally and `c` is read again as an ordinary character.
        return make(92, "literal", 1);
      }
      case "x": {
        const hex = this.src.slice(start + 2, start + 4);
        if (hex.length === 2 && HEX.test(hex)) return make(parseInt(hex, 16), "hex", 4);
        if (this.unicode) {
          throw new RegexSyntaxError("Invalid escape: \\x must be followed by two hex digits, as in \\x41", start, start + 2);
        }
        return make(120, "identity", 2);
      }
      case "u": {
        if (this.unicode && this.src[start + 2] === "{") {
          const close = this.src.indexOf("}", start + 3);
          const hex = close === -1 ? "" : this.src.slice(start + 3, close);
          const value = HEX.test(hex) ? parseInt(hex, 16) : NaN;
          if (!(value <= 0x10ffff)) {
            throw new RegexSyntaxError("Invalid Unicode escape: \\u{…} takes a hex code point up to 10FFFF", start, close === -1 ? start + 3 : close + 1);
          }
          return make(value, "unicode", close + 1 - start);
        }
        const hex = this.src.slice(start + 2, start + 6);
        if (hex.length === 4 && HEX.test(hex)) {
          const value = parseInt(hex, 16);
          const low = this.src.slice(start + 6, start + 12);
          if (this.unicode && value >= 0xd800 && value <= 0xdbff && /^\\u[dD][c-fC-F][0-9a-fA-F]{2}$/.test(low)) {
            const trail = parseInt(low.slice(2), 16);
            return make((value - 0xd800) * 0x400 + (trail - 0xdc00) + 0x10000, "unicode", 12);
          }
          return make(value, "unicode", 6);
        }
        if (this.unicode) {
          throw new RegexSyntaxError("Invalid Unicode escape: use \\uHHHH (four hex digits) or \\u{H…}", start, start + 2);
        }
        return make(117, "identity", 2);
      }
      default: {
        const value = this.src.codePointAt(start + 1)!;
        const length = value > 0xffff ? 3 : 2;
        if (this.unicode) {
          const allowed =
            SYNTAX_CHARS.includes(c) || (inClass && c === "-") || (inClass && this.unicodeSets && CLASS_SET_PUNCTUATORS.includes(c));
          if (!allowed) {
            throw new RegexSyntaxError(
              t("Invalid escape: {escape} has no meaning with the u or v flag. Remove the backslash to match the character itself", { escape: "\\" + String.fromCodePoint(value) }),
              start,
              start + length,
            );
          }
        }
        return make(value, "identity", length);
      }
    }
  }

  /** One member of a class: an escape or a literal character. */
  private parseClassAtom(): CharNode | SetNode {
    const start = this.pos;
    if (this.src[start] !== "\\") {
      if (this.unicode) return this.readLiteral();
      // Legacy mode works in UTF-16 code units, which matters for ranges: [😀-😎] is read as four separate units.
      this.pos++;
      return { type: "char", value: this.src.charCodeAt(start), kind: "literal", start, end: this.pos };
    }
    if (start + 1 >= this.src.length) {
      throw new RegexSyntaxError("\\ at end of pattern: a backslash must be followed by a character", start);
    }
    const c = this.src[start + 1];
    const set = this.tryParseSet();
    if (set) return set;
    if (c === "b") {
      this.pos += 2;
      return { type: "char", value: 8, kind: "control", start, end: this.pos };
    }
    if (isDigit(c)) {
      if (c === "0" && !isDigit(this.src[start + 2])) {
        this.pos += 2;
        return { type: "char", value: 0, kind: "null", start, end: this.pos };
      }
      return this.parseLegacyOctal();
    }
    return this.parseCharEscape(true);
  }

  private parseClass(): ClassNode {
    const start = this.pos;
    this.pos++;
    let negate = false;
    if (this.src[this.pos] === "^") {
      negate = true;
      this.pos++;
    }
    const items: ClassItem[] = [];
    for (;;) {
      if (this.pos >= this.src.length) {
        throw new RegexSyntaxError("Unterminated character class: this [ is never closed with ]. To match a literal bracket, write \\[", start);
      }
      if (this.src[this.pos] === "]") {
        this.pos++;
        break;
      }
      const item = this.parseClassAtom();
      if (this.src[this.pos] === "-" && this.pos + 1 < this.src.length && this.src[this.pos + 1] !== "]") {
        const dash = this.pos;
        this.pos++;
        const to = this.parseClassAtom();
        if (item.type === "char" && to.type === "char") {
          if (item.value > to.value) {
            throw new RegexSyntaxError(
              t("Range out of order in character class: {range} runs backwards", { range: this.src.slice(item.start, to.end) }),
              item.start,
              to.end,
            );
          }
          items.push({ type: "range", from: item, to, start: item.start, end: to.end });
        } else {
          if (this.unicode) {
            throw new RegexSyntaxError(
              "Invalid character class: a range cannot start or end with a class such as \\d. Escape the hyphen as \\-",
              item.start,
              to.end,
            );
          }
          items.push(item, { type: "char", value: 45, kind: "literal", start: dash, end: dash + 1 }, to);
        }
      } else {
        items.push(item);
      }
    }
    return { type: "class", negate, items, start, end: this.pos };
  }

  /** A class written with the `v` flag: may nest, hold strings (`\q{…}`), and use `&&` and `--`. */
  private parseClassV(): ClassNode {
    const start = this.pos;
    this.nest();
    this.pos++;
    let negate = false;
    if (this.src[this.pos] === "^") {
      negate = true;
      this.pos++;
    }
    const items: ClassItem[] = [];
    for (;;) {
      if (this.pos >= this.src.length) {
        throw new RegexSyntaxError("Unterminated character class: this [ is never closed with ]", start);
      }
      const c = this.src[this.pos];
      if (c === "]") {
        this.pos++;
        break;
      }
      if (this.src.startsWith("&&", this.pos) || this.src.startsWith("--", this.pos)) {
        const op = this.src.slice(this.pos, this.pos + 2) as "&&" | "--";
        const last = items[items.length - 1];
        if (!last || last.type === "class-op") {
          throw new RegexSyntaxError(t("Invalid set operation: {op} needs a class or character on both sides", { op: op }), this.pos, this.pos + 2);
        }
        items.push({ type: "class-op", op, start: this.pos, end: this.pos + 2 });
        this.pos += 2;
        continue;
      }
      if (c === "[") {
        items.push(this.parseClassV());
        continue;
      }
      if (this.src.startsWith("\\q{", this.pos)) {
        items.push(this.parseClassString());
        continue;
      }
      const item = this.parseClassAtomV();
      if (this.src[this.pos] === "-" && this.src[this.pos + 1] !== "-") {
        this.pos++;
        if (this.pos >= this.src.length || this.src[this.pos] === "]") {
          throw new RegexSyntaxError("Invalid character class: with the v flag a literal hyphen must be escaped as \\-", this.pos - 1);
        }
        const to = this.parseClassAtomV();
        if (item.type !== "char" || to.type !== "char") {
          throw new RegexSyntaxError("Invalid character class: a range cannot start or end with a class such as \\d", item.start, to.end);
        }
        if (item.value > to.value) {
          throw new RegexSyntaxError(t("Range out of order in character class: {range} runs backwards", { range: this.src.slice(item.start, to.end) }), item.start, to.end);
        }
        items.push({ type: "range", from: item, to, start: item.start, end: to.end });
      } else {
        items.push(item);
      }
    }
    const ops = items.filter((i) => i.type === "class-op");
    if (ops.length > 0) {
      // A class with set operations is a chain of single operands joined by one kind of operator.
      const shape = "Invalid set operation: with && or --, each side must be one character, an escape such as \\p{L}, or a nested class in [ ]";
      items.forEach((item, i) => {
        const expectOp = i % 2 === 1;
        if (expectOp !== (item.type === "class-op") || item.type === "range") throw new RegexSyntaxError(shape, item.start, item.end);
      });
      const last = items[items.length - 1];
      if (last.type === "class-op") throw new RegexSyntaxError(t("Invalid set operation: {op} needs a class or character on both sides", { op: last.op }), last.start, last.end);
      const mixed = ops.find((op) => op.type === "class-op" && ops[0].type === "class-op" && op.op !== ops[0].op);
      if (mixed) throw new RegexSyntaxError("Invalid set operation: && and -- cannot be mixed in one class. Use a nested class to combine them", mixed.start, mixed.end);
    }
    this.depth--;
    return { type: "class", negate, items, start, end: this.pos };
  }

  private parseClassAtomV(): CharNode | SetNode {
    const c = this.src[this.pos];
    if (c !== "\\" && CLASS_SET_SYNTAX.includes(c)) {
      throw new RegexSyntaxError(t("Invalid character in character class: with the v flag, {char} must be escaped as {escape}", { char: c, escape: "\\" + c }), this.pos);
    }
    return this.parseClassAtom();
  }

  private parseClassString(): ClassStringNode {
    const start = this.pos;
    const close = this.src.indexOf("}", start + 3);
    if (close === -1) {
      throw new RegexSyntaxError("Unterminated \\q{…}: missing closing }", start, start + 3);
    }
    this.pos = close + 1;
    return { type: "class-string", strings: this.src.slice(start + 3, close).split("|"), start, end: this.pos };
  }
}

/**
 * Parses a JavaScript regular expression pattern (the part between the slashes).
 * Throws {@link RegexSyntaxError} with the position of the problem when the pattern is invalid.
 */
export function parse(pattern: string, flags = ""): PatternNode {
  return new Parser(pattern, flags).parse();
}

export type ParseOutcome = { ok: true; ast: PatternNode } | { ok: false; message: string; index: number; end: number };

/** Like {@link parse}, but returns the error instead of throwing it. */
export function tryParse(pattern: string, flags = ""): ParseOutcome {
  try {
    return { ok: true, ast: parse(pattern, flags) };
  } catch (error) {
    if (error instanceof RegexSyntaxError) return { ok: false, message: t(error.message), index: error.index, end: error.end };
    // Thousands of nested groups overflow the stack. Thrown on, this took the whole page down, and since the
    // pattern is saved as the draft it did so again on every visit.
    if (error instanceof RangeError) return { ok: false, message: t("Pattern is nested too deeply to analyse"), index: 0, end: pattern.length };
    throw error;
  }
}

/** Strips the engine's boilerplate from a native `SyntaxError` message, leaving the reason. */
export function cleanNativeMessage(message: string): string {
  const cleaned = message.replace(/^Invalid regular expression:\s*/, "");
  // Chromium: "/pattern/flags: Reason". The pattern may itself contain ": ", so take the text after the last one.
  const cut = cleaned.lastIndexOf(": ");
  return cut === -1 ? cleaned : cleaned.slice(cut + 2);
}
