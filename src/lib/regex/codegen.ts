import { t as translate } from "../../i18n";
import type { PatternNode, RegexNode } from "./ast";
import { walk } from "./ast";
import type { Mode } from "./state";
import { parseTemplate, unescapeTemplate, type TemplateToken } from "./template";

export type LanguageId = "javascript" | "typescript" | "python" | "php" | "java" | "csharp" | "go" | "rust";

export const LANGUAGES: { id: LanguageId; label: string; engine: string }[] = [
  { id: "javascript", label: "JavaScript", engine: "RegExp" },
  { id: "typescript", label: "TypeScript", engine: "RegExp" },
  { id: "python", label: "Python", engine: "re module" },
  { id: "php", label: "PHP", engine: "PCRE (preg_*)" },
  { id: "java", label: "Java", engine: "java.util.regex" },
  { id: "csharp", label: "C#", engine: ".NET Regex" },
  { id: "go", label: "Go", engine: "regexp (RE2)" },
  { id: "rust", label: "Rust", engine: "regex crate" },
];

export interface CodeNote {
  /** `error`: the snippet will not compile or run as it is. `warning`: it runs but may behave differently. `info`: good to know. */
  level: "error" | "warning" | "info";
  text: string;
}

export interface Snippet {
  language: LanguageId;
  code: string;
  notes: CodeNote[];
}

export interface CodegenInput {
  pattern: string;
  flags: string;
  /** The parsed pattern, or null when it could not be parsed (the snippet is then emitted without translation). */
  ast: PatternNode | null;
  mode: Mode;
  replacement: string;
}

interface Features {
  lookahead: boolean;
  lookbehind: boolean;
  /** A lookbehind whose contents can match text of different lengths. */
  variableLookbehind: boolean;
  /** A lookbehind containing an open-ended repeat. */
  unboundedLookbehind: boolean;
  backrefs: boolean;
  names: string[];
  properties: string[];
  setOperations: boolean;
  digit: boolean;
  word: boolean;
  space: boolean;
  wordBoundary: boolean;
  dot: boolean;
  nonAscii: boolean;
  astral: boolean;
  maxRepeat: number;
  groupCount: number;
}

function analyze(ast: PatternNode | null, pattern: string): Features {
  const f: Features = {
    lookahead: false,
    lookbehind: false,
    variableLookbehind: false,
    unboundedLookbehind: false,
    backrefs: false,
    names: [],
    properties: [],
    setOperations: false,
    digit: false,
    word: false,
    space: false,
    wordBoundary: false,
    dot: false,
    nonAscii: /[^\x00-\x7f]/.test(pattern),
    astral: false,
    maxRepeat: 0,
    groupCount: ast?.groups.length ?? 0,
  };
  if (!ast) return f;
  walk(ast, (node, parents) => {
    const inLookbehind = parents.some((p) => p.type === "group" && (p.kind === "lookbehind" || p.kind === "negative-lookbehind"));
    const inClass = parents.some((p) => p.type === "class");
    switch (node.type) {
      case "group":
        if (node.kind === "lookahead" || node.kind === "negative-lookahead") f.lookahead = true;
        if (node.kind === "lookbehind" || node.kind === "negative-lookbehind") f.lookbehind = true;
        if (node.name) f.names.push(node.name);
        break;
      case "quantified":
        if (node.max !== Infinity) f.maxRepeat = Math.max(f.maxRepeat, node.max);
        if (inLookbehind && node.min !== node.max) f.variableLookbehind = true;
        if (inLookbehind && node.max === Infinity) f.unboundedLookbehind = true;
        break;
      case "disjunction":
        if (inLookbehind && new Set(node.alternatives.map((a) => a.end - a.start)).size > 1) f.variableLookbehind = true;
        break;
      case "backref":
        f.backrefs = true;
        break;
      case "set":
        if (node.kind === "digit") f.digit = true;
        else if (node.kind === "word") f.word = true;
        else if (node.kind === "space") f.space = true;
        else if (node.property) f.properties.push(node.property);
        break;
      case "anchor":
        if (node.kind === "word-boundary" || node.kind === "non-word-boundary") f.wordBoundary = true;
        break;
      case "dot":
        f.dot = true;
        break;
      case "char":
        if (node.value > 0x7f) f.nonAscii = true;
        if (node.value > 0xffff) f.astral = true;
        break;
      case "class":
        if (inClass) f.setOperations = true;
        break;
      case "class-op":
      case "class-string":
        f.setOperations = true;
        break;
      default:
    }
  });
  return f;
}

