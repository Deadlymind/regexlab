import { describe, expect, it } from "vitest";
import { generateCode, LANGUAGES, type CodegenInput, type LanguageId } from "../codegen";
import { LIBRARY } from "../library";
import { tryParse } from "../parser";
import type { Mode } from "../state";

function gen(language: LanguageId, pattern: string, flags = "", mode: Mode = "match", replacement = "") {
  const parsed = tryParse(pattern, flags);
  const input: CodegenInput = { pattern, flags, ast: parsed.ok ? parsed.ast : null, mode, replacement };
  return generateCode(language, input);
}
const levels = (s: ReturnType<typeof gen>, level: string) => s.notes.filter((n) => n.level === level).map((n) => n.text);

describe("generateCode: JavaScript and TypeScript", () => {
  it("writes a regex literal and escapes slashes outside classes", () => {
    expect(gen("javascript", "a/b[/]", "g").code).toContain("const regex = /a\\/b[/]/g;");
    expect(gen("javascript", "https?:\\/\\/", "").code).toContain("/https?:\\/\\//;");
  });

  it("falls back to new RegExp for patterns that cannot be literals", () => {
    expect(gen("javascript", "", "g").code).toContain('new RegExp("", "g")');
    expect(gen("javascript", "a\nb").code).toContain('new RegExp("a\\nb")');
  });

  it("produces code that really runs", () => {
    const { code } = gen("javascript", "(\\d+)-(\\d+)", "g", "replace", "$2-$1\\n");
    const fn = new Function(`${code.replace('"your text here"', '"10-20 30-40"').replace("console.log(result);", "")}\nreturn result;`);
    expect(fn()).toBe("20-10\n 40-30\n");
    const list = gen("javascript", "\\d+", "g", "list").code;
    expect(new Function(`${list.replace('"your text here"', '"a1b22"').replace("console.log(items);", "")}\nreturn items;`)()).toEqual(["1", "22"]);
  });

  it("adapts the usage to the mode and to the g flag", () => {
    expect(gen("javascript", "a", "g").code).toContain("matchAll");
    expect(gen("javascript", "a", "").code).toContain("regex.exec(text)");
    expect(gen("javascript", "a", "g", "split").code).toContain("text.split(regex)");
    expect(gen("typescript", "(a)", "g", "split").code).toContain("(string | undefined)[]");
  });

  it("adds types and tsconfig notes for TypeScript", () => {
    const s = gen("typescript", "(?<n>a)", "gd");
    expect(s.code).toContain("const regex: RegExp = ");
    expect(s.code).toContain("const text: string = ");
    expect(levels(s, "info").join(" ")).toMatch(/ES2022 for the d flag/);
    expect(levels(s, "info").join(" ")).toMatch(/ES2018/);
  });
});

describe("generateCode: what only recent browsers know", () => {
  it("is named for JavaScript and TypeScript", () => {
    for (const language of ["javascript", "typescript"] as const) {
      const remarks = (pattern: string) => levels(gen(language, pattern), "info").join(" ");
      expect(remarks("(?i:a)")).toContain("Safari 26");
      expect(remarks("(?<a>x)|(?<a>y)")).toContain("Firefox 129");
      expect(remarks("(?:a)(?<a>x)|(?<b>y)")).not.toContain("Safari");
    }
  });
});

