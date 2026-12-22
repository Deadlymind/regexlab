import { locale, t } from "../../i18n";
export interface CheatEntry {
  /** What to type. */
  syntax: string;
  name: string;
  description: string;
  /** A tiny pattern and a string it matches in, to make the entry concrete. */
  example?: { pattern: string; text: string };
  /** Extra words to search by. */
  keywords?: string;
}

export interface CheatSection {
  id: string;
  title: string;
  entries: CheatEntry[];
}

export const CHEATSHEET: CheatSection[] = [
  {
    id: "characters",
    title: "Characters",
    entries: [
      { syntax: "a", name: "Literal character", description: "Letters, digits and most punctuation match themselves.", example: { pattern: "cat", text: "concatenate" } },
      { syntax: ".", name: "Any character", description: "Any single character except a line break. With the s flag it matches line breaks too.", example: { pattern: "c.t", text: "cat cut c-t" }, keywords: "dot wildcard" },
      { syntax: "\\.", name: "Escaped character", description: "A backslash makes a special character literal. These need escaping outside a class: . * + ? ^ $ ( ) [ ] { } | \\ and / in a regex literal.", example: { pattern: "3\\.14", text: "pi is 3.14" }, keywords: "escape backslash literal dot" },
      { syntax: "\\d", name: "Digit", description: "One digit, 0 to 9. \\D is the opposite: anything that is not a digit.", example: { pattern: "\\d\\d", text: "room 42" }, keywords: "number numeric" },
      { syntax: "\\w", name: "Word character", description: "A letter a–z or A–Z, a digit or an underscore. \\W is the opposite. Accented letters are not included.", example: { pattern: "\\w+", text: "snake_case-2" }, keywords: "alphanumeric letter" },
      { syntax: "\\s", name: "Whitespace", description: "A space, tab, line break or other Unicode space. \\S is the opposite: anything that is not whitespace.", example: { pattern: "a\\sb", text: "a b" }, keywords: "space blank" },
      { syntax: "\\t  \\n  \\r", name: "Tab and line breaks", description: "Tab, line feed and carriage return. Windows line endings are \\r\\n; write \\r?\\n to accept both kinds.", keywords: "newline tab crlf" },
      { syntax: "\\v  \\f", name: "Vertical tab and form feed", description: "Two control characters from the days of line printers. \\s matches them too.", keywords: "page break" },
      { syntax: "\\xHH", name: "Hex escape", description: "The character with a two-digit hex code, for example \\x41 for A.", example: { pattern: "\\x41", text: "A" }, keywords: "hexadecimal code" },
      { syntax: "\\uHHHH", name: "Unicode escape", description: "The character with a four-digit hex code, for example \\u00e9 for é. With the u flag, \\u{1F600} reaches every code point.", example: { pattern: "\\u00e9", text: "café" }, keywords: "code point" },
      { syntax: "\\0", name: "NUL character", description: "The character with code 0. Must not be followed by another digit.", keywords: "null zero" },
      { syntax: "\\cX", name: "Control character", description: "A control character by letter: \\cJ is line feed, \\cM is carriage return.", keywords: "ctrl" },
    ],
  },
  {
    id: "classes",
    title: "Character classes",
    entries: [
      { syntax: "[abc]", name: "Class", description: "Any one of the listed characters.", example: { pattern: "gr[ae]y", text: "gray and grey" }, keywords: "set bracket" },
      { syntax: "[^abc]", name: "Negated class", description: "Any one character that is not listed. It does match line breaks.", example: { pattern: "[^aeiou ]", text: "audio book" }, keywords: "not except caret" },
      { syntax: "[a-z]", name: "Range", description: "Any character between the two, by character code. Combine freely: [A-Za-z0-9_].", example: { pattern: "[a-f0-9]+", text: "#c0ffee" }, keywords: "hyphen dash" },
      { syntax: "[\\d\\s.-]", name: "Escapes in a class", description: "Shorthands work inside a class. Most special characters are literal there: only ] \\ ^ and - need care. Put - first or last to mean a literal hyphen.", example: { pattern: "[\\d.-]+", text: "-12.5 units" } },
      { syntax: "[\\b]", name: "Backspace", description: "Inside a class \\b means the backspace character, not a word boundary." },
      { syntax: "[^]", name: "Anything", description: "An empty negated class matches any character at all, including line breaks. Specific to JavaScript; [\\s\\S] is the portable spelling.", keywords: "any all" },
      { syntax: "\\p{L}", name: "Unicode property", description: "A character with a Unicode property, such as \\p{L} (letter), \\p{Lu} (upper case), \\p{N} (number) or \\p{Script=Greek}. Needs the u or v flag. \\P{…} is the opposite.", example: { pattern: "\\p{L}+", text: "naïve café" }, keywords: "unicode category script letter" },
      { syntax: "[\\p{L}--[a-z]]", name: "Set subtraction", description: "With the v flag: everything in the first set that is not in the second.", keywords: "difference minus v flag" },
      { syntax: "[\\p{L}&&\\p{ASCII}]", name: "Set intersection", description: "With the v flag: only characters that are in both sets.", keywords: "and v flag" },
      { syntax: "[\\q{abc|de}]", name: "Strings in a class", description: "With the v flag: a class may contain whole strings, written inside \\q{…} and separated by |.", keywords: "v flag string" },
    ],
  },
  {
    id: "anchors",
    title: "Anchors and boundaries",
    entries: [
      { syntax: "^", name: "Start", description: "The start of the text. With the m flag, also the start of every line.", example: { pattern: "^\\w+", text: "first word only" }, keywords: "beginning caret" },
      { syntax: "$", name: "End", description: "The end of the text. With the m flag, also the end of every line.", example: { pattern: "\\w+$", text: "last word only" }, keywords: "dollar finish" },
      { syntax: "\\b", name: "Word boundary", description: "The position between a word character and a non-word character. The ends of the text count as non-word characters. Matches no characters.", example: { pattern: "\\bcat\\b", text: "cat concat cat" }, keywords: "whole word" },
      { syntax: "\\B", name: "Not a word boundary", description: "Any position that is not a word boundary: inside a word, or between two non-word characters.", example: { pattern: "\\Bcat", text: "cat concat" } },
    ],
  },
  {
    id: "quantifiers",
    title: "Quantifiers",
    entries: [
      { syntax: "a*", name: "Zero or more", description: "As many as possible, including none.", example: { pattern: "go*gle", text: "ggle gogle google" }, keywords: "star repeat" },
      { syntax: "a+", name: "One or more", description: "At least one, as many as possible.", example: { pattern: "\\d+", text: "1 22 333" }, keywords: "plus repeat" },
      { syntax: "a?", name: "Optional", description: "Zero or one.", example: { pattern: "colou?r", text: "color colour" }, keywords: "question mark maybe" },
      { syntax: "a{3}", name: "Exactly n", description: "Exactly three times.", example: { pattern: "\\d{4}", text: "year 2024" }, keywords: "count braces" },
      { syntax: "a{2,}", name: "n or more", description: "At least two times, with no upper limit.", example: { pattern: "o{2,}", text: "so soo sooo" } },
      { syntax: "a{2,4}", name: "Between n and m", description: "From two to four times, as many as possible.", example: { pattern: "\\d{2,4}", text: "1 22 4444 55555" }, keywords: "range" },
      { syntax: "a*?  a+?  a??", name: "Lazy", description: "A ? after any quantifier makes it lazy: it takes as few as possible and grows only when the rest of the pattern cannot match.", example: { pattern: "<.+?>", text: "<b>bold</b>" }, keywords: "non-greedy reluctant minimal" },
    ],
  },
  {
    id: "groups",
    title: "Groups and references",
    entries: [
      { syntax: "(abc)", name: "Capturing group", description: "Groups tokens and remembers what they matched. Groups are numbered by their opening bracket, from 1.", example: { pattern: "(\\d+)-(\\d+)", text: "10-20" }, keywords: "parentheses capture" },
      { syntax: "(?<name>abc)", name: "Named group", description: "A capturing group with a name, available as match.groups.name and $<name>.", example: { pattern: "(?<year>\\d{4})", text: "in 2024" }, keywords: "named capture" },
      { syntax: "(?:abc)", name: "Non-capturing group", description: "Groups tokens without capturing: use it to apply a quantifier or an alternation to several tokens.", example: { pattern: "(?:ab)+", text: "ababab" }, keywords: "cluster" },
      { syntax: "a|b", name: "Alternation", description: "Either side. It has the lowest precedence, so ^a|b$ means (^a)|(b$): group the alternatives to limit its reach.", example: { pattern: "cat|dog", text: "cat and dog" }, keywords: "or pipe" },
      { syntax: "\\1", name: "Backreference", description: "The same text that group 1 matched. Not the same pattern: the same characters.", example: { pattern: "(\\w)\\1", text: "hello wall" }, keywords: "repeat same" },
      { syntax: "\\k<name>", name: "Named backreference", description: "The same text that the named group matched.", example: { pattern: "(?<q>['\"]).*?\\k<q>", text: "say 'hi' now" } },
      { syntax: "(?i:abc)", name: "Inline flags", description: "Switches the i, m or s flag on, or off with (?-i:…), for the contents of the group only. Recent engines only (Chrome 125, Firefox 132, Safari 26).", keywords: "modifiers case insensitive" },
    ],
  },
  {
    id: "lookaround",
    title: "Lookaround",
    entries: [
      { syntax: "(?=abc)", name: "Positive lookahead", description: "Succeeds if abc follows, without consuming it.", example: { pattern: "\\d+(?= USD)", text: "100 USD, 80 EUR" }, keywords: "followed by assertion" },
      { syntax: "(?!abc)", name: "Negative lookahead", description: "Succeeds if abc does not follow.", example: { pattern: "\\b\\d+\\b(?! USD)", text: "100 USD, 80 EUR" }, keywords: "not followed by assertion" },
      { syntax: "(?<=abc)", name: "Positive lookbehind", description: "Succeeds if abc comes just before this position.", example: { pattern: "(?<=\\$)\\d+", text: "$40 and 40" }, keywords: "preceded by assertion" },
      { syntax: "(?<!abc)", name: "Negative lookbehind", description: "Succeeds if abc does not come just before this position.", example: { pattern: "(?<!\\$)\\b\\d+", text: "$40 and 50" }, keywords: "not preceded by assertion" },
    ],
  },
  {
    id: "flags",
    title: "Flags",
    entries: [
      { syntax: "g", name: "Global", description: "Find every match, not just the first.", keywords: "all" },
      { syntax: "i", name: "Ignore case", description: "Letters match both upper and lower case.", keywords: "case insensitive" },
      { syntax: "m", name: "Multiline", description: "^ and $ match at the start and end of each line.", keywords: "lines" },
      { syntax: "s", name: "Dot all", description: "The dot also matches line breaks.", keywords: "single line dotall" },
      { syntax: "u", name: "Unicode", description: "Works in code points, enables \\u{…} and \\p{…}, and rejects meaningless escapes.", keywords: "utf" },
      { syntax: "v", name: "Unicode sets", description: "Like u, with set operations and strings in classes. Cannot be combined with u.", keywords: "unicode sets" },
      { syntax: "y", name: "Sticky", description: "Each match must start exactly at lastIndex, with no searching ahead.", keywords: "anchored" },
      { syntax: "d", name: "Indices", description: "Adds match.indices with the start and end of every group.", keywords: "hasIndices positions" },
    ],
  },
  {
    id: "replacement",
    title: "Replacement tokens",
    entries: [
      { syntax: "$1", name: "Group by number", description: "The text captured by group 1. Up to two digits: $12 is group 12 if it exists.", keywords: "substitution replace" },
      { syntax: "$<name>", name: "Group by name", description: "The text captured by the named group.", keywords: "substitution replace" },
      { syntax: "$&", name: "Whole match", description: "The complete matched text.", keywords: "substitution replace entire" },
      { syntax: "$`", name: "Before the match", description: "Everything in the input before the match.", keywords: "prefix left context" },
      { syntax: "$'", name: "After the match", description: "Everything in the input after the match.", keywords: "suffix right context" },
      { syntax: "$$", name: "Dollar sign", description: "A literal $.", keywords: "escape" },
    ],
  },
];

/** Sections with only the entries that contain every word of the query. Empty sections are dropped. */
export function searchCheatsheet(query: string): CheatSection[] {
  const words = query.toLocaleLowerCase(locale()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return CHEATSHEET;
  return CHEATSHEET.map((section) => ({
    ...section,
    entries: section.entries.filter((e) => {
      const haystack = `${e.syntax} ${e.name} ${e.description} ${e.keywords ?? ""} ${section.title} ${t(section.title)} ${t(e.name)} ${t(e.description)}`.toLocaleLowerCase(locale());
      return words.every((w) => haystack.includes(w));
    }),
  })).filter((section) => section.entries.length > 0);
}