function hex(value: number, width: number): string {
  return value.toString(16).toUpperCase().padStart(width, "0");
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

function applyEdits(pattern: string, edits: Edit[]): string {
  let out = pattern;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

type Target = Exclude<LanguageId, "javascript" | "typescript">;

/** Rewrites the parts of a JavaScript pattern that are spelled differently in another engine. */
function translatePattern(target: Target, input: CodegenInput, notes: CodeNote[]): string {
  const { pattern, flags, ast } = input;
  if (!ast) return pattern;
  const edits: Edit[] = [];
  const multiline = flags.includes("m");
  let dollarRewritten = false;
  const scriptValue = (property: string): string | null => {
    const m = /^(?:Script|sc|Script_Extensions|scx)=(.+)$/.exec(property);
    return m ? m[1] : null;
  };

  walk(ast, (node: RegexNode, parents) => {
    const src = pattern.slice(node.start, node.end);
    const inClass = parents.some((p) => p.type === "class");
    switch (node.type) {
      case "group":
        if (node.name && (target === "python" || target === "go" || target === "rust")) {
          edits.push({ start: node.start, end: node.start + 3, text: "(?P<" });
        }
        break;
      case "backref":
        if (typeof node.ref === "string" && target === "python") edits.push({ start: node.start, end: node.end, text: `(?P=${node.ref})` });
        break;
      case "char": {
        const v = node.value;
        if (node.kind === "unicode") {
          let text: string;
          if (target === "python") text = v <= 0xffff ? `\\u${hex(v, 4)}` : `\\U${hex(v, 8)}`;
          else if (target === "csharp") {
            text =
              v <= 0xffff
                ? `\\u${hex(v, 4)}`
                : `\\u${hex(0xd800 + ((v - 0x10000) >> 10), 4)}\\u${hex(0xdc00 + ((v - 0x10000) & 0x3ff), 4)}`;
          } else text = `\\x{${hex(v, 1)}}`;
          if (text !== src) edits.push({ start: node.start, end: node.end, text });
        } else if (node.kind === "control-letter" || node.kind === "octal" || node.kind === "null" || (node.kind === "control" && v === 11)) {
          edits.push({ start: node.start, end: node.end, text: `\\x${hex(v, 2)}` });
        } else if (node.kind === "control" && v === 8) {
          // \b inside a class is a backspace in JavaScript.
          edits.push({ start: node.start, end: node.end, text: "\\x08" });
        } else if (node.kind === "literal" && v === 91 && inClass && (target === "java" || target === "rust")) {
          // JavaScript reads [ inside a class as a literal; here it would open a nested class.
          edits.push({ start: node.start, end: node.end, text: "\\[" });
        } else if (node.kind === "identity" && /^[A-Za-z0-9]$/.test(String.fromCodePoint(v))) {
          // A legacy identity escape such as \q: other engines would read it as something else.
          edits.push({ start: node.start, end: node.end, text: String.fromCodePoint(v) });
        }
        break;
      }
      case "class":
        if (node.items.length === 0) {
          edits.push({ start: node.start, end: node.end, text: node.negate ? "[\\s\\S]" : "[^\\s\\S]" });
        }
        break;
      case "set": {
        const script = node.kind === "property" && node.property ? scriptValue(node.property) : null;
        if (script) {
          const letter = node.negate ? "P" : "p";
          if (target === "php" || target === "go") edits.push({ start: node.start, end: node.end, text: `\\${letter}{${script}}` });
          else if (target === "java") edits.push({ start: node.start, end: node.end, text: `\\${letter}{Is${script}}` });
        }
        break;
      }
      case "anchor":
        if (node.kind === "end" && !multiline && !inClass && (target === "python" || target === "php" || target === "java" || target === "csharp")) {
          edits.push({ start: node.start, end: node.end, text: target === "python" ? "\\Z" : "\\z" });
          dollarRewritten = true;
        }
        break;
      default:
    }
  });
  if (dollarRewritten) {
    notes.push({
      level: "info",
      text: `$ was written as ${target === "python" ? "\\Z" : "\\z"}: in this engine a plain $ also matches just before a final line break, which JavaScript's does not.`,
    });
  }
  return applyEdits(pattern, edits);
}

/** Notes about features that behave differently, or do not exist, in the target engine. */
function portabilityNotes(target: Target, input: CodegenInput, f: Features, notes: CodeNote[]): void {
  const { flags } = input;
  const re2 = target === "go" || target === "rust";
  const name = LANGUAGES.find((l) => l.id === target)!.label;

  if (!input.ast) {
    notes.push({ level: "warning", text: "The pattern could not be analysed, so it is shown untranslated. Check it against this engine's syntax." });
  }
  if (re2 && (f.lookahead || f.lookbehind)) {
    notes.push({
      level: "error",
      text:
        target === "go"
          ? "Go's regexp package (RE2) has no lookahead or lookbehind, so this pattern will not compile. Restructure it, or use a backtracking library such as github.com/dlclark/regexp2."
          : "The regex crate has no lookahead or lookbehind, so this pattern will not compile. Restructure it, or use the fancy-regex crate.",
    });
  }
  if (re2 && f.backrefs) {
    notes.push({
      level: "error",
      text:
        target === "go"
          ? "Go's regexp package (RE2) has no backreferences, so this pattern will not compile. Capture the text and compare it in code instead."
          : "The regex crate has no backreferences, so this pattern will not compile. Use the fancy-regex crate, or compare the captures in code.",
    });
  }
  if (target === "python" && f.variableLookbehind) {
    notes.push({ level: "error", text: "Python's re module only accepts lookbehinds that match a fixed number of characters. Rewrite it, or use the third-party regex module." });
  }
  if (target === "java" && f.unboundedLookbehind) {
    notes.push({ level: "warning", text: "Java needs lookbehinds with a known maximum length: replace * and + inside the lookbehind with a bounded repeat such as {0,50}." });
  }
  if (target === "php" && f.variableLookbehind) {
    notes.push({ level: "warning", text: "PCRE only allows variable-length lookbehinds in recent versions (PCRE2 10.43, PHP 8.4), and never unbounded ones. On older versions each alternative must have a fixed length." });
  }
  if (target === "python" && f.properties.length > 0) {
    notes.push({ level: "error", text: "Python's re module does not support \\p{…} Unicode properties. Use the third-party regex module (import regex as re), which does." });
  }
  if (target === "csharp" && f.properties.some((p) => /=/.test(p))) {
    notes.push({ level: "error", text: ".NET does not support \\p{Script=…}. It has Unicode general categories (\\p{L}) and named blocks (\\p{IsGreek}) only." });
  }
  if ((target === "java" || target === "php" || target === "go") && f.properties.some((p) => /^(?:Script|sc|Script_Extensions|scx)=/.test(p))) {
    notes.push({ level: "info", text: "Script properties were rewritten to this engine's spelling." });
  }
  if (f.properties.some((p) => /^(?:RGI_Emoji|Emoji_Keycap_Sequence|Basic_Emoji|RGI_Emoji_Flag_Sequence)/.test(p))) {
    notes.push({ level: "error", text: "Properties of strings such as \\p{RGI_Emoji} exist only in JavaScript's v mode." });
  }
  if (f.setOperations) {
    notes.push({
      level: "error",
      text:
        target === "java"
          ? "Nested classes and set operations use different syntax in Java: it supports intersection ([a-z&&[^aeiou]]) but not -- or \\q{…}. Rewrite the class by hand."
          : `Nested classes, set operations (&&, --) and \\q{…} from JavaScript's v flag are not available in ${name}. Rewrite the class by hand.`,
    });
  }
  if (target === "java" && f.names.some((n) => !/^[A-Za-z][A-Za-z0-9]*$/.test(n))) {
    notes.push({ level: "error", text: "Java group names may contain only letters and digits and must start with a letter: rename groups that use _ or $." });
  }
  if (target === "go" && f.maxRepeat > 1000) {
    notes.push({ level: "error", text: "Go rejects repeat counts above 1000." });
  }
  if (target === "python" && f.names.length > 0) {
    notes.push({ level: "info", text: "Named groups were rewritten as (?P<name>…), the form every Python version accepts." });
  } else if (re2 && f.names.length > 0) {
    notes.push({ level: "info", text: `Named groups were rewritten as (?P<name>…), which every version of ${target === "go" ? "Go" : "the regex crate"} accepts.` });
  }

  // Shorthand classes.
  if (target === "python") {
    if ((f.digit || f.word || f.wordBoundary) && !f.space) {
      notes.push({ level: "info", text: "re.ASCII was added so that \\d, \\w and \\b cover ASCII only, as they do in JavaScript. Remove it to match digits and letters of every script." });
    } else if (f.digit || f.word || f.wordBoundary) {
      notes.push({ level: "warning", text: "In Python 3, \\d, \\w and \\b also match non-ASCII digits and letters. re.ASCII would restrict them, but it would narrow \\s too, which is Unicode-aware in JavaScript." });
    }
  }
  if (target === "csharp" && (f.digit || f.word || f.wordBoundary)) {
    notes.push({ level: "warning", text: "In .NET, \\d, \\w and \\b cover every Unicode script. Write [0-9] or [A-Za-z0-9_] where only ASCII should match." });
  }
  if (target === "rust" && (f.digit || f.word || f.wordBoundary)) {
    notes.push({ level: "warning", text: "The regex crate is Unicode-aware by default, so \\d, \\w and \\b cover every script. Use [0-9], [A-Za-z0-9_] or (?-u:\\b) where only ASCII should match." });
  }
  if ((target === "go" || target === "java") && f.space) {
    notes.push({ level: "info", text: `\\s is ASCII-only in ${name} (space, tab and line breaks). JavaScript's \\s also matches Unicode spaces such as the non-breaking space.` });
  }
  if (f.dot && !flags.includes("s") && target !== "java") {
    notes.push({ level: "info", text: "Without the s flag the dot stops at \\n here. JavaScript's dot also stops at \\r and the Unicode line separators." });
  }
  if (flags.includes("i") && f.nonAscii && target === "java") {
    notes.push({ level: "info", text: "Pattern.UNICODE_CASE was added so that case-insensitive matching covers non-ASCII letters." });
  }

  // Flags with no direct equivalent.
  if (flags.includes("y")) {
    const how: Record<Target, string> = {
      python: "use pattern.match(text, pos), which only matches at the given position",
      php: "add the A modifier, or start the pattern with \\G",
      java: "start the pattern with \\G",
      csharp: "start the pattern with \\G",
      go: "there is no equivalent: check that each match starts where the previous one ended",
      rust: "there is no equivalent: check that each match starts where the previous one ended",
    };
    notes.push({ level: "warning", text: `The sticky flag (y) has no flag here; ${how[target]}.` });
  }
  if (flags.includes("d")) {
    notes.push({ level: "info", text: "The d flag is not needed: match and group positions are always available in this engine." });
  }
  if (re2) {
    notes.push({ level: "info", text: "Positions are byte offsets into the UTF-8 text, not UTF-16 code units as in JavaScript. This engine runs in linear time, so it cannot backtrack catastrophically." });
  }
  if (target === "csharp" && f.astral) {
    notes.push({ level: "warning", text: ".NET matches UTF-16 code units, so a character above U+FFFF is two units: it cannot be used inside a character class or be the target of a quantifier." });
  }
}

// --- String literals ---------------------------------------------------------------------------

const json = (s: string) => JSON.stringify(s);

function rustString(s: string): string {
  let out = '"';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (ch === "\\" || ch === '"') out += `\\${ch}`;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code < 32 || code === 127) out += `\\u{${hex(code, 1)}}`;
    else out += ch;
  }
  return out + '"';
}