describe("generateCode: pattern translation", () => {
  it("rewrites named groups and named backreferences for Python", () => {
    const s = gen("python", "(?<q>a)\\k<q>");
    expect(s.code).toContain('r"(?P<q>a)(?P=q)"');
  });

  it("uses Python flags and adds re.ASCII when it keeps JavaScript's meaning", () => {
    expect(gen("python", "\\d+", "gims").code).toContain("re.IGNORECASE | re.MULTILINE | re.DOTALL | re.ASCII");
    // re.ASCII would narrow \s as well, so the digits are written out instead.
    expect(gen("python", "\\d+\\s").code).toContain('re.compile(r"[0-9]+\\s")');
    expect(gen("python", "\\bé\\b", "i").code).toContain('re.compile(r"(?a:\\b)é(?a:\\b)", re.IGNORECASE)');
    expect(gen("python", "a", "g").code).toContain("finditer");
    expect(gen("python", "a", "").code).toContain("pattern.search(text)");
  });

  it("rewrites $ so it keeps meaning end of text", () => {
    expect(gen("python", "a$").code).toContain('r"a\\Z"');
    expect(gen("java", "a$").code).toContain('"a\\\\z"');
    expect(gen("csharp", "a$").code).toContain('@"a\\z"');
    expect(gen("php", "a$").code).toContain("'/a\\z/'");
    expect(gen("python", "a$", "m").code).toContain('r"a$"');
    expect(gen("go", "a$").code).toContain("`a$`");
    expect(gen("python", "[$]").code).toContain('r"[$]"');
  });

  it("minds flags that are switched for a part of the pattern", () => {
    // Where the m flag is on, $ means the end of a line and stays.
    expect(gen("python", "(?m:^a$)|b$").code).toContain('r"(?m:^a$)|b\\Z"');
    expect(gen("php", "(?m:^a$)|b$").code).toContain("(?m:^a$)|b\\z");
    expect(gen("csharp", "(?-m:a$)|b$", "m").code).toContain('@"(?-m:a\\z)|b$"');
    expect(gen("java", "(?m:(?-m:a$)$)").code).toContain('"(?m:(?-m:a\\\\z)$)"');
    // Upper and lower case beyond A to Z.
    expect(gen("python", "(?i:é)\\d").code).not.toContain("re.ASCII");
    expect(gen("java", "(?i:é)").code).toContain("Pattern.UNICODE_CASE");
    expect(gen("java", "(?i:e)").code).not.toContain("Pattern.UNICODE_CASE");
    const remarks = (...input: Parameters<typeof gen>) => levels(gen(...input), "info").join(" ");
    expect(remarks("python", "(?s:.)")).not.toContain("Without the s flag");
    expect(remarks("python", "(?-s:.)", "s")).toContain("Without the s flag");
    expect(remarks("go", "(?m:^a)")).toContain("With the m flag");
    expect(remarks("go", "(?-m:^a)", "m")).not.toContain("With the m flag");
  });

  it("converts escapes other engines read differently", () => {
    expect(gen("python", "\\u{1F600}\\u00e9", "u").code).toContain('r"\\U0001F600\\u00E9"');
    expect(gen("go", "\\u{1F600}\\u00e9\\cJ", "u").code).toContain("`\\x{1F600}\\x{E9}\\x0A`");
    expect(gen("csharp", "\\u{1F600}", "u").code).toContain('@"\\uD83D\\uDE00"');
    expect(gen("java", "\\0\\v").code).toContain('"\\\\x00\\\\x0B"');
    expect(gen("python", "[^]a[]").code).toContain('r"[\\s\\S]a[^\\s\\S]"');
    expect(gen("rust", "\\q\\101").code).toContain('r"q\\x41"');
    expect(gen("java", "\\p{Script=Greek}", "u").code).toContain("\\\\p{IsGreek}");
    expect(gen("go", "\\P{sc=Greek}", "u").code).toContain("\\P{Greek}");
  });

  it("puts flags inline for Go and Rust", () => {
    expect(gen("go", "a.b", "gims").code).toContain("regexp.MustCompile(`(?ims)a.b`)");
    expect(gen("rust", "a", "i").code).toContain('Regex::new(r"(?i)a")');
    expect(gen("go", "a`b").code).toContain('regexp.MustCompile("a`b")');
    expect(gen("rust", 'a"b').code).toContain('Regex::new(r#"a"b"#)');
  });

  it("picks string forms that survive quotes and backslashes", () => {
    expect(gen("python", 'a"b').code).toContain("r'a\"b'");
    expect(gen("python", "a\"b'c").code).toContain('"a\\"b\'c"');
    expect(gen("csharp", 'a"b').code).toContain('@"a""b"');
    expect(gen("java", '\\d"').code).toContain('"\\\\d\\""');
    expect(gen("php", "a/b").code).toContain("'~a/b~'");
    expect(gen("php", "it's \\\\ \\d").code).toContain("'/it\\'s \\\\\\ \\d/'");
  });

  it("adds PHP's u modifier when the pattern needs it", () => {
    expect(gen("php", "é", "gi").code).toContain("'/é/iu'");
    expect(gen("php", "a", "gi").code).toContain("'/a/i'");
  });
});

