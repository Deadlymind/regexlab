/**
 * A forgiving tokenizer used for syntax colouring and bracket matching in the pattern editor.
 * Unlike the parser it never throws, so a half-typed pattern is still coloured.
 */

export type TokenType =
  | "literal"
  | "escape" // \n, \x41, \., …
  | "set" // \d, \w, \p{…} and the dot
  | "anchor" // ^, $, \b, \B
  | "quantifier"
  | "alternation"
  | "group" // ( … ) including prefixes such as (?: and (?<name>
  | "class" // [ … ] brackets
  | "class-char" // a literal inside a class
  | "class-range" // the hyphen of a range, or a v-mode set operator
  | "backref";

export interface Token {
  start: number;
  end: number;
  type: TokenType;
  /** Index of the token that opens or closes the same bracket pair. */
  pair?: number;
  /** Capturing groups: the group number. */
  group?: number;
  /** True for the opening half of a bracket pair. */
  open?: boolean;
  /** An opening bracket that is never closed, or a closing one with no opener. */
  unmatched?: boolean;
}

const HEX2 = /[0-9a-fA-F]{2}/y;
const HEX4 = /[0-9a-fA-F]{4}/y;
const BRACED = /\{[^}]*\}/y;
const QUANT = /\{\d+(?:,\d*)?\}/y;
const GROUP_PREFIX = /\((?:\?(?::|=|!|<=|<!|<[^>()]*>|[ims]*(?:-[ims]*)?:))?/y;

function matchAt(re: RegExp, src: string, at: number): number {
  re.lastIndex = at;
  return re.test(src) ? re.lastIndex : -1;
}

/** End index of the escape that starts with the backslash at `i`. */
function escapeEnd(src: string, i: number): number {
  const c = src[i + 1];
  if (c === undefined) return i + 1;
  let end = -1;
  if (c === "x") end = matchAt(HEX2, src, i + 2);
  else if (c === "u") end = src[i + 2] === "{" ? matchAt(BRACED, src, i + 2) : matchAt(HEX4, src, i + 2);
  else if (c === "p" || c === "P" || c === "q") end = src[i + 2] === "{" ? matchAt(BRACED, src, i + 2) : -1;
  else if (c === "k") end = src[i + 2] === "<" ? src.indexOf(">", i + 3) + 1 || -1 : -1;
  else if (c === "c") end = /[A-Za-z]/.test(src[i + 2] ?? "") ? i + 3 : -1;
  else if (c >= "1" && c <= "9") {
    end = i + 2;
    while (src[end] >= "0" && src[end] <= "9") end++;
  }
  if (end !== -1) return end;
  return i + 1 + (src.codePointAt(i + 1)! > 0xffff ? 2 : 1);
}

function escapeType(src: string, i: number, inClass: boolean): TokenType {
  const c = src[i + 1];
  if (c === undefined) return "escape";
  if ("dDwWsSpP".includes(c)) return "set";
  if (inClass) return "escape";
  if (c === "b" || c === "B") return "anchor";
  if (c === "k" || (c >= "1" && c <= "9")) return "backref";
  return "escape";
}

export function tokenize(src: string, flags = ""): Token[] {
  const nestedClasses = flags.includes("v");
  const tokens: Token[] = [];
  const groupStack: number[] = [];
  let groupNumber = 0;
  let i = 0;

  const add = (token: Token): number => tokens.push(token) - 1;

  const readClass = (): void => {
    const classStack: number[] = [];
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") {
        const end = escapeEnd(src, i);
        add({ start: i, end, type: escapeType(src, i, true) });
        i = end;
      } else if (c === "[" && (classStack.length === 0 || nestedClasses)) {
        const end = src[i + 1] === "^" ? i + 2 : i + 1;
        classStack.push(add({ start: i, end, type: "class", open: true }));
        i = end;
      } else if (c === "]") {
        const open = classStack.pop()!;
        const close = add({ start: i, end: i + 1, type: "class", pair: open });
        tokens[open].pair = close;
        i++;
        if (classStack.length === 0) return;
      } else if (nestedClasses && (src.startsWith("&&", i) || src.startsWith("--", i))) {
        add({ start: i, end: i + 2, type: "class-range" });
        i += 2;
      } else if (c === "-" && tokens[tokens.length - 1]?.type !== "class" && src[i + 1] !== "]" && i + 1 < src.length) {
        add({ start: i, end: i + 1, type: "class-range" });
        i++;
      } else {
        const end = i + (src.codePointAt(i)! > 0xffff ? 2 : 1);
        add({ start: i, end, type: "class-char" });
        i = end;
      }
    }
    for (const open of classStack) tokens[open].unmatched = true;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      const end = escapeEnd(src, i);
      add({ start: i, end, type: escapeType(src, i, false) });
      i = end;
    } else if (c === "[") {
      readClass();
    } else if (c === "(") {
      const end = matchAt(GROUP_PREFIX, src, i);
      const prefix = src.slice(i, end);
      const capturing = prefix === "(" ? src[i + 1] !== "?" : prefix.startsWith("(?<") && prefix.endsWith(">");
      const token: Token = { start: i, end, type: "group", open: true };
      if (capturing) token.group = ++groupNumber;
      groupStack.push(add(token));
      i = end;
    } else if (c === ")") {
      const open = groupStack.pop();
      const token: Token = { start: i, end: i + 1, type: "group" };
      if (open === undefined) token.unmatched = true;
      else {
        token.pair = open;
        if (tokens[open].group !== undefined) token.group = tokens[open].group;
      }
      const close = add(token);
      if (open !== undefined) tokens[open].pair = close;
      i++;
    } else if (c === "|") {
      add({ start: i, end: i + 1, type: "alternation" });
      i++;
    } else if (c === "^" || c === "$") {
      add({ start: i, end: i + 1, type: "anchor" });
      i++;
    } else if (c === ".") {
      add({ start: i, end: i + 1, type: "set" });
      i++;
    } else if (c === "*" || c === "+" || c === "?" || (c === "{" && matchAt(QUANT, src, i) !== -1)) {
      let end = c === "{" ? matchAt(QUANT, src, i) : i + 1;
      if (src[end] === "?") end++;
      add({ start: i, end, type: "quantifier" });
      i = end;
    } else {
      const end = i + (src.codePointAt(i)! > 0xffff ? 2 : 1);
      const last = tokens[tokens.length - 1];
      if (last?.type === "literal" && last.end === i) last.end = end;
      else add({ start: i, end, type: "literal" });
      i = end;
    }
  }
  for (const open of groupStack) tokens[open].unmatched = true;
  return tokens;
}

/**
 * Finds the bracket pair touching the caret: the bracket just before it, or failing that the one just after.
 * Returns the two token indexes, or null when the caret is not next to a matched bracket.
 */
export function bracketPairAt(tokens: Token[], caret: number): [number, number] | null {
  let found = -1;
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    if ((token.type !== "group" && token.type !== "class") || token.pair === undefined) continue;
    if (token.end === caret) {
      found = t;
      break;
    }
    if (token.start === caret && found === -1) found = t;
  }
  if (found === -1) return null;
  const pair = tokens[found].pair!;
  return found < pair ? [found, pair] : [pair, found];
}