function phpSingle(s: string): string {
  return `'${s.replace(/\\(?=\\|'|$)/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** A PHP string literal: single-quoted, or double-quoted when the text has control characters such as a line break. */
function phpString(s: string): string {
  if (!/[\x00-\x1f]/.test(s)) return phpSingle(s);
  const escaped = s.replace(/[\\"$]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
  return `"${escaped}"`;
}

function pythonRaw(pattern: string): string {
  if (/[\r\n]/.test(pattern)) return json(pattern);
  if (!pattern.includes('"')) return `r"${pattern}"`;
  if (!pattern.includes("'")) return `r'${pattern}'`;
  return json(pattern);
}

function rustRaw(pattern: string): string {
  if (/[\r\n]/.test(pattern)) return rustString(pattern);
  let hashes = "";
  while (pattern.includes(`"${hashes}`) && hashes.length < 6) hashes += "#";
  return `r${hashes}"${pattern}"${hashes}`;
}

/** A JavaScript regex literal, or null when the pattern cannot be written as one. */
function jsLiteral(pattern: string, flags: string): string | null {
  if (pattern === "" || /[\r\n\u2028\u2029]/.test(pattern)) return null;
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") {
      out += c + (pattern[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    out += c === "/" && !inClass ? "\\/" : c;
  }
  return `/${out}/${flags}`;
}

function phpDelimited(pattern: string, modifiers: string): string {
  const delimiter = ["/", "~", "#", "%", "@", "!"].find((d) => !pattern.includes(d));
  if (delimiter) return phpSingle(`${delimiter}${pattern}${delimiter}${modifiers}`);
  // Every candidate is used: fall back to / and escape the unescaped ones.
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") {
      out += c + (pattern[i + 1] ?? "");
      i++;
    } else out += c === "/" ? "\\/" : c;
  }
  return phpSingle(`/${out}/${modifiers}`);
}