describe("generateCode: portability notes", () => {
  it("reports features RE2 engines do not have", () => {
    for (const lang of ["go", "rust"] as const) {
      expect(levels(gen(lang, "a(?=b)"), "error").join(" ")).toMatch(/lookahead or lookbehind/);
      expect(levels(gen(lang, "(a)\\1"), "error").join(" ")).toMatch(/backreferences/);
      expect(levels(gen(lang, "a+"), "error")).toEqual([]);
    }
  });

  it("reports lookbehind limits", () => {
    expect(levels(gen("python", "(?<=a+)b"), "error").join(" ")).toMatch(/fixed number of characters/);
    expect(levels(gen("python", "(?<=ab|c)d"), "error").join(" ")).toMatch(/fixed number/);
    expect(levels(gen("python", "(?<=ab)c"), "error")).toEqual([]);
    expect(levels(gen("java", "(?<=a+)b"), "warning").join(" ")).toMatch(/cannot be relied on with/);
    // What Java 25 really refuses, and what it takes.
    for (const one of ["(?<=(?:a|b){1,2})c", "(?<=(?:ab?){2})c", "(?<=(?:a|b)+)c", "(?<!([^]{2}|^a){1,2}b)c", "(?<=(a|b){0,1})c"]) expect(levels(gen("java", one), "error").join(" "), one).toMatch(/refuses a repeated group/);
    for (const one of ["(?<=(?:a|b)(?:a|b)?)c", "(?<=x(?:a{2}b){1,2})c", "(?<=(?:ab){1,3})c", "(?:a|b){1,2}c", "(?<=a(?=(?:b|c){2}))b", "(?<=a{1,3})b"]) expect(levels(gen("java", one), "error"), one).toEqual([]);
    expect(levels(gen("csharp", "(?<=a+)b"), "error")).toEqual([]);
    expect(levels(gen("php", "(a(?<=\\1a))b"), "error").join(" ")).toMatch(/never unbounded/);
    expect(levels(gen("php", "(ab)(?<=\\1)c"), "error")).toEqual([]);
  });

  it("reports Unicode property and v-flag differences", () => {
    expect(levels(gen("python", "\\p{L}", "u"), "error").join(" ")).toMatch(/does not support \\p/);
    expect(levels(gen("csharp", "\\p{Script=Greek}", "u"), "error").join(" ")).toMatch(/Script/);
    expect(levels(gen("go", "[\\p{L}--[a-z]]", "v"), "error").join(" ")).toMatch(/set operations/);
    expect(levels(gen("java", "(?<my_name>a)"), "error").join(" ")).toMatch(/group names/);
  });

  it("explains flags that have no equivalent", () => {
    expect(levels(gen("python", "a", "y"), "warning").join(" ")).toMatch(/sticky/);
    expect(levels(gen("go", "a", "d"), "info").join(" ")).toMatch(/d flag is not needed/);
    expect(levels(gen("go", "a", "", "replace", "b"), "warning").join(" ")).toMatch(/no replace-first/);
  });

  it("writes out the shorthands that cover every script elsewhere", () => {
    expect(gen("csharp", "\\d[\\w-]\\W").code).toContain('@"[0-9][A-Za-z0-9_-][^A-Za-z0-9_]"');
    expect(gen("rust", "\\b\\w+\\b").code).toContain('r"(?-u:\\b)[A-Za-z0-9_]+(?-u:\\b)"');
    expect(gen("php", "\\d.").code).toContain("'/[0-9]./u'");
    expect(gen("php", "\\d").code).toContain("'/\\d/'");
    expect(levels(gen("csharp", "\\ba"), "warning").join(" ")).toMatch(/every script as word characters/);
    expect(levels(gen("csharp", "[\\W_]"), "warning").join(" ")).toMatch(/could not be written out/);
    expect(levels(gen("go", "\\s"), "info").join(" ")).toMatch(/ASCII-only/);
  });

  it("escapes what is a plain sign in JavaScript only", () => {
    expect(gen("java", "a{b}").code).toContain('"a\\\\{b}"');
    expect(gen("python", "a{,3}").code).toContain('r"a\\{,3}"');
    expect(gen("csharp", "[a-z-[x]").code).toContain('@"[a-z-\\[x]"');
    expect(gen("php", "[[:alpha:]").code).toContain("'/[\\[:alpha:]/'");
    expect(gen("java", "[a&&b]").code).toContain('"[a\\\\&\\\\&b]"');
    expect(gen("rust", "[+--]").code).toContain('r"[+-\\-]"');
    expect(gen("go", "https?:\\/\\/").code).toContain("`https?://`");
  });

  it("follows the numbers that .NET gives to groups", () => {
    const pattern = "(?<year>\\d+)-(\\d+)-(\\d+)";
    const s = gen("csharp", pattern, "g", "replace", "$3/$2/$1");
    expect(s.code).toContain('"${2}/${1}/${year}"');
    expect(levels(s, "info").join(" ")).toMatch(/unnamed groups first/);
    expect(gen("csharp", "(?<q>['\"])(x)\\2\\1").code).toContain("(x)\\1\\k<q>");
    expect(gen("csharp", "(a)(b)", "g", "replace", "$2$1").code).toContain('"${2}${1}"');
  });

  it("warns when a backreference may find its group empty", () => {
    const missing = (pattern: string) => levels(gen("php", pattern), "warning").some((text) => /taken no part/.test(text));
    for (const pattern of ["(a)?\\1", "(?:(a)|b)\\1", "\\1(a)", "(?!(a))\\1", "(a\\1)", "(?:x(a))*\\1"]) expect(missing(pattern), pattern).toBe(true);
    for (const pattern of ["(a)\\1", "(a|b)\\1", "(?:(a)\\1|b)", "(?:(a)\\1)?", "(?=(a))\\1", "(a)+\\1"]) expect(missing(pattern), pattern).toBe(false);
  });

  it("says what is refused or read differently", () => {
    expect(levels(gen("python", "(?<a>x)|(?<a>y)"), "error").join(" ")).toMatch(/same name/);
    expect(levels(gen("csharp", "(?<a>x)|(?<a>y)"), "error")).toEqual([]);
    expect(levels(gen("go", "(?<größe>x)"), "error").join(" ")).toMatch(/Rename the group/);
    expect(levels(gen("rust", "\\uD83D"), "error").join(" ")).toMatch(/half of a character pair/);
    expect(levels(gen("go", "\\p{Alphabetic}", "u"), "error").join(" ")).toMatch(/yes-or-no/);
    expect(gen("go", "\\p{Uppercase_Letter}\\p{gc=Nd}", "u").code).toContain("`\\p{Lu}\\p{Nd}`");
    expect(levels(gen("python", "x*", "g", "split"), "warning").join(" ")).toMatch(/can match nothing/);
    expect(levels(gen("python", "x+", "g", "split"), "warning")).toEqual([]);
    expect(levels(gen("php", "^a$", "m"), "info").join(" ")).toMatch(/only know the line break/);
  });

  it("knows when the pattern had to be rewritten", () => {
    expect(gen("java", "a+").rewritten).toBe(false);
    expect(gen("java", "a$").rewritten).toBe(true);
    expect(gen("javascript", "a$").rewritten).toBe(false);
  });

  it("sorts notes with errors first", () => {
    const rank = ["error", "warning", "info"];
    const order = gen("go", "(?<n>a)\\k<n>(?=b)\\s", "d").notes.map((n) => n.level);
    expect(order).toEqual([...order].sort((a, b) => rank.indexOf(a) - rank.indexOf(b)));
    expect(order[0]).toBe("error");
  });
});

