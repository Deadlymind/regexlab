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

describe("generateCode: pattern translation", () => {
  it("rewrites named groups and named backreferences for Python", () => {
    const s = gen("python", "(?<q>a)\\k<q>");
    expect(s.code).toContain('r"(?P<q>a)(?P=q)"');
  });

  it("uses Python flags and adds re.ASCII when it keeps JavaScript's meaning", () => {
    expect(gen("python", "\\d+", "gims").code).toContain("re.IGNORECASE | re.MULTILINE | re.DOTALL | re.ASCII");
    expect(gen("python", "\\d+\\s", "").code).not.toContain("re.ASCII");
    expect(levels(gen("python", "\\d+\\s", ""), "warning").join(" ")).toMatch(/non-ASCII digits/);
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
    expect(levels(gen("java", "(?<=a+)b"), "warning").join(" ")).toMatch(/known maximum length/);
    expect(levels(gen("csharp", "(?<=a+)b"), "error")).toEqual([]);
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

  it("notes Unicode-aware shorthands", () => {
    expect(levels(gen("csharp", "\\d"), "warning").join(" ")).toMatch(/every Unicode script/);
    expect(levels(gen("rust", "\\w"), "warning").join(" ")).toMatch(/Unicode-aware/);
    expect(levels(gen("go", "\\s"), "info").join(" ")).toMatch(/ASCII-only/);
  });

  it("sorts notes with errors first", () => {
    const rank = ["error", "warning", "info"];
    const order = gen("go", "(?<n>a)\\k<n>(?=b)\\s", "d").notes.map((n) => n.level);
    expect(order).toEqual([...order].sort((a, b) => rank.indexOf(a) - rank.indexOf(b)));
    expect(order[0]).toBe("error");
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