// --- Replacement strings -----------------------------------------------------------------------

function translateReplacement(target: Target, tokens: TemplateToken[], ast: PatternNode | null, notes: CodeNote[]): string {
  const numberOf = (name: string) => ast?.groups.find((g) => g.name === name)?.number;
  const literal = (text: string): string => {
    switch (target) {
      case "python":
        return text.replace(/\\/g, "\\\\");
      case "php":
      case "java":
        return text.replace(/[\\$]/g, "\\$&");
      default:
        return text.replace(/\$/g, "$$$$");
    }
  };
  let out = "";
  let unsupported = false;
  for (const token of tokens) {
    switch (token.type) {
      case "text":
        out += literal(token.value);
        break;
      case "dollar":
        out += literal("$");
        break;
      case "group":
        out += target === "python" ? `\\g<${token.number}>` : target === "java" ? `$${token.number}` : `\${${token.number}}`;
        break;
      case "named":
        if (target === "python") out += `\\g<${token.name}>`;
        else if (target === "php") {
          const n = numberOf(token.name);
          out += n === undefined ? "" : `\${${n}}`;
        } else out += `\${${token.name}}`;
        break;
      case "match":
        out += target === "python" ? "\\g<0>" : target === "csharp" ? "$&" : target === "java" ? "$0" : "${0}";
        break;
      case "before":
      case "after":
        if (target === "csharp") out += token.raw;
        else unsupported = true;
        break;
    }
  }
  if (target === "php" && tokens.some((t) => t.type === "named")) {
    notes.push({ level: "info", text: "PHP replacement strings cannot refer to groups by name, so $<name> was rewritten with the group's number." });
  }
  if (unsupported) {
    notes.push({ level: "warning", text: "$` and $' (the text before and after the match) have no equivalent in this engine's replacement syntax and were left out." });
  }
  return out;
}