// What the engines really do with these is measured in languages.test.ts, on a machine that has them.
describe("generateCode: what would find something else elsewhere", () => {
  const others = ["python", "php", "java", "csharp", "go", "rust"] as const;
  const says = (language: LanguageId, text: RegExp, ...input: [pattern: string, flags?: string, mode?: Mode, replacement?: string]) => gen(language, ...input).notes.filter((note) => text.test(note.text)).map((note) => note.level)[0];

  it("escapes a hyphen that would open a range or break the class", () => {
    expect(gen("python", "[\\w-\\.]+@").code).toContain('r"[\\w\\-\\.]+@"');
    expect(gen("php", "[\\w-\\.]").code).toContain("'/[\\w\\-\\.]/'");
    expect(gen("csharp", "[\\w-z]").code).toContain('@"[A-Za-z0-9_\\-z]"');
    expect(gen("rust", "[a-\\d]").code).toContain('r"[a\\-0-9]"');
    // JavaScript sees no range from a to z here: the hyphen before the a has used it up.
    expect(gen("go", "[\\d-a-z]").code).toContain("`[\\d\\-a\\-z]`");
    expect("5-m z".match(/[\d-a-z]/g)).toEqual(["5", "-", "z"]);
    for (const plain of ["[-\\w]", "[\\w-]", "[a-z-9]", "[a-z]"]) expect(gen("java", plain).rewritten, plain).toBe(false);
  });

  it("writes signs plainly where a backslash gives them a meaning", () => {
    expect(gen("rust", "\\<b\\>").code).toContain('r"<b>"');
    expect(gen("java", "\\<b\\>").rewritten).toBe(false);
    expect(gen("python", "(a)\\1\\8").code).toContain('r"(a)\\1\\x38"');
    expect(gen("python", "[+--b~~c]").code).toContain('r"[+-\\-b\\~\\~c]"');
  });

  it("measures lookbehinds by what they take, not by how they are written", () => {
    expect(says("python", /fixed number/, "(?<=\\$|EU)\\d")).toBe("error");
    expect(says("python", /fixed number/, "(?<=\\.|a)\\d")).toBeUndefined();
    expect(says("php", /recent versions/, "(?<=\\$|EU)\\d")).toBeUndefined();
    expect(says("php", /recent versions/, "(?<=a{1,3})b")).toBe("warning");
    expect(says("php", /never unbounded/, "(?<=a+)b")).toBe("error");
    for (const language of ["java", "php"] as const) expect(says(language, /right to left/, "(?<=\\1(a))b")).toBe("warning");
    expect(says("java", /refuses a backreference/, "(a)(?<=\\1)")).toBe("error");
    expect(says("java", /refuses a backreference/, "(a)(?=\\1)")).toBeUndefined();
  });

  it("tells that groups keep their text in the next round of a loop", () => {
    expect("ab".replace(/(?:(a)|b)*/, "[$1]")).toBe("[]");
    for (const language of others) {
      expect(says(language, /forgets what the groups/, "(?:(a)|b)*"), language).toBe("warning");
      expect(says(language, /round of a repeat can match nothing/, "(a*)*"), language).toBe("warning");
      expect(says(language, /round/, "(a+)*"), language).toBeUndefined();
    }
  });

  it("knows which classes of the v flag another language has", () => {
    for (const language of ["rust", "java"] as const) for (const one of ["[a[bc]]", "[[a-z]&&[^aeiou]]"]) expect(gen(language, one, "gv").notes.filter((note) => note.level === "error"), language).toEqual([]);
    for (const language of others) expect(says(language, /v flag|v mode|different syntax/, "[\\w--\\d]", "gv"), language).toBe(language === "rust" ? undefined : "error");
    for (const language of others) expect(says(language, /v flag|v mode|different syntax/, "[a\\q{bc|d}]", "gv"), language).toBe("error");
    expect(gen("rust", "[\\w--\\d]", "gv").code).toContain('r"[A-Za-z0-9_--0-9]"');
  });

  it("names scripts in full, and says where a character may belong to several", () => {
    expect(["カード".match(/\p{Script=Katakana}+/u)?.[0], "カード".match(/\p{Script_Extensions=Katakana}+/u)?.[0]]).toEqual(["カ", "カード"]);
    expect(gen("go", "\\p{sc=Kana}", "u").code).toContain("`\\p{Katakana}`");
    expect(gen("java", "\\p{Script=Grek}", "u").code).toContain("\\\\p{IsGreek}");
    for (const language of ["go", "java"] as const) {
      expect(says(language, /belong to several scripts/, "\\p{Script=Greek}", "u")).toBeUndefined();
      expect(says(language, /belong to several scripts/, "\\p{scx=Greek}", "u")).toBe("info");
    }
    expect(says("php", /belong to several scripts/, "\\p{Script=Greek}", "u")).toBe("info");
  });

  it("does not let PHP break a letter where the pattern matches nothing", () => {
    for (const one of ["a*", "(\\w\\d{2,}){0,2}", "\\B", "(?!a)", "a|"]) expect(gen("php", one, "g").code, one).toMatch(/'\/.*\/u'/);
    for (const one of ["a+", "\\b", "^", "$", "(?=a)", "(?<=\\d)(?=\\d)", "\\ba*\\b"]) expect(gen("php", one, "g").code, one).toMatch(/'\/.*\/'/);
  });

  it("knows who takes a name twice", () => {
    for (const language of others) expect(says(language, /same name/, "(?<a>x)|(?<a>y)", "g"), language).toBe(language === "go" || language === "csharp" ? undefined : "error");
  });

  it("knows the partners of ß", () => {
    expect(["ẞ".match(/ß/i), "ẞ".match(/ß/iu)?.[0]]).toEqual([null, "ẞ"]);
    for (const language of ["csharp", "go", "rust", "python", "php"] as const) expect(says(language, /JavaScript does not: /, "ß", "gi"), language).toBe("info");
    expect(says("java", /takes these letters/, "ß", "gi")).toBeUndefined();
    expect(says("java", /JavaScript takes these letters/, "ß", "giu")).toBe("info");
    expect(says("java", /JavaScript takes these letters/, "\\w", "giu")).toBe("info");
  });

  it("tells who skips an empty place and who tries it twice", () => {
    expect(["a1b".match(/\d*/g)?.length, "aa".match(/a*?/g)?.length]).toEqual([4, 3]);
    for (const language of ["go", "rust"] as const) {
      expect(says(language, /Right after another match/, "\\d*", "g")).toBe("warning");
      expect(says(language, /Right after another match/, "\\d*")).toBeUndefined();
      expect(says(language, /Right after another match/, "\\b", "g")).toBeUndefined();
    }
    for (const language of ["python", "php"] as const) {
      expect(says(language, /once more for something longer/, "a*?", "g")).toBe("warning");
      expect(says(language, /once more for something longer/, "\\d*", "g")).toBeUndefined();
    }
    for (const language of ["java", "csharp"] as const) expect(says(language, /can match nothing/, "a*?", "g")).toBeUndefined();
  });

  it("tells where a line begins and ends", () => {
    expect("a\n".match(/^.*$/gm)).toEqual(["a", ""]);
    for (const language of ["php", "java"] as const) {
      expect(says(language, /matches once more with the m flag/, "^.*$", "gm")).toBe("warning");
      expect(says(language, /matches once more with the m flag/, "^\\d", "gm")).toBeUndefined();
    }
    expect(says("java", /as one line break/, "a$", "m")).toBe("info");
    expect(says("python", /matches once more/, "^.*$", "gm")).toBeUndefined();
  });

  it("keeps upper and lower case the way JavaScript has them, or says so", () => {
    expect(gen("python", "https?", "i").code).toContain("re.IGNORECASE | re.ASCII");
    // With the u flag JavaScript takes ſ as an s as well.
    expect(gen("python", "https?", "iu").code).not.toContain("re.ASCII");
    expect(gen("java", "https?", "iu").code).toContain("Pattern.UNICODE_CASE");
    expect(gen("csharp", "title", "i").code).toContain("RegexOptions.IgnoreCase | RegexOptions.CultureInvariant");
    expect(gen("csharp", "(?i:title)").code).toContain("RegexOptions.CultureInvariant");
    expect(gen("csharp", "title").code).not.toContain("CultureInvariant");
    const letters = (...input: Parameters<typeof gen>) => gen(...input).notes.flatMap((note) => (note.vars?.letters ? [`${/JavaScript does not/.test(note.text) ? "more" : "less"}: ${note.vars.letters}`] : []));
    expect(letters("go", "sick", "i")).toEqual(["more: s = ſ (U+017F), k = \u212a (U+212A)"]);
    expect(letters("go", "sick", "iu")).toEqual([]);
    expect(letters("python", "ik ", "iu")).toEqual(["more: i = İ (U+0130), i = ı (U+0131)"]);
    expect(letters("php", "sick", "i")).toEqual([]);
    expect(letters("php", "s.", "i")).toEqual(["more: s = ſ (U+017F)"]);
    expect(letters("java", "s", "i")).toEqual([]);
    expect(letters("go", "abc", "i")).toEqual([]);
  });

  it("lets \\s keep the spaces of Unicode", () => {
    expect(gen("php", "a\\s").code).toContain("'/a\\s/u'");
    // With the u modifier \b would count the letters of every script, which weighs more.
    expect(gen("php", "\\ba\\s").code).toContain("'/\\ba\\s/'");
    expect(says("php", /ASCII-only/, "\\ba\\s")).toBe("info");
    for (const language of ["python", "php", "csharp", "rust"] as const) expect(says(language, /U\+FEFF/, "\\s"), language).toBe("info");
  });

  it("knows how each engine counts an emoji", () => {
    expect(gen("csharp", "\\u{1F600}+", "u").code).toContain('@"(?:\\uD83D\\uDE00)+"');
    expect(gen("csharp", "😀+", "u").code).toContain('@"(?:😀)+"');
    expect(gen("csharp", "😀+").code).toContain('@"😀+"');
    expect(says("csharp", /two units/, "[😀]", "u")).toBe("warning");
    expect(says("csharp", /two units|two halves/, "[😀]")).toBeUndefined();
    expect(says("python", /two halves/, "[😀]")).toBe("warning");
    expect(says("python", /two halves/, "😀+")).toBe("warning");
    expect(says("python", /half of a character pair/, "[😀]")).toBeUndefined();
    expect(says("go", /counts an emoji as two/, "^.{3}$")).toBe("info");
    expect(says("go", /counts an emoji/, ".*")).toBeUndefined();
  });

  it("refuses what the others refuse", () => {
    expect(says("python", /Python refuses/, "\\1(a)")).toBe("error");
    expect(says("python", /Python refuses/, "(?<=(a)\\1)b")).toBe("error");
    expect(says("java", /does not know the property/, "\\p{ID_Start}", "u")).toBe("error");
    expect(gen("java", "\\p{Upper}\\p{Alphabetic}\\p{ASCII}", "u").code).toContain("\\\\p{IsUppercase}\\\\p{IsAlphabetic}\\\\p{ASCII}");
    expect(gen("csharp", "\\p{LC}[\\p{LC}1]\\P{LC}", "u").code).toContain('@"[\\p{Lu}\\p{Ll}\\p{Lt}][\\p{Lu}\\p{Ll}\\p{Lt}1][^\\p{Lu}\\p{Ll}\\p{Lt}]"');
    expect(gen("php", "\\p{LC}", "u").code).toContain("\\p{L&}");
    expect(says("go", /multiply to more than 1000/, "(?:a{101}){10}")).toBe("error");
    expect(says("go", /1000/, "(?:a{100}){10}")).toBeUndefined();
    expect(says("php", /at most 32/, `(?<${"n".repeat(33)}>a)`)).toBe("warning");
  });

  it("splits with a word about the pieces that come out differently", () => {
    expect(["axbc".split(/x*/), "1a2b3".split(/(a)|b/)]).toEqual([["a", "b", "c"], ["1", "a", "2", undefined, "3"]]);
    for (const language of others) expect(says(language, /adds empty pieces/, "x*", "g", "split"), language).toBe(language === "go" ? undefined : "warning");
    // Between two letters there is nothing to add: the pieces of camelCase are the same everywhere.
    for (const language of others) expect(says(language, /adds empty pieces/, "(?<=[a-z])(?=[A-Z])", "g", "split"), language).toBeUndefined();
    expect([says("python", /adds empty pieces/, "(?=[A-Z])", "g", "split"), says("java", /adds empty pieces/, "(?=[A-Z])", "g", "split")]).toEqual(["warning", undefined]);
    for (const language of others) expect(says(language, /missing or empty/, "(a)|b", "g", "split"), language).toBe(language === "php" || language === "csharp" ? "warning" : undefined);
  });

  it("drops a name in the replacement that no group has", () => {
    expect("a".replace(/(?<n>a)/, "$<nope>-$<n>")).toBe("-a");
    expect(gen("python", "(?<n>a)", "g", "replace", "$<nope>-$<n>").code).toContain('pattern.sub("-\\\\g<n>", text)');
    expect(gen("java", "(?<n>a)", "g", "replace", "$<nope>-$<n>").code).toContain('replaceAll("-${n}")');
    expect(gen("csharp", "(?<n>a)", "g", "replace", "$<nope>-$<n>").code).toContain('"-${n}"');
    // Java would read $1 and a digit as the number of another group.
    expect(gen("java", "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)", "g", "replace", "$010").code).toContain('replaceAll("$1\\\\0")');
  });
});

