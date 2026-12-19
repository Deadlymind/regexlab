/**
 * Replacement templates, following the rules of `String.prototype.replace`:
 * `$1`, `$<name>`, `$&`, `` $` ``, `$'` and `$$`.
 */

export type TemplateToken =
  | { type: "text"; value: string }
  | { type: "group"; number: number; raw: string }
  | { type: "named"; name: string; raw: string }
  | { type: "match"; raw: string }
  | { type: "before"; raw: string }
  | { type: "after"; raw: string }
  | { type: "dollar"; raw: string };

/**
 * Splits a replacement string into literal text and substitution tokens.
 * `groupCount` and `hasNamedGroups` decide which `$…` sequences are tokens, exactly as the engine does:
 * `$3` in a pattern with two groups is literal text.
 */
export function parseTemplate(template: string, groupCount: number, hasNamedGroups: boolean): TemplateToken[] {
  const tokens: TemplateToken[] = [];
  let text = "";
  const flush = () => {
    if (text) tokens.push({ type: "text", value: text });
    text = "";
  };
  let i = 0;
  while (i < template.length) {
    const c = template[i];
    const next = template[i + 1];
    if (c !== "$" || next === undefined) {
      text += c;
      i++;
      continue;
    }
    if (next === "$") {
      flush();
      tokens.push({ type: "dollar", raw: "$$" });
      i += 2;
    } else if (next === "&") {
      flush();
      tokens.push({ type: "match", raw: "$&" });
      i += 2;
    } else if (next === "`") {
      flush();
      tokens.push({ type: "before", raw: "$`" });
      i += 2;
    } else if (next === "'") {
      flush();
      tokens.push({ type: "after", raw: "$'" });
      i += 2;
    } else if (next >= "0" && next <= "9") {
      const third = template[i + 2];
      const two = third !== undefined && third >= "0" && third <= "9" ? Number(next + third) : NaN;
      const one = Number(next);
      if (two >= 1 && two <= groupCount) {
        flush();
        tokens.push({ type: "group", number: two, raw: template.slice(i, i + 3) });
        i += 3;
      } else if (one >= 1 && one <= groupCount) {
        flush();
        tokens.push({ type: "group", number: one, raw: template.slice(i, i + 2) });
        i += 2;
      } else {
        text += c;
        i++;
      }
    } else if (next === "<" && hasNamedGroups) {
      const close = template.indexOf(">", i + 2);
      if (close === -1) {
        text += c;
        i++;
      } else {
        flush();
        tokens.push({ type: "named", name: template.slice(i + 2, close), raw: template.slice(i, close + 1) });
        i = close + 1;
      }
    } else {
      text += c;
      i++;
    }
  }
  flush();
  return tokens;
}

export interface TemplateMatch {
  /** The whole match. */
  text: string;
  index: number;
  /** The string that was searched. */
  input: string;
  /** Captures by number: `groups[0]` is group 1. Undefined when the group did not take part. */
  groups: (string | undefined)[];
  named: Record<string, string | undefined>;
}

/** Fills a parsed template in for one match. */
export function expandTemplate(tokens: TemplateToken[], match: TemplateMatch): string {
  let out = "";
  for (const token of tokens) {
    switch (token.type) {
      case "text":
        out += token.value;
        break;
      case "group":
        out += match.groups[token.number - 1] ?? "";
        break;
      case "named":
        out += match.named[token.name] ?? "";
        break;
      case "match":
        out += match.text;
        break;
      case "before":
        out += match.input.slice(0, match.index);
        break;
      case "after":
        out += match.input.slice(match.index + match.text.length);
        break;
      case "dollar":
        out += "$";
        break;
    }
  }
  return out;
}

/**
 * Turns the escapes people type into a replacement field (`\n`, `\t`, `\r`, `\\`) into the characters they stand for,
 * the way they would be read inside a string literal in code. Any other backslash is kept as it is.
 */
export function unescapeTemplate(template: string): string {
  return template.replace(/\\([ntr\\])/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : "\\"));
}