// --- Snippets ----------------------------------------------------------------------------------

const placeholder = () => translate("your text here");

function scriptSnippet(typescript: boolean, input: CodegenInput, f: Features, notes: CodeNote[]): string {
  const { pattern, flags, mode } = input;
  const global = flags.includes("g");
  const literal = jsLiteral(pattern, flags);
  const t = (type: string) => (typescript ? `: ${type}` : "");
  const lines: string[] = [];
  lines.push(literal ? `const regex${t("RegExp")} = ${literal};` : `const regex${t("RegExp")} = new RegExp(${json(pattern)}${flags ? `, ${json(flags)}` : ""});`);
  lines.push(`const text${t("string")} = ${json(placeholder())};`, "");
  if (mode === "replace") {
    lines.push(`const result${t("string")} = text.replace(regex, ${json(unescapeTemplate(input.replacement))});`, "console.log(result);");
  } else if (mode === "split") {
    lines.push(`const parts${t(f.groupCount > 0 ? "(string | undefined)[]" : "string[]")} = text.split(regex);`, "console.log(parts);");
  } else if (mode === "list") {
    if (global) lines.push(`const items${t("string[]")} = Array.from(text.matchAll(regex), (match) => match[0]);`);
    else lines.push(`const items${t("string[]")} = text.match(regex)?.slice(0, 1) ?? [];`);
    lines.push("console.log(items);");
  } else if (global) {
    lines.push("for (const match of text.matchAll(regex)) {");
    lines.push(f.groupCount > 0 ? "  const [whole, ...groups] = match;" : "  const [whole] = match;");
    lines.push(f.groupCount > 0 ? "  console.log(match.index, whole, groups);" : "  console.log(match.index, whole);", "}");
  } else {
    lines.push(`const match${t("RegExpExecArray | null")} = regex.exec(text);`, "if (match) {");
    lines.push(f.groupCount > 0 ? "  console.log(match.index, match[0], match.slice(1));" : "  console.log(match.index, match[0]);", "}");
  }
  if (!literal && pattern !== "") notes.push({ level: "info", text: "The pattern contains a line break, so it is built with new RegExp() instead of a /literal/." });
  if (pattern === "") notes.push({ level: "info", text: "An empty pattern cannot be written as a literal (// starts a comment), so new RegExp() is used." });
  if (flags.includes("v")) notes.push({ level: "info", text: "The v flag needs a recent runtime: Chrome 112, Firefox 116, Safari 17 or Node.js 20." });
  if (flags.includes("y") && global) notes.push({ level: "info", text: "With both g and y, matchAll and replace stop at the first position where the pattern does not match." });
  if (typescript) {
    const needs: string[] = [];
    if (flags.includes("v")) needs.push("ES2024 for the v flag");
    if (flags.includes("d")) needs.push("ES2022 for the d flag");
    if (mode !== "replace" && mode !== "split" && global) needs.push("ES2020 for matchAll");
    if (flags.includes("s") || f.names.length > 0 || f.lookbehind || f.properties.length > 0) needs.push("ES2018 for the s flag, named groups, lookbehind and \\p{…}");
    if (needs.length > 0) notes.push({ level: "info", text: `Set "target" (or "lib") in tsconfig.json high enough: ${needs.join("; ")}.` });
  }
  return lines.join("\n");
}