describe("generateCode: replacement strings", () => {
  const replacement = "<$<body>> $1 $& $$5\\n";
  const pattern = "(?<q>['\"])(?<body>.*?)\\k<q>";
  it("translates group references into each engine's syntax", () => {
    expect(gen("python", pattern, "g", "replace", replacement).code).toContain('pattern.sub("<\\\\g<body>> \\\\g<1> \\\\g<0> $5\\n", text)');
    expect(gen("php", pattern, "g", "replace", replacement).code).toContain('"<\\${2}> \\${1} \\${0} \\\\\\$5\\n"');
    expect(gen("java", pattern, "g", "replace", replacement).code).toContain('replaceAll("<${body}> $1 $0 \\\\$5\\n")');
    expect(gen("csharp", pattern, "g", "replace", replacement).code).toContain('regex.Replace(text, "<${body}> ${1} $& $$5\\n")');
    expect(gen("go", pattern, "g", "replace", replacement).code).toContain('"<${body}> ${1} ${0} $$5\\n"');
    expect(gen("rust", pattern, "g", "replace", replacement).code).toContain('"<${body}> ${1} ${0} $$5\\n"');
  });

  it("replaces only the first match when g is off", () => {
    expect(gen("python", "a", "", "replace", "b").code).toContain("count=1");
    expect(gen("php", "a", "", "replace", "b").code).toContain(", 1);");
    expect(gen("java", "a", "", "replace", "b").code).toContain("replaceFirst");
    expect(gen("csharp", "a", "", "replace", "b").code).toContain(', "b", 1)');
    expect(gen("rust", "a", "", "replace", "b").code).toContain("re.replace(text");
  });

  it("warns about tokens that do not exist elsewhere", () => {
    expect(levels(gen("python", "a", "g", "replace", "$`x$'"), "warning").join(" ")).toMatch(/no equivalent/);
    expect(levels(gen("csharp", "a", "g", "replace", "$`x$'"), "warning")).toEqual([]);
  });
});

describe("generateCode: every language, every mode", () => {
  const modes: Mode[] = ["match", "replace", "split", "list"];
  it("always returns code, for every library pattern", () => {
    for (const entry of LIBRARY) {
      for (const lang of LANGUAGES) {
        for (const mode of modes) {
          for (const flags of [entry.flags, entry.flags.replace("g", "")]) {
            const s = gen(lang.id, entry.pattern, flags, mode, entry.replacement ?? "$1");
            expect(s.code.length, `${entry.id} ${lang.id} ${mode}`).toBeGreaterThan(40);
            expect(s.code.replace("(string | undefined)[]", "")).not.toMatch(/undefined|NaN|\[object/);
          }
        }
      }
    }
  });

  it("still returns a snippet when the pattern could not be parsed", () => {
    const s = generateCode("python", { pattern: "a(", flags: "", ast: null, mode: "match", replacement: "" });
    expect(s.code).toContain('r"a("');
    expect(s.notes[0].level).toBe("warning");
  });
});
