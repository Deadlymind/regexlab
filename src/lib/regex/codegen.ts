import { t as translate } from "../../i18n";
import type { CharNode, PatternNode, RegexNode } from "./ast";
import { flagsAt, walk } from "./ast";
import type { Mode } from "./state";
import { parseTemplate, unescapeTemplate, type TemplateToken } from "./template";
import { analyze, type Features, type OddLetter } from "./traits";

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
  /** For the placeholders of the text. */
  vars?: Record<string, string>;
}

export interface Snippet {
  language: LanguageId;
  code: string;
  notes: CodeNote[];
  /** True when parts of the pattern had to be written in another way. */
  rewritten: boolean;
}

export interface CodegenInput {
  pattern: string;
  flags: string;
  /** The parsed pattern, or null when it could not be parsed (the snippet is then emitted without translation). */
  ast: PatternNode | null;
  mode: Mode;
  replacement: string;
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

/** The short names of the general categories, which every engine knows. */
const categories: Record<string, string> = Object.fromEntries(
  "Letter L,Cased_Letter LC,Uppercase_Letter Lu,Lowercase_Letter Ll,Titlecase_Letter Lt,Modifier_Letter Lm,Other_Letter Lo,Mark M,Combining_Mark M,Nonspacing_Mark Mn,Spacing_Mark Mc,Enclosing_Mark Me,Number N,Decimal_Number Nd,digit Nd,Letter_Number Nl,Other_Number No,Punctuation P,punct P,Connector_Punctuation Pc,Dash_Punctuation Pd,Open_Punctuation Ps,Close_Punctuation Pe,Initial_Punctuation Pi,Final_Punctuation Pf,Other_Punctuation Po,Symbol S,Math_Symbol Sm,Currency_Symbol Sc,Modifier_Symbol Sk,Other_Symbol So,Separator Z,Space_Separator Zs,Line_Separator Zl,Paragraph_Separator Zp,Other C,Control Cc,cntrl Cc,Format Cf,Surrogate Cs,Private_Use Co,Unassigned Cn"
    .split(",")
    .map((pair) => pair.split(" ")),
);
/** A general category in its short form, or null for scripts and yes-or-no properties. */
const categoryOf = (property: string): string | null => {
  const name = property.replace(/^(?:General_Category|gc)=/, "");
  return categories[name] ?? (/^(?:L|LC|Lu|Ll|Lt|Lm|Lo|M|Mn|Mc|Me|N|Nd|Nl|No|P|Pc|Pd|Ps|Pe|Pi|Pf|Po|S|Sm|Sc|Sk|So|Z|Zs|Zl|Zp|C|Cc|Cf|Cs|Co|Cn)$/.test(name) ? name : null);
};
/** Short names of scripts. Go and older versions of PCRE only know the long ones. */
const scriptNames: Record<string, string> = Object.fromEntries(
  "Arab Arabic,Armn Armenian,Beng Bengali,Bopo Bopomofo,Cyrl Cyrillic,Deva Devanagari,Ethi Ethiopic,Geor Georgian,Grek Greek,Gujr Gujarati,Guru Gurmukhi,Hang Hangul,Hani Han,Hebr Hebrew,Hira Hiragana,Kana Katakana,Khmr Khmer,Knda Kannada,Laoo Lao,Latn Latin,Mlym Malayalam,Mong Mongolian,Mymr Myanmar,Orya Oriya,Sinh Sinhala,Syrc Syriac,Taml Tamil,Telu Telugu,Tibt Tibetan,Zinh Inherited,Zyyy Common"
    .split(",")
    .map((pair) => pair.split(" ")),
);
/** \p{Alphabetic}, \p{Emoji} and their like: neither a category nor a script. */
const isBinary = (property: string) => !property.includes("=") && categoryOf(property) === null;
/** The yes-or-no properties that Java knows, also by their short names. */
const javaProperties: Record<string, string> = Object.fromEntries(
  "Alphabetic Alpha,Ideographic Ideo,Lowercase Lower,Uppercase Upper,White_Space space,Hex_Digit Hex,Join_Control Join_C,Noncharacter_Code_Point NChar,Assigned,Emoji,Emoji_Presentation EPres,Emoji_Modifier EMod,Emoji_Modifier_Base EBase,Emoji_Component EComp,Extended_Pictographic ExtPict"
    .split(",")
    .flatMap((names) => names.split(" ").map((name, _, [whole]) => [name, `Is${whole}`])),
);
javaProperties.ASCII = "ASCII";

/** Properties of whole strings, which only the v flag knows. */
const stringProperty = /^(?:RGI_|Emoji_Keycap_Sequence|Basic_Emoji)/;

/** In .NET the unnamed groups have the first numbers, and the named ones follow. */
function numberInDotNet(ast: PatternNode, number: number): { name: string } | { number: number } | null {
  const group = ast.groups[number - 1];
  if (!group) return null;
  if (group.name) return { name: group.name };
  return { number: ast.groups.slice(0, number).filter((one) => !one.name).length };
}
const mixesNames = (ast: PatternNode | null) => ast !== null && ast.groups.some((one) => one.name) && ast.groups.some((one) => !one.name);

/** Whether \d, \w and \b have to be written in another way to keep to ASCII, as they do in JavaScript. */
function spellsOut(target: Target, input: CodegenInput, f: Features): boolean {
  if (target === "csharp" || target === "rust") return true;
  if (target === "php") return phpUnicode(input, f);
  return target === "python" && !pythonAscii(input, f);
}
const isUnicode = ({ flags }: CodegenInput) => /[uv]/.test(flags);
/** re.ASCII keeps \d, \w, \b and upper and lower case to ASCII. But it narrows \s too, and with the u flag JavaScript itself takes ſ as an s. */
const pythonAscii = (input: CodegenInput, f: Features) =>
  (f.digit || f.word || f.wordBoundary || f.oddLetters.size > 0) && !f.space && !(f.anyCase && f.nonAscii) && !(isUnicode(input) && (f.wordAnyCase || f.oddLetters.has("s") || f.oddLetters.has("k")));
/** Without its u modifier PHP takes text apart into bytes, also in the middle of a letter, where a match of nothing would break it, and \s keeps to ASCII. With it, \b counts the letters of every script. */
const phpUnicode = (input: CodegenInput, f: Features) => isUnicode(input) || f.nonAscii || f.anyChar || f.emptyAnywhere || f.properties.length > 0 || (f.space && !f.wordBoundary);
const javaUnicodeCase = (input: CodegenInput, f: Features) => f.anyCase && (f.nonAscii || (isUnicode(input) && (f.oddLetters.has("s") || f.oddLetters.has("k"))));

/**
 * A plain hyphen between two members of a class. JavaScript takes it as itself beside \w, and after a range that ends
 * there. Elsewhere it would open a range, or the whole class is refused.
 */
function isStrayHyphen(node: CharNode, parent: RegexNode | undefined): boolean {
  if (node.value !== 45 || node.kind !== "literal" || parent?.type !== "class") return false;
  const place = parent.items.indexOf(node);
  if (place <= 0 || place === parent.items.length - 1) return false;
  return parent.items[place - 1].type !== "range" || parent.items[place + 1].type === "set";
}

/** Rewrites the parts of a JavaScript pattern that are spelled differently in another engine. */
function translatePattern(target: Target, input: CodegenInput, f: Features, notes: CodeNote[]): string {
  const { pattern, flags, ast } = input;
  if (!ast) return pattern;
  const spelled = spellsOut(target, input, f);
  const mixed = target === "csharp" && mixesNames(ast);
  const unicode = isUnicode(input);
  const edits: Edit[] = [];
  let dollarRewritten = false;
  const scriptValue = (property: string): string | null => {
    const m = /^(?:Script|sc|Script_Extensions|scx)=(.+)$/.exec(property);
    return m ? (scriptNames[m[1]] ?? m[1]) : null;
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
        if (typeof node.ref === "number" && mixed) {
          const there = numberInDotNet(ast, node.ref);
          if (there) edits.push({ start: node.start, end: node.end, text: "name" in there ? `\\k<${there.name}>` : `\\${there.number}` });
        }
        break;
      case "char": {
        const v = node.value;
        const parent = parents[parents.length - 1];
        if (node.kind === "unicode") {
          let text: string;
          if (target === "python") text = v <= 0xffff ? `\\u${hex(v, 4)}` : `\\U${hex(v, 8)}`;
          else if (target === "csharp") {
            text =
              v <= 0xffff
                ? `\\u${hex(v, 4)}`
                : `\\u${hex(0xd800 + ((v - 0x10000) >> 10), 4)}\\u${hex(0xdc00 + ((v - 0x10000) & 0x3ff), 4)}`;
          } else text = `\\x{${hex(v, 1)}}`;
          // .NET would repeat the second half only.
          if (target === "csharp" && v > 0xffff && parent?.type === "quantified") text = `(?:${text})`;
          if (text !== src) edits.push({ start: node.start, end: node.end, text });
        } else if (target === "csharp" && unicode && v > 0xffff && parent?.type === "quantified") {
          edits.push({ start: node.start, end: node.end, text: `(?:${src})` });
        } else if (node.kind === "control-letter" || node.kind === "octal" || node.kind === "null" || (node.kind === "control" && v === 11)) {
          edits.push({ start: node.start, end: node.end, text: `\\x${hex(v, 2)}` });
        } else if (node.kind === "control" && v === 8) {
          // \b inside a class is a backspace in JavaScript.
          edits.push({ start: node.start, end: node.end, text: "\\x08" });
        } else if (node.kind === "literal" && v === 91 && inClass) {
          // JavaScript reads [ inside a class as a literal; elsewhere it can open a nested class, or one like [:alpha:].
          edits.push({ start: node.start, end: node.end, text: "\\[" });
        } else if (node.kind === "literal" && v === 123 && !inClass) {
          // A lone { is a literal in JavaScript. Java and Rust refuse it, and Python reads {,3} as a repeat.
          edits.push({ start: node.start, end: node.end, text: "\\{" });
        } else if (isStrayHyphen(node, parent) || (node.kind === "literal" && inClass && setSigns(target, parents, pattern).includes(src))) {
          edits.push({ start: node.start, end: node.end, text: `\\${src}` });
        } else if (node.kind === "identity" && (v === 56 || v === 57)) {
          // \8 and \9 are plain digits. Without the backslash they could join the number of a backreference before them.
          edits.push({ start: node.start, end: node.end, text: `\\x${hex(v, 2)}` });
        } else if (node.kind === "identity" && (/^[\w/]$|[^\x00-\x7f]/.test(String.fromCodePoint(v)) || (target === "rust" && (v === 60 || v === 62)))) {
          // An escape that is not needed, such as \q or \/: other engines would read it as something else, or refuse it. For Rust \< is the start of a word.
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
        const letter = node.negate ? "P" : "p";
        const category = node.property ? categoryOf(node.property) : null;
        if (spelled && (node.kind === "digit" || node.kind === "word") && !(node.negate && inClass)) {
          const signs = node.kind === "digit" ? "0-9" : "A-Za-z0-9_";
          edits.push({ start: node.start, end: node.end, text: inClass ? signs : `[${node.negate ? "^" : ""}${signs}]` });
        } else if (category === "LC" && target === "php") {
          edits.push({ start: node.start, end: node.end, text: `\\${letter}{L&}` });
        } else if (category === "LC" && (target === "csharp" || target === "go") && !(node.negate && inClass)) {
          const signs = "\\p{Lu}\\p{Ll}\\p{Lt}";
          edits.push({ start: node.start, end: node.end, text: inClass ? signs : `[${node.negate ? "^" : ""}${signs}]` });
        } else if (category && category !== node.property && target !== "python") {
          edits.push({ start: node.start, end: node.end, text: `\\${letter}{${category}}` });
        } else if (target === "java" && node.property && javaProperties[node.property] && javaProperties[node.property] !== node.property) {
          edits.push({ start: node.start, end: node.end, text: `\\${letter}{${javaProperties[node.property]}}` });
        }
        if (script) {
          if (target === "php" || target === "go") edits.push({ start: node.start, end: node.end, text: `\\${letter}{${script}}` });
          else if (target === "java") edits.push({ start: node.start, end: node.end, text: `\\${letter}{Is${script}}` });
        }
        break;
      }
      case "anchor":
        if (node.kind === "end" && !flagsAt(parents, flags).includes("m") && !inClass && (target === "python" || target === "php" || target === "java" || target === "csharp")) {
          edits.push({ start: node.start, end: node.end, text: target === "python" ? "\\Z" : "\\z" });
          dollarRewritten = true;
        }
        if (node.kind.endsWith("boundary") && spelled && (target === "rust" || target === "python")) {
          edits.push({ start: node.start, end: node.end, text: `(?${target === "rust" ? "-u" : "a"}:${src})` });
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

const partners: Record<OddLetter, string> = { s: "s = ſ (U+017F)", k: "k = \u212a (U+212A)", i: "i = İ (U+0130), i = ı (U+0131)", ß: "ß = ẞ (U+1E9E)", ẞ: "ß = ẞ (U+1E9E)" };

/** The unusual pairs of letters in the pattern that only the other engine takes as equal when case is ignored, and those that only JavaScript does. */
function foldedLetters(target: Target, input: CodegenInput, f: Features): [more: string, less: string] {
  const here: readonly OddLetter[] = isUnicode(input) ? ["s", "k", "ß", "ẞ"] : [];
  let there: readonly OddLetter[] = ["s", "k", "ß", "ẞ"];
  if (target === "python") there = pythonAscii(input, f) ? [] : ["s", "k", "i", "ß", "ẞ"];
  if (target === "php" && !phpUnicode(input, f)) there = [];
  // Java finds ß for ẞ, but not the other way round.
  if (target === "java") there = javaUnicodeCase(input, f) ? ["s", "k", "i", "ẞ"] : [];
  if (target === "csharp") there = ["k", "ß", "ẞ"];
  const letters = [...f.oddLetters];
  // Java's \w keeps to A to Z whatever the flags are.
  if (f.wordAnyCase && target === "java") {
    letters.push("s", "k");
    there = there.filter((letter) => letter !== "s" && letter !== "k");
  } else if (f.wordAnyCase) letters.push("s", "k", "i");
  const only = (these: readonly OddLetter[], those: readonly OddLetter[]) => [...new Set(these.filter((letter) => letters.includes(letter) && !those.includes(letter)).map((letter) => partners[letter]))].join(", ");
  return [only(there, here), only(here, there)];
}

/** Signs that combine classes when they stand twice in one: they have to be escaped then. */
function setSigns(target: Target, parents: readonly RegexNode[], pattern: string): string {
  const outer = parents.find((parent) => parent.type === "class");
  if (!outer || (target !== "java" && target !== "rust" && target !== "python")) return "";
  const source = pattern.slice(outer.start, outer.end);
  return { java: ["&"], rust: ["&", "-", "~"], python: ["&", "-", "~", "|"] }[target].filter((sign) => source.includes(sign + sign)).join("");
}

/** Notes about features that behave differently, or do not exist, in the target engine. */
function portabilityNotes(target: Target, input: CodegenInput, f: Features, notes: CodeNote[]): void {
  const { flags, mode } = input;
  const unicode = isUnicode(input);
  const global = flags.includes("g") && mode !== "split";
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
  if (target === "java" && f.loopReadBackwards) {
    notes.push({ level: "error", text: "Java refuses a repeated group inside a lookbehind when the group holds | or another repeat. Write each round out instead: (?:a|b)(?:a|b)? for (?:a|b){1,2}." });
  } else if (target === "java" && f.unboundedLookbehind) {
    notes.push({ level: "warning", text: "Java cannot be relied on with * and + inside a lookbehind: it refuses some of these patterns, and others find less. Use a repeat with an end there, such as {0,50}." });
  }
  if (target === "java" && f.refsReadBackwards) {
    notes.push({ level: "error", text: "Java refuses a backreference inside a lookbehind." });
  }
  if (target === "php" && (f.looseLookbehind || f.openRefReadBackwards)) {
    notes.push({ level: f.unboundedLookbehind || f.openRefReadBackwards ? "error" : "warning", text: "PCRE only allows variable-length lookbehinds in recent versions (PCRE2 10.43, PHP 8.4), and never unbounded ones. On older versions each alternative must have a fixed length." });
  }
  if ((target === "java" || target === "php") && f.groupsReadBackwards) {
    notes.push({ level: "warning", text: "JavaScript reads a lookbehind from right to left, {name} from left to right. Groups and backreferences inside it can come out differently.", vars: { name } });
  }
  if (target === "python" && f.properties.length > 0) {
    notes.push({ level: "error", text: "Python's re module does not support \\p{…} Unicode properties. Use the third-party regex module (import regex as re), which does." });
  }
  if (target === "csharp" && f.properties.some((p) => /=/.test(p) && categoryOf(p) === null)) {
    notes.push({ level: "error", text: ".NET does not support \\p{Script=…}. It has Unicode general categories (\\p{L}) and named blocks (\\p{IsGreek}) only." });
  }
  if ((target === "java" || target === "php" || target === "go") && f.properties.some((p) => /^(?:Script|sc|Script_Extensions|scx)=/.test(p))) {
    notes.push({ level: "info", text: "Script properties were rewritten to this engine's spelling." });
  }
  // Newer versions of PCRE read \p{Greek} as the extended property, older ones as the plain one. Java and Go only have the plain one.
  if (target === "php" ? f.properties.some((p) => /^(?:Script|sc|Script_Extensions|scx)=/.test(p)) : (target === "java" || target === "go") && f.properties.some((p) => /^(?:Script_Extensions|scx)=/.test(p))) {
    notes.push({ level: "info", text: "Some characters, such as ー in Japanese, belong to several scripts. {name} may decide differently here whether they match.", vars: { name } });
  }
  if ((target === "csharp" || target === "go") && f.properties.some(isBinary)) {
    notes.push({ level: "error", text: "{name} knows Unicode categories such as \\p{L}, but not yes-or-no properties such as \\p{Alphabetic} or \\p{Emoji}.", vars: { name } });
  }
  if (target === "php" && f.properties.some(isBinary)) {
    notes.push({ level: "warning", text: "Properties such as \\p{Alphabetic} or \\p{Emoji} need a recent version of PCRE (10.40 or newer)." });
  }
  if (target === "java") {
    if (f.properties.some((p) => /^Is(?:Emoji|Extended_Pictographic)/.test(javaProperties[p]))) notes.push({ level: "warning", text: "The emoji properties need Java 21 or newer." });
    const unknown = f.properties.find((p) => isBinary(p) && !javaProperties[p] && !stringProperty.test(p));
    if (unknown) notes.push({ level: "error", text: "{name} does not know the property {property}.", vars: { name, property: `\\p{${unknown}}` } });
  }
  if (f.duplicateNames && target !== "csharp" && target !== "go") {
    notes.push({ level: "error", text: "Two groups have the same name. JavaScript allows that in different alternatives, {name} does not.", vars: { name } });
  }
  if (f.names.some((n) => n.includes("$")) && target !== "java") {
    notes.push({ level: "error", text: "Group names may not contain $ in {name}. Rename the group.", vars: { name } });
  } else if (target === "go" && f.names.some((n) => /[^\x00-\x7f]/.test(n))) {
    notes.push({ level: "error", text: "Group names may only contain A to Z, a to z, digits and _ in Go. Rename the group." });
  }
  if (target === "php" && f.names.some((n) => n.length > 32)) {
    notes.push({ level: "warning", text: "Before PHP 8.4 a group name may have at most 32 characters. Rename the group." });
  }
  if (f.halves && target !== "csharp") {
    notes.push({ level: target === "php" || target === "rust" ? "error" : "warning", text: "The pattern names half of a character pair, such as \\uD83D. {name} works with whole characters: write \\u{1F600} and set the u flag instead.", vars: { name } });
  }
  if (f.earlyBackref && target === "python") {
    notes.push({ level: "error", text: "Python refuses this pattern: a backreference stands before the end of its group, or with it in the same lookbehind." });
  } else if (f.emptyBackref && !re2) {
    notes.push({ level: "warning", text: "When a group has taken no part, JavaScript lets a backreference to it match nothing. Here the backreference fails, so less may be found." });
  }
  if (f.forgetfulLoop) {
    notes.push({ level: "warning", text: "When a repeated part starts its next round, JavaScript forgets what the groups inside it have taken. {name} keeps it, so a group can still hold text from an earlier round.", vars: { name } });
  }
  if (f.idleRound) {
    notes.push({ level: "warning", text: "A round of a repeat can match nothing here, and {name} goes on differently then: it may match less, or a group may hold other text.", vars: { name } });
  }
  if (global && re2 && f.canBeEmpty && f.canTake) {
    notes.push({ level: "warning", text: "The pattern can match nothing. Right after another match JavaScript also finds such an empty place, {name} does not.", vars: { name } });
  }
  if (global && (target === "python" || target === "php") && f.canBeEmpty && f.emptyFirst) {
    notes.push({ level: "warning", text: "The pattern can match nothing. Where it does, {name} tries the same place once more for something longer. JavaScript moves on by one character.", vars: { name } });
  }
  // Go leaves such pieces out as JavaScript does, and Java leaves out the one at the start.
  if (mode === "split" && target !== "go" && f.canBeEmpty && (f.canTake || f.emptyAtEnd || (f.emptyAtStart && target !== "java"))) {
    notes.push({ level: "warning", text: "The pattern can match nothing. This engine then adds empty pieces, most of them at the start or the end, which JavaScript does not." });
  }
  if (mode === "split" && f.skippedGroup && (target === "php" || target === "csharp")) {
    notes.push({ level: "warning", text: "When a group takes no part, JavaScript's split adds an undefined piece for it. Here such a piece is missing or empty." });
  }
  if (target === "csharp" && mixesNames(input.ast) && (f.backrefs || mode === "replace" || mode === "split")) {
    notes.push({ level: "info", text: mode === "split" ? ".NET numbers the unnamed groups first and the named ones after them. The pieces that Split adds for groups come in that order too." : ".NET numbers the unnamed groups first and the named ones after them. The numbers here were changed to fit." });
  }
  if (f.properties.some((p) => stringProperty.test(p))) {
    notes.push({ level: "error", text: "Properties of strings such as \\p{RGI_Emoji} exist only in JavaScript's v mode." });
  }
  // Rust knows classes in classes, && and --, and Java all of them but --.
  if (target === "rust" ? f.classStrings : target === "java" ? f.setMinus || f.classStrings : f.setOperations) {
    notes.push({
      level: "error",
      text:
        target === "rust"
          ? "\\q{…} exists only in JavaScript's v mode. Write its texts as alternatives instead, such as (?:abc|[a-z])."
          : target === "java"
            ? "Nested classes and set operations use different syntax in Java: it supports intersection ([a-z&&[^aeiou]]) but not -- or \\q{…}. Rewrite the class by hand."
            : `Nested classes, set operations (&&, --) and \\q{…} from JavaScript's v flag are not available in ${name}. Rewrite the class by hand.`,
    });
  }
  if (target === "java" && f.names.some((n) => !/^[A-Za-z][A-Za-z0-9]*$/.test(n))) {
    notes.push({ level: "error", text: "Java group names may contain only letters and digits and must start with a letter: rename groups that use _ or $." });
  }
  if (target === "go" && f.nestedRepeat > 1000) {
    notes.push({ level: "error", text: f.maxRepeat > 1000 ? "Go rejects repeat counts above 1000." : "Go rejects repeats inside each other that multiply to more than 1000." });
  }
  if (target === "php" && f.maxRepeat > 65535) {
    notes.push({ level: "error", text: "PCRE rejects repeat counts above 65535." });
  }
  if (target === "python" && f.names.length > 0) {
    notes.push({ level: "info", text: "Named groups were rewritten as (?P<name>…), the form every Python version accepts." });
  } else if (re2 && f.names.length > 0) {
    notes.push({ level: "info", text: `Named groups were rewritten as (?P<name>…), which every version of ${target === "go" ? "Go" : "the regex crate"} accepts.` });
  }

  // Shorthand classes.
  if (target === "python") {
    if (pythonAscii(input, f) && !f.digit && !f.word && !f.wordBoundary) {
      notes.push({ level: "info", text: "re.ASCII was added. Without it Python takes more letters as equal when case is ignored, such as s and ſ." });
    } else if (pythonAscii(input, f)) {
      notes.push({ level: "info", text: "re.ASCII was added so that \\d, \\w and \\b cover ASCII only, as they do in JavaScript. Remove it to match digits and letters of every script." });
    }
  }
  if (spellsOut(target, input, f)) {
    if (f.digit || f.word || (f.wordBoundary && (target === "rust" || target === "python"))) {
      notes.push({ level: "info", text: "\\d, \\w and \\b cover the letters and digits of every script here. They were written out so that they mean ASCII only, as in JavaScript." });
    }
    if (f.wordBoundary && (target === "csharp" || target === "php")) {
      notes.push({ level: "warning", text: "\\b counts the letters of every script as word characters here. In JavaScript only A to Z, a to z, digits and _ count." });
    }
    if (f.negatedInClass) {
      notes.push({ level: "warning", text: "\\D and \\W inside a class could not be written out: here they leave out the digits and letters of every script, not only the ASCII ones." });
    }
  }
  if (target === "java" && f.wordBoundary) {
    notes.push({ level: "info", text: "Before Java 19, \\b also counted the letters of other scripts as word characters." });
  }
  if (f.lineAnchors) {
    notes.push({ level: "info", text: target === "java" ? "Java takes \\r\\n as one line break. JavaScript's ^ and $ also match between the two signs." : "With the m flag, ^ and $ only know the line break \\n here. JavaScript's also stop at \\r and at the Unicode line separators." });
  }
  if (f.lineStartAtEnd && (target === "java" || target === "php")) {
    notes.push({ level: "warning", text: "After a line break at the very end of the text, JavaScript's ^ matches once more with the m flag. {name}'s does not.", vars: { name } });
  }
  if (f.space) {
    const ascii = target === "go" || target === "java" || (target === "php" && !phpUnicode(input, f));
    notes.push({ level: "info", text: ascii ? `\\s is ASCII-only in ${name} (space, tab and line breaks). JavaScript's \\s also matches Unicode spaces such as the non-breaking space.` : "\\s is not quite the same here: JavaScript's also takes U+FEFF, which some files begin with, but no control characters such as U+0085." });
  }
  if (f.shortDot && target !== "java") {
    notes.push({ level: "info", text: "Without the s flag the dot stops at \\n here. JavaScript's dot also stops at \\r and the Unicode line separators." });
  }
  if (target === "java" && javaUnicodeCase(input, f)) {
    notes.push({ level: "info", text: "Pattern.UNICODE_CASE was added so that case-insensitive matching covers non-ASCII letters." });
  }
  if (target === "csharp" && f.anyCase) {
    notes.push({ level: "info", text: "RegexOptions.CultureInvariant was added. Without it, upper and lower case follow the language of the computer: in Turkish, i and I are two different letters." });
  }
  const [more, less] = foldedLetters(target, input, f);
  if (more) notes.push({ level: "info", text: "When case is ignored, {name} takes these letters as equal, JavaScript does not: {letters}.", vars: { name, letters: more } });
  if (less) notes.push({ level: "info", text: "When case is ignored, JavaScript takes these letters as equal, {name} does not: {letters}.", vars: { name, letters: less } });

  // What counts as one character.
  if (!unicode && (f.halvesInClass || f.astralRepeated) && target !== "csharp") {
    notes.push({ level: "warning", text: "Without the u flag JavaScript sees two halves in an emoji that stands in a class or is repeated. {name} sees the whole: set the u flag to get the same.", vars: { name } });
  } else if (!unicode && f.countedChar && target !== "csharp") {
    notes.push({ level: "info", text: "Without the u flag JavaScript counts an emoji as two characters. {name} counts it as one.", vars: { name } });
  } else if (unicode && f.countedChar && target === "csharp") {
    notes.push({ level: "info", text: "With the u flag JavaScript counts an emoji as one character. .NET counts it as two." });
  }
  if (target === "python" && mode === "match") {
    notes.push({ level: "info", text: "Python's positions count an emoji as one character, JavaScript's as two." });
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
  if (target === "csharp" && unicode && f.astralInClass) {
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
        // Java would read a digit behind $1 as a part of the number.
        if (target === "java" && /\$\d+$/.test(out) && /^\d/.test(token.value)) out += "\\";
        out += literal(token.value);
        break;
      case "dollar":
        out += literal("$");
        break;
      case "group":
        if (target === "csharp" && ast && mixesNames(ast)) {
          const there = numberInDotNet(ast, token.number);
          out += there && "name" in there ? `\${${there.name}}` : `\${${there?.number ?? token.number}}`;
        } else out += target === "python" ? `\\g<${token.number}>` : target === "java" ? `$${token.number}` : `\${${token.number}}`;
        break;
      case "named":
        // A name that no group has stands for nothing in JavaScript.
        if (numberOf(token.name) === undefined) break;
        if (target === "python") out += `\\g<${token.name}>`;
        else if (target === "php") out += `\${${numberOf(token.name)}}`;
        else out += `\${${token.name}}`;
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
  if (f.switches) notes.push({ level: "info", text: "Flags for a part of the pattern, such as (?i:…), need a recent runtime: Chrome 125, Firefox 132, Safari 26 or Node.js 23." });
  if (f.duplicateNames) notes.push({ level: "info", text: "Two groups with the same name need a recent runtime: Chrome 125, Firefox 129, Safari 17 or Node.js 23." });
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

function targetSnippet(target: Target, pattern: string, input: CodegenInput, f: Features, notes: CodeNote[]): string {
  const { flags, mode } = input;
  const global = flags.includes("g");
  const insensitive = flags.includes("i");
  const multiline = flags.includes("m");
  const dotAll = flags.includes("s");
  const tokens = parseTemplate(unescapeTemplate(input.replacement), f.groupCount, f.names.length > 0);
  const replacement = mode === "replace" ? translateReplacement(target, tokens, input.ast, notes) : "";
  const inline = `${insensitive ? "i" : ""}${multiline ? "m" : ""}${dotAll ? "s" : ""}`;

  switch (target) {
    case "python": {
      const opts: string[] = [];
      if (insensitive) opts.push("re.IGNORECASE");
      if (multiline) opts.push("re.MULTILINE");
      if (dotAll) opts.push("re.DOTALL");
      if (pythonAscii(input, f)) opts.push("re.ASCII");
      const lines = ["import re", "", `pattern = re.compile(${pythonRaw(pattern)}${opts.length ? `, ${opts.join(" | ")}` : ""})`, `text = ${json(placeholder())}`, ""];
      if (mode === "replace") lines.push(`result = pattern.sub(${json(replacement)}, text${global ? "" : ", count=1"})`, "print(result)");
      else if (mode === "split") lines.push(`parts = pattern.split(text)`, "print(parts)");
      else if (mode === "list") lines.push(global ? "items = [match.group(0) for match in pattern.finditer(text)]" : "items = [match.group(0) for match in [pattern.search(text)] if match]", "print(items)");
      else if (global) lines.push("for match in pattern.finditer(text):", f.groupCount > 0 ? "    print(match.start(), match.group(0), match.groups())" : "    print(match.start(), match.group(0))");
      else lines.push("match = pattern.search(text)", "if match:", f.groupCount > 0 ? "    print(match.start(), match.group(0), match.groups())" : "    print(match.start(), match.group(0))");
      if (mode === "match") notes.push({ level: "info", text: "Python reports positions in whole characters, not UTF-16 code units as in JavaScript: an emoji counts as one." });
      return lines.join("\n");
    }
    case "php": {
      const unicode = phpUnicode(input, f);
      const literal = phpDelimited(pattern, `${inline}${unicode ? "u" : ""}`);
      if (unicode) notes.push({ level: "info", text: "The u modifier makes PCRE treat the pattern and the text as UTF-8." });
      const lines = ["<?php", "", `$pattern = ${literal};`, `$text = ${phpSingle(placeholder())};`, ""];
      if (mode === "replace") lines.push(`$result = preg_replace($pattern, ${phpString(replacement)}, $text${global ? "" : ", 1"});`, "echo $result, PHP_EOL;");
      else if (mode === "split") lines.push(`$parts = preg_split($pattern, $text${f.groupCount > 0 ? ", -1, PREG_SPLIT_DELIM_CAPTURE" : ""});`, "print_r($parts);");
      else if (mode === "list") lines.push(global ? "preg_match_all($pattern, $text, $matches);" : "preg_match($pattern, $text, $match);", global ? "$items = $matches[0];" : "$items = $match ? [$match[0]] : [];", "print_r($items);");
      else if (global) lines.push("preg_match_all($pattern, $text, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE);", "foreach ($matches as $match) {", "    echo $match[0][1], ': ', $match[0][0], PHP_EOL;", "}");
      else lines.push("if (preg_match($pattern, $text, $match, PREG_OFFSET_CAPTURE)) {", "    echo $match[0][1], ': ', $match[0][0], PHP_EOL;", "}");
      if (mode === "match") notes.push({ level: "info", text: "PCRE reports positions as byte offsets, not UTF-16 code units as in JavaScript." });
      return lines.join("\n");
    }
    case "java": {
      const opts: string[] = [];
      if (insensitive) opts.push("Pattern.CASE_INSENSITIVE");
      if (javaUnicodeCase(input, f)) opts.push("Pattern.UNICODE_CASE");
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
      if (f.anyCase) opts.push("RegexOptions.CultureInvariant");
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
  const f = analyze(input.ast, input.pattern, input.flags);
  let code: string;
  let rewritten = false;
  if (language === "javascript" || language === "typescript") code = scriptSnippet(language === "typescript", input, f, notes);
  else {
    const pattern = translatePattern(language, input, f, notes);
    rewritten = pattern !== input.pattern;
    portabilityNotes(language, input, f, notes);
    code = targetSnippet(language, pattern, input, f, notes);
  }
  const order = { error: 0, warning: 1, info: 2 };
  notes.sort((a, b) => order[a.level] - order[b.level]);
  return { language, code, notes, rewritten };
}