function targetSnippet(target: Target, input: CodegenInput, f: Features, notes: CodeNote[]): string {
  const { flags, mode } = input;
  const global = flags.includes("g");
  const insensitive = flags.includes("i");
  const multiline = flags.includes("m");
  const dotAll = flags.includes("s");
  const pattern = translatePattern(target, input, notes);
  portabilityNotes(target, input, f, notes);
  const tokens = parseTemplate(unescapeTemplate(input.replacement), f.groupCount, f.names.length > 0);
  const replacement = mode === "replace" ? translateReplacement(target, tokens, input.ast, notes) : "";
  const inline = `${insensitive ? "i" : ""}${multiline ? "m" : ""}${dotAll ? "s" : ""}`;

  switch (target) {
    case "python": {
      const opts: string[] = [];
      if (insensitive) opts.push("re.IGNORECASE");
      if (multiline) opts.push("re.MULTILINE");
      if (dotAll) opts.push("re.DOTALL");
      if ((f.digit || f.word || f.wordBoundary) && !f.space) opts.push("re.ASCII");
      const lines = ["import re", "", `pattern = re.compile(${pythonRaw(pattern)}${opts.length ? `, ${opts.join(" | ")}` : ""})`, `text = ${json(placeholder())}`, ""];
      if (mode === "replace") lines.push(`result = pattern.sub(${json(replacement)}, text${global ? "" : ", count=1"})`, "print(result)");
      else if (mode === "split") lines.push(`parts = pattern.split(text)`, "print(parts)");
      else if (mode === "list") lines.push(global ? "items = [match.group(0) for match in pattern.finditer(text)]" : "items = [match.group(0) for match in [pattern.search(text)] if match]", "print(items)");
      else if (global) lines.push("for match in pattern.finditer(text):", f.groupCount > 0 ? "    print(match.start(), match.group(0), match.groups())" : "    print(match.start(), match.group(0))");
      else lines.push("match = pattern.search(text)", "if match:", f.groupCount > 0 ? "    print(match.start(), match.group(0), match.groups())" : "    print(match.start(), match.group(0))");
      return lines.join("\n");
    }
    case "php": {
      const unicode = /[uv]/.test(flags) || f.nonAscii || f.properties.length > 0;
      const literal = phpDelimited(pattern, `${inline}${unicode ? "u" : ""}`);
      if (unicode) notes.push({ level: "info", text: "The u modifier makes PCRE treat the pattern and the text as UTF-8." });
      const lines = ["<?php", "", `$pattern = ${literal};`, `$text = ${phpSingle(placeholder())};`, ""];
      if (mode === "replace") lines.push(`$result = preg_replace($pattern, ${phpString(replacement)}, $text${global ? "" : ", 1"});`, "echo $result, PHP_EOL;");
      else if (mode === "split") lines.push(`$parts = preg_split($pattern, $text${f.groupCount > 0 ? ", -1, PREG_SPLIT_DELIM_CAPTURE" : ""});`, "print_r($parts);");
      else if (mode === "list") lines.push(global ? "preg_match_all($pattern, $text, $matches);" : "preg_match($pattern, $text, $match);", global ? "$items = $matches[0];" : "$items = $match ? [$match[0]] : [];", "print_r($items);");
      else if (global) lines.push("preg_match_all($pattern, $text, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE);", "foreach ($matches as $match) {", "    echo $match[0][1], ': ', $match[0][0], PHP_EOL;", "}");
      else lines.push("if (preg_match($pattern, $text, $match, PREG_OFFSET_CAPTURE)) {", "    echo $match[0][1], ': ', $match[0][0], PHP_EOL;", "}");
      if (mode === "match" || mode === "list") notes.push({ level: "info", text: "PCRE reports positions as byte offsets, not UTF-16 code units as in JavaScript." });
      return lines.join("\n");
    }
    case "java": {
      const opts: string[] = [];
      if (insensitive) opts.push("Pattern.CASE_INSENSITIVE");
      if (insensitive && f.nonAscii) opts.push("Pattern.UNICODE_CASE");
      if (multiline) opts.push("Pattern.MULTILINE");
      if (dotAll) opts.push("Pattern.DOTALL");
      const body: string[] = [`Pattern pattern = Pattern.compile(${json(pattern)}${opts.length ? `, ${opts.join(" | ")}` : ""});`, `String text = ${json(placeholder())};`];
      const imports = ["import java.util.regex.Matcher;", "import java.util.regex.Pattern;"];
      if (mode === "replace") body.push("", `String result = pattern.matcher(text).${global ? "replaceAll" : "replaceFirst"}(${json(replacement)});`, "System.out.println(result);");
      else if (mode === "split") {
        body.push("", `String[] parts = pattern.split(text, -1);`, "System.out.println(String.join(\" | \", parts));");
        if (f.groupCount > 0) notes.push({ level: "warning", text: "Java's split does not put captured groups into the result, as JavaScript's does." });
      } else if (mode === "list") {
        imports.unshift("import java.util.List;");
        imports.push("import java.util.regex.MatchResult;");
        body.push("", `List<String> items = pattern.matcher(text).results()${global ? "" : ".limit(1)"}.map(MatchResult::group).toList();`, "System.out.println(items);");
      } else body.push("Matcher matcher = pattern.matcher(text);", "", `${global ? "while" : "if"} (matcher.find()) {`, '    System.out.println(matcher.start() + ": " + matcher.group());', "}");
      if (mode !== "match") imports.splice(imports.indexOf("import java.util.regex.Matcher;"), 1);
      return [...imports, "", "public class Example {", "    public static void main(String[] args) {", ...body.map((l) => (l ? `        ${l}` : "")), "    }", "}"].join("\n");
    }
    case "csharp": {
      const opts: string[] = [];
      if (insensitive) opts.push("RegexOptions.IgnoreCase");
      if (multiline) opts.push("RegexOptions.Multiline");
      if (dotAll) opts.push("RegexOptions.Singleline");
      const verbatim = /[\r\n]/.test(pattern) ? json(pattern) : `@"${pattern.replace(/"/g, '""')}"`;
      const lines = ["using System;", "using System.Text.RegularExpressions;", "", `var regex = new Regex(${verbatim}${opts.length ? `, ${opts.join(" | ")}` : ""});`, `string text = ${json(placeholder())};`, ""];
      if (mode === "replace") lines.push(`string result = regex.Replace(text, ${json(replacement)}${global ? "" : ", 1"});`, "Console.WriteLine(result);");
      else if (mode === "split") lines.push(`string[] parts = regex.Split(text);`, 'Console.WriteLine(string.Join(" | ", parts));');
      else if (mode === "list") {
        lines.splice(1, 0, "using System.Linq;");
        lines.push(`var items = regex.Matches(text)${global ? "" : ".Take(1)"}.Select(match => match.Value).ToList();`, 'Console.WriteLine(string.Join(", ", items));');
      } else if (global) lines.push("foreach (Match match in regex.Matches(text))", "{", '    Console.WriteLine($"{match.Index}: {match.Value}");', "}");
      else lines.push("Match match = regex.Match(text);", "if (match.Success)", "{", '    Console.WriteLine($"{match.Index}: {match.Value}");', "}");
      return lines.join("\n");
    }
    case "go": {
      const source = `${inline ? `(?${inline})` : ""}${pattern}`;
      const literal = source.includes("`") || /[\r\n]/.test(source) ? json(source) : `\`${source}\``;
      const body: string[] = [`re := regexp.MustCompile(${literal})`, `text := ${json(placeholder())}`, ""];
      if (mode === "replace") {
        body.push(`result := re.ReplaceAllString(text, ${json(replacement)})`, "fmt.Println(result)");
        if (!global) notes.push({ level: "warning", text: "Go has no replace-first function: ReplaceAllString replaces every match. To replace only the first, use FindStringSubmatchIndex and Expand." });
      } else if (mode === "split") {
        body.push(`parts := re.Split(text, -1)`, "fmt.Println(parts)");
        if (f.groupCount > 0) notes.push({ level: "warning", text: "Go's Split does not put captured groups into the result, as JavaScript's does." });
      } else if (mode === "list") body.push(`items := re.FindAllString(text, ${global ? "-1" : "1"})`, "fmt.Println(items)");
      else if (global) body.push("for _, loc := range re.FindAllStringSubmatchIndex(text, -1) {", "\tfmt.Println(loc[0], text[loc[0]:loc[1]])", "}");
      else body.push("if loc := re.FindStringSubmatchIndex(text); loc != nil {", "\tfmt.Println(loc[0], text[loc[0]:loc[1]])", "}");
      return ["package main", "", "import (", '\t"fmt"', '\t"regexp"', ")", "", "func main() {", ...body.map((l) => (l ? `\t${l}` : "")), "}"].join("\n");
    }
    case "rust": {
      const source = `${inline ? `(?${inline})` : ""}${pattern}`;
      const body: string[] = [`let re = Regex::new(${rustRaw(source)}).unwrap();`, `let text = ${rustString(placeholder())};`, ""];
      if (mode === "replace") body.push(`let result = re.${global ? "replace_all" : "replace"}(text, ${rustString(replacement)});`, 'println!("{result}");');
      else if (mode === "split") {
        body.push(`let parts: Vec<&str> = re.split(text).collect();`, 'println!("{parts:?}");');
        if (f.groupCount > 0) notes.push({ level: "warning", text: "The regex crate's split does not put captured groups into the result, as JavaScript's does." });
      } else if (mode === "list") body.push(`let items: Vec<&str> = re.find_iter(text)${global ? "" : ".take(1)"}.map(|m| m.as_str()).collect();`, 'println!("{items:?}");');
      else if (global) body.push("for m in re.find_iter(text) {", '    println!("{}: {}", m.start(), m.as_str());', "}");
      else body.push("if let Some(m) = re.find(text) {", '    println!("{}: {}", m.start(), m.as_str());', "}");
      return ["use regex::Regex;", "", "fn main() {", ...body.map((l) => (l ? `    ${l}` : "")), "}"].join("\n");
    }
  }
}

/** Builds a ready-to-paste snippet for one language, with notes on anything that does not carry over. */
export function generateCode(language: LanguageId, input: CodegenInput): Snippet {
  const notes: CodeNote[] = [];
  const f = analyze(input.ast, input.pattern);
  const code =
    language === "javascript" || language === "typescript"
      ? scriptSnippet(language === "typescript", input, f, notes)
      : targetSnippet(language, input, f, notes);
  const order = { error: 0, warning: 1, info: 2 };
  notes.sort((a, b) => order[a.level] - order[b.level]);
  return { language, code, notes };
}
