import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateCode, LANGUAGES, type LanguageId, type Snippet } from "../codegen";
import { LIBRARY } from "../library";
import { tryParse } from "../parser";
import { unescapeTemplate } from "../template";

/**
 * The code for the other languages, run for real: the machine that checks the pushes has Python, PHP, Java, .NET, Go and
 * Rust. Whatever comes out differently from JavaScript has to be announced by a note, and a snippet that is said not to
 * run must not run. Elsewhere these tests are skipped, since they need the languages and a minute or two.
 */

type Other = Exclude<LanguageId, "javascript" | "typescript">;
interface Case {
  pattern: string;
  flags: string;
  text: string;
  /** What replaces a match. */
  replacement?: string;
  /** Without it a replacement is made, or the text is split when there is none. */
  mode?: "match" | "list";
}
const modeOf = (one: Case) => one.mode ?? (one.replacement === undefined ? "split" : "replace");
const replace = (pattern: string, flags: string, text: string, replacement = "<$&>"): Case => ({ pattern, flags, text, replacement });
const split = (pattern: string, text: string): Case => ({ pattern, flags: "g", text });

const cases: Case[] = [
  // Classes
  replace(String.raw`[\w-\.]+@([\w-]+\.)+[\w-]{2,4}`, "g", "first.last@my-mail.example.org, x_y@z.io"),
  replace(String.raw`[\w-z]+`, "g", "a-b|c_d^e~f"),
  replace(String.raw`[a-\d]+`, "g", "a-5-b 3a"),
  replace(String.raw`[\d-a-z]+`, "g", "5-a m z q"),
  replace(String.raw`[a-z-9]+`, "g", "x-9 8"),
  replace(String.raw`[+--]+`, "g", "+,-./"),
  replace(String.raw`[a~~b]+`, "g", "a~b ~"),
  replace(String.raw`[a&&b]+`, "g", "a&b &"),
  replace(String.raw`[a||b]+`, "g", "a|b |"),
  replace(String.raw`[[:alpha:]]`, "g", "a:]:] a"),
  replace(String.raw`[^]`, "g", "a\nb"),
  replace(String.raw`[]|b`, "g", "ab"),
  replace(String.raw`[\b\cJ\0\v]`, "g", "a\bb\nc\0d\ve"),
  replace(String.raw`[\W_]+`, "g", "a_b-c"),
  replace(String.raw`[^\W_]+`, "g", "a_b-c1"),
  // Signs and escapes
  replace(String.raw`\<b\>`, "g", "<b>b</b>"),
  replace(String.raw`\-\/\@\#\%\"\'\ \!\,\:\;\=\~\&\_`, "g", `-/@#%"' !,:;=~&_`),
  replace(String.raw`\q\x41\u0042\103\cJ`, "g", "qABC\n."),
  replace(String.raw`(a)\1\8`, "g", "aa8 aa"),
  replace(String.raw`a{,3}`, "g", "a{,3} aaa"),
  replace(String.raw`a{b}`, "g", "a{b}"),
  replace(String.raw`]}`, "g", "]}"),
  replace("[`'\"]+", "g", "a`b'c\"d"),
  replace("[/~#%@!]+", "g", "a/b~c#d%e@f!"),
  replace("a\nb\tc", "g", "a\nb\tc"),
  replace(String.raw`"[^"\\]*(?:\\.[^"\\]*)*"`, "g", String.raw`say "a\"b" and "c"`),
  replace(String.raw`\/\*[\s\S]*?\*\/`, "g", "a /* b\nc */ d /**/"),
  // Lookaround
  replace(String.raw`(?<=\$|EU)\d+`, "g", "$5 EU7 8"),
  replace(String.raw`(?<=\.|a)\d`, "g", ".5 a6 7"),
  replace(String.raw`(?<=a+)b`, "g", "ab aab b"),
  replace(String.raw`(?<=x{1,3})b`, "g", "xb xxxb b"),
  replace(String.raw`(?<=(\d{1,3})(\d{1,3}))$`, "", "1053", "[$1][$2]"),
  replace(String.raw`(?<=(a)\1)b`, "g", "ab aab"),
  replace(String.raw`(?<=\1(a))b`, "g", "ab aab"),
  replace(String.raw`(?<![\w-])\d+(?=\()`, "g", "a1( 23( -4( 5"),
  replace(String.raw`(?<=a+b+)c`, "g", "aabbc abc bc c"),
  replace(String.raw`(?<=(?:ab)+)c`, "g", "ababc abc bc c"),
  replace(String.raw`(?<=(?:a|b){1,2})c`, "g", "abc bc cc"),
  replace(String.raw`(?<=(?:a|b)(?:a|b)?)c`, "g", "abc bc cc"),
  replace(String.raw`(?<=(?:ab?){2})c`, "g", "aabc abc aac"),
  replace(String.raw`(?<=x(?:a{2}b){1,2}(?:c|d)?)-`, "g", "xaab- xaabaabd- xab-"),
  replace(String.raw`(?<=(?:a+|b)*x)-`, "g", "abx- x- -"),
  replace(String.raw`(?<=(?:(?=a|b)[ab]){2})c`, "g", "abc bc"),
  replace(String.raw`(?<=(a)b(?=(c)\2?))c`, "g", "abc abcc"),
  replace(String.raw`(a(?<=\1a))b`, "g", "aab ab"),
  replace(String.raw`(ab?)(?<=\1)c`, "g", "abc ac"),
  replace(String.raw`(a+)(?<=\1)c`, "g", "aac c"),
  replace(String.raw`(?<=x\w*)-`, "g", "xab-c-d a-b"),
  replace(String.raw`(?<!a\d*)b`, "g", "a12b 12b ab b"),
  replace(String.raw`(?=(a))*b`, "g", "ab", "[$1]"),
  // Groups in loops, back-references
  replace(String.raw`(?:(a)|b)*`, "g", "ab ba", "[$1]"),
  replace(String.raw`(?:a(b)?)+`, "g", "aba", "[$1]"),
  replace(String.raw`(a*)*`, "g", "aab", "[$1]"),
  replace(String.raw`(a*)+`, "g", "aab", "[$1]"),
  replace(String.raw`(\w*)?-`, "g", "a-b--c", "[$1]"),
  replace(String.raw`(?:|a)+`, "g", "aa"),
  replace(String.raw`\1(a)`, "g", "aab"),
  replace(String.raw`(a\1)`, "g", "aab"),
  replace(String.raw`(?:(a)|b)\1`, "g", "ab aab b"),
  replace(String.raw`(?<q>['"])(.*?)\k<q>`, "g", `"a" 'b"'`, "[$2]"),
  replace(String.raw`(a)|(b)|(c)`, "g", "abc", "[$1$2$3]"),
  // Matches of nothing
  replace(String.raw`\d*`, "g", "a1b22"),
  replace(String.raw`a*?`, "g", "aa"),
  replace(String.raw`^|,`, "g", ",a,b"),
  replace(String.raw`x*`, "g", "axxb"),
  replace(String.raw`\b`, "g", "ab cd"),
  replace(String.raw`(?=b)`, "g", "abab"),
  replace("a*", "g", "aéa"),
  replace(String.raw`\B`, "g", "é ab"),
  // Ends of lines
  replace(String.raw`^.*$`, "gm", "a\nb\n"),
  replace(String.raw`^\s*$`, "gm", "a\n\n\nb\n"),
  replace(String.raw`^\d`, "gm", "1\n2\n"),
  replace(String.raw`a$`, "g", "a\n"),
  replace(String.raw`a$`, "g", "a\na"),
  replace(String.raw`a$`, "gm", "a\r\na"),
  replace(String.raw`(?m:^a$)|b$`, "g", "a\nb\n"),
  replace(String.raw`.+`, "g", "a\r\nb"),
  // Upper and lower case
  replace("k", "gi", "kK\u212a"),
  replace("s", "gi", "sS\u017f"),
  replace("i", "gi", "iI\u0130\u0131"),
  replace("ß", "gi", "ßẞ ss"),
  replace("k", "giu", "kK\u212a"),
  replace("s", "giu", "sS\u017f"),
  replace("i", "giu", "iI\u0130\u0131"),
  replace("ß", "giu", "ßẞ ss"),
  replace("ẞ", "gi", "ßẞ ss"),
  replace("ẞ", "giu", "ßẞ ss"),
  replace("title", "gi", "TITLE Title"),
  replace("é", "gi", "éÉe"),
  replace("[a-z]+", "gi", "aZ\u017f\u212a\u0130\u0131"),
  replace(String.raw`(?i:a)b`, "g", "Ab aB ab"),
  replace(String.raw`(?-i:a)b`, "gi", "Ab aB ab"),
  // Shorthands
  replace(String.raw`\d+`, "g", "12 \u0663\u0664"),
  replace(String.raw`\w+`, "g", "caf\u00e9 x"),
  replace(String.raw`\w+`, "gi", "a\u017fb\u212ac"),
  replace(String.raw`\w+`, "giu", "a\u017fb\u212ac"),
  replace(String.raw`\W+`, "g", "caf\u00e9 x"),
  replace(String.raw`\s`, "g", "a\u00a0b\ufeffc\u0085d\u2003e f"),
  replace(String.raw`\b\w+\s\w+\b`, "g", "one\u00a0two three four"),
  replace(String.raw`\bé`, "g", "é xé"),
  // Characters of two units
  replace("[^a]", "g", "a\u{1f600}b"),
  replace(".", "gu", "a\u{1f600}b"),
  replace("\u{1f600}+", "g", "\u{1f600}\u{1f600}"),
  replace("\u{1f600}+", "gu", "\u{1f600}\u{1f600}a\u{1f600}"),
  replace("\u{1f600}", "g", "a\u{1f600}"),
  replace("[\u{1f600}\u{1f601}]", "gu", "a\u{1f600}b\u{1f601}"),
  replace("[\u{1f600}]", "g", "a\u{1f600}"),
  replace(String.raw`\u{1F600}+`, "gu", "\u{1f600}\u{1f600}"),
  replace(String.raw`\uD83D`, "g", "\u{1f600}"),
  // Properties
  replace(String.raw`\p{L}+`, "gu", "aé1ß"),
  replace(String.raw`\p{Script=Greek}+`, "gu", "aαβγb"),
  replace(String.raw`\p{Script=Katakana}+`, "gu", "カード"),
  replace(String.raw`\p{Script_Extensions=Katakana}+`, "gu", "カード"),
  replace(String.raw`\p{sc=Kana}`, "gu", "aカ"),
  replace(String.raw`\p{LC}+`, "gu", "aB\u01c51"),
  replace(String.raw`\P{LC}+`, "gu", "aB\u01c51"),
  replace(String.raw`\p{Uppercase_Letter}`, "gu", "aBC"),
  replace(String.raw`\p{Alphabetic}+`, "gu", "ab1é"),
  replace(String.raw`\p{Upper}+`, "gu", "aBC"),
  replace(String.raw`\p{Emoji}`, "gu", "a\u{1f600}"),
  replace(String.raw`\p{ID_Start}+`, "gu", "a1b"),
  // Classes of the v flag
  replace(String.raw`[\p{L}--[a-c]]+`, "gv", "abc-def]"),
  replace(String.raw`[\w--\d]+`, "gv", "ab12-c]"),
  replace(String.raw`[[a-z]--[aeiou]]+`, "gv", "hello-[world]"),
  replace(String.raw`[[a-z]&&[^aeiou]]+`, "gv", "hello-[world]&&"),
  replace(String.raw`[\w&&\d]+`, "gv", "ab12-c]"),
  replace(String.raw`[a[bc]]+`, "gv", "xabc]"),
  replace(String.raw`[^a[bc]]+`, "gv", "xabc]"),
  replace(String.raw`[x\q{abc|de}]`, "gv", "abcxdeq"),
  // Names, numbers, repeats
  replace(String.raw`(?<year>\d{4})-(\d\d)`, "g", "2026-12", "$2/$<year>"),
  replace(String.raw`(?<n>a)`, "g", "a", "$<nope>-$<n>0"),
  replace(String.raw`(?<my_name>a)`, "g", "a"),
  replace(String.raw`(?<na$me>a)`, "g", "a"),
  replace(String.raw`(?<größe>a)`, "g", "a"),
  replace(String.raw`(?<a>x)|(?<a>y)`, "g", "xy"),
  replace(String.raw`(?<Bestellnummern_aus_dem_Warenlager>a)`, "g", "a"),
  replace(String.raw`(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)`, "g", "abcdefghij", "$10-$1-$010-$2"),
  replace("a", "g", "a", "$$1 $& \\\\ $$ {}"),
  replace(String.raw`\d`, "", "a1b2"),
  replace(String.raw`a{1001}`, "g", "a"),
  replace(String.raw`(?:a{101}){10}`, "g", "a"),
  // Split
  split(String.raw`\s*,\s*`, "a , b,c,"),
  split("x*", "axbc"),
  split("", "abc"),
  split("(a)|b", "1a2b3"),
  split("(a)|(b)", "1a2b3"),
  split("(,)", "1,2,"),
  split(String.raw`\b`, "ab cd"),
  split("(?=[A-Z])", "CamelCase"),
  split("(?<=x)", "axbx"),
  split("(?<=[a-z])(?=[A-Z])", "camelCaseText"),
  ...LIBRARY.map((one) => replace(one.pattern, one.flags, one.text, one.replacement)),
];

/** Patterns made by chance, the same ones in every run: they find what nobody thought of. */
function byChance(count: number): Case[] {
  let seed = 4711;
  const below = (most: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >> 8) % most;
  };
  const pick = <T>(list: readonly T[]) => list[below(list.length)];
  const list: Case[] = [];
  while (list.length < count) {
    let groups = 0;
    // Go and Rust refuse these, so most patterns do without.
    const looks = below(5) === 0;
    const atom = (depth: number): string => {
      const kind = below(depth > 0 ? 13 : 8);
      if (kind < 4) return pick(["a", "a", "b", "b", "c", "ab", "1", "A", "é", "\\n"]);
      if (kind < 6) return pick(["[\\s\\S]", "[à-ü]", ".", "\\w", "\\d", "\\s", "\\W", "\\D", "\\S", "[ab]", "[^a]", "[b-d]", "[a\\d]", "[^\\s1]", "[\\w-]"]);
      if (kind === 6) return pick(["^", "$", "\\b", "\\B"]);
      if (kind === 7) return looks && groups ? `\\${1 + below(groups)}` : pick(["a", "", "-"]);
      if (kind < 10) return `(${(groups += 1) % 3 === 2 ? `?<n${groups}>` : ""}${body(depth - 1)})`;
      if (kind === 10 && looks) return `(${pick(["?=", "?!", "?<=", "?<!"])}${body(depth - 1)})`;
      return `(${pick(["?:", "?:", "?:", "?i:", "?-i:"])}${body(depth - 1)})`;
    };
    const term = (depth: number): string => {
      const one = atom(depth);
      return !one || /^(?:\^|\$|\\b|\\B|\(\?<?[=!])/.test(one) || below(5) > 1 ? one : one + pick(["*", "+", "?", "{2}", "{1,2}", "{0,2}", "{2,}", "*?", "+?", "??", "{1,3}?"]);
    };
    const row = (depth: number): string => Array.from({ length: 1 + below(3) }, () => term(depth)).join("");
    const body = (depth: number): string => Array.from({ length: below(4) === 0 ? 2 : 1 }, () => row(depth)).join("|");
    const pattern = body(1 + below(2));
    const flags = `${below(6) ? "g" : ""}${["i", "m", "s", "u"].filter(() => below(5) === 0).join("")}`;
    const text = Array.from({ length: 6 + below(12) }, () => pick(["a", "a", "a", "a", "b", "b", "b", "c", "c", "A", "1", "1", "-", " ", "\n", "é"])).join("");
    const parsed = tryParse(pattern, flags);
    if (!pattern || !parsed.ok) continue;
    const way = below(6);
    const template = () => Array.from({ length: 1 + below(5) }, () => pick(["$&", "$1", "$1", "$2", "$3", "$01", "$12", "$0", "$$", "$", "$<n2>", "$<n>", "$'", "\\", "\\n", "\\t", "\\1", "\\g<1>", "{1}", "{", "}", "a", "1", "_", "'", '"', "%s", "%", "#{a}", "<", ">", "é", "😀", " "])).join("");
    list.push(way === 0 ? { pattern, flags, text } : way === 1 ? replace(pattern, flags, text, template()) : way < 4 ? replace(pattern, flags, text) : { pattern, flags, text, mode: way === 4 ? "match" : "list" });
  }
  return list;
}
const all: Case[] = [...cases, ...cases.map(({ pattern, flags, text }) => ({ pattern, flags, text, mode: "match" as const })), ...byChance(1200)];

const snippetOf = (language: LanguageId, one: Case): Snippet => {
  const parsed = tryParse(one.pattern, one.flags);
  if (!parsed.ok) throw new Error(`${one.pattern}: ${parsed.message}`);
  return generateCode(language, { pattern: one.pattern, flags: one.flags, ast: parsed.ast, mode: modeOf(one), replacement: one.replacement ?? "" });
};
/** What a language counts when it says where a match begins. */
const placeIn = (language: Other, before: string): number => (language === "java" || language === "csharp" ? before.length : language === "python" ? [...before].length : Buffer.byteLength(before));
const matchesOf = (one: Case): RegExpExecArray[] => {
  const regex = new RegExp(one.pattern, one.flags);
  const first = one.flags.includes("g") ? null : regex.exec(one.text);
  return one.flags.includes("g") ? [...one.text.matchAll(regex)] : first ? [first] : [];
};
/** The same result, worked out by this machine's own engine and written the way the programs below write it. */
const inJavaScript = (language: Other, one: Case): string => {
  const regex = new RegExp(one.pattern, one.flags);
  switch (modeOf(one)) {
    case "match":
      return matchesOf(one).map((match) => `${placeIn(language, one.text.slice(0, match.index))}:${match[0]}\x04`).join("");
    case "list":
      return matchesOf(one).map((match) => match[0]).join("\x04");
    case "split":
      return one.text.split(regex).map((piece) => piece ?? "~").join("|");
    default:
      return one.text.replace(regex, unescapeTemplate(one.replacement ?? ""));
  }
};

// --- One program for all the snippets of a language ------------------------------------------------

/** The text as a string in the source of another language, in plain ASCII. */
function quoted(language: Other, text: string): string {
  const signs: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t", '"': '\\"', "\\": "\\\\", ...(language === "php" ? { $: "\\$" } : {}) };
  const other = (char: string): string => {
    const code = char.codePointAt(0)!;
    if (code >= 32 && code < 127) return char;
    const hex = code.toString(16);
    if (language === "php" || language === "rust") return `\\u{${hex}}`;
    if (code <= 0xffff) return `\\u${hex.padStart(4, "0")}`;
    return language === "python" || language === "go" ? `\\U${hex.padStart(8, "0")}` : [0, 1].map((nth) => `\\u${char.charCodeAt(nth).toString(16)}`).join("");
  };
  return `"${[...text].map((char) => signs[char] ?? other(char)).join("")}"`;
}

/** Each language prints matches and lists in a way of its own. Here all of them do it alike. */
const alike: Record<Other, Partial<Record<ReturnType<typeof modeOf>, [from: string | RegExp, to: string]>>> = {
  python: {
    match: [/print\(match\.start\(\), match\.group\(0\)(?:, match\.groups\(\))?\)/, 'print(match.start(), match.group(0), sep=":", end="\\x04")'],
    list: ["print(items)", 'print("\\x04".join(items))'],
    split: ["print(parts)", 'print("|".join("~" if part is None else part for part in parts))'],
  },
  php: {
    match: ["echo $match[0][1], ': ', $match[0][0], PHP_EOL;", 'echo $match[0][1], ":", $match[0][0], "\\x04";'],
    list: ["print_r($items);", 'echo implode("\\x04", $items), PHP_EOL;'],
    split: ["print_r($parts);", "echo implode('|', $parts), PHP_EOL;"],
  },
  java: {
    match: ['System.out.println(matcher.start() + ": " + matcher.group());', 'System.out.print(matcher.start() + ":" + matcher.group() + "\\4");'],
    list: ["System.out.println(items);", 'System.out.println(String.join("\\4", items));'],
    split: ['String.join(" | ", parts)', 'String.join("|", parts)'],
  },
  csharp: {
    match: ['Console.WriteLine($"{match.Index}: {match.Value}");', 'Console.Write($"{match.Index}:{match.Value}\\u0004");'],
    list: ['string.Join(", ", items)', 'string.Join("\\u0004", items)'],
    split: ['string.Join(" | ", parts)', 'string.Join("|", parts)'],
  },
  go: {
    match: ["fmt.Println(loc[0], text[loc[0]:loc[1]])", 'fmt.Printf("%d:%s\\x04", loc[0], text[loc[0]:loc[1]])'],
    list: ["fmt.Println(items)", 'fmt.Println(strings.Join(items, "\\x04"))'],
    split: ["fmt.Println(parts)", 'fmt.Println(strings.Join(parts, "|"))'],
  },
  rust: {
    match: ['println!("{}: {}", m.start(), m.as_str());', 'print!("{}:{}\\u{4}", m.start(), m.as_str());'],
    list: ['println!("{items:?}");', 'println!("{}", items.join("\\u{4}"));'],
    split: ['println!("{parts:?}");', 'println!("{}", parts.join("|"));'],
  },
};

const between = (source: string, from: string, to: string) => source.slice(source.indexOf(from) + from.length, source.lastIndexOf(to));
const run = (command: string, args: string[], cwd: string) =>
  execFileSync(command, args, { cwd, encoding: "utf8", timeout: 200_000, maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, LC_ALL: "C.UTF-8", DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_NOLOGO: "1" } });

/** Each snippet prints between two marks of its own: \x01 its number \x02 what it prints, or \x03 and the complaint. */
const programs: Record<Other, (snippets: string[], home: string) => string | null> = {
  python(snippets, home) {
    writeFileSync(path.join(home, "all.json"), JSON.stringify(snippets));
    writeFileSync(
      path.join(home, "all.py"),
      `import json, sys, warnings
warnings.simplefilter("error")
sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace", newline="")
for index, code in enumerate(json.load(open("all.json", encoding="utf-8"))):
    print("\\x01%d\\x02" % index, end="")
    try:
        exec(code, {})
    except Exception as problem:
        print("\\x03%s" % problem, end="")
`,
    );
    return run("python3", ["all.py"], home);
  },
  php(snippets, home) {
    writeFileSync(path.join(home, "all.json"), JSON.stringify(snippets));
    writeFileSync(
      path.join(home, "all.php"),
      `<?php
set_error_handler(function ($number, $text) { throw new ErrorException($text); });
foreach (json_decode(file_get_contents("all.json")) as $index => $code) {
    echo "\\x01$index\\x02";
    try { (function () use ($code) { eval(substr($code, 5)); })(); } catch (Throwable $problem) { echo "\\x03", $problem->getMessage(); }
}
`,
    );
    return run("php", ["all.php"], home);
  },
  java(snippets, home) {
    const imports = new Set(snippets.flatMap((one) => one.split("\n").filter((line) => line.startsWith("import "))));
    const classes = snippets.map((one, index) => one.slice(one.indexOf("public class Example")).replace("public class Example", `class C${index}`));
    writeFileSync(
      path.join(home, "Main.java"),
      `${[...imports].join("\n")}
public class Main {
    interface Job { void go() throws Exception; }
    static void run(int index, Job job) {
        System.out.print("\\1" + index + "\\2");
        try { job.go(); } catch (Throwable problem) { System.out.print("\\3" + problem.getMessage()); }
    }
    public static void main(String[] args) {
${snippets.map((_, index) => `        run(${index}, () -> C${index}.main(args));`).join("\n")}
    }
}
${classes.join("\n")}
`,
    );
    run("javac", ["-encoding", "UTF-8", "Main.java"], home);
    return run("java", ["-Dstdout.encoding=UTF-8", "-Dfile.encoding=UTF-8", "Main"], home);
  },
  csharp(snippets, home) {
    const version = run("dotnet", ["--version"], home).split(".").slice(0, 2).join(".");
    const bodies = snippets.map((one, index) => `static class C${index} { public static void Go() {\n${one.split("\n").filter((line) => !line.startsWith("using ")).join("\n")}\n} }`);
    writeFileSync(path.join(home, "all.csproj"), `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net${version}</TargetFramework><UseAppHost>false</UseAppHost></PropertyGroup></Project>`);
    writeFileSync(
      path.join(home, "Program.cs"),
      `using System;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
static class Program {
    static void Run(int index, Action job) {
        Console.Write("\\u0001" + index + "\\u0002");
        try { job(); } catch (Exception problem) { Console.Write("\\u0003" + problem.Message); }
    }
    static void Main() {
        Console.OutputEncoding = new UTF8Encoding(false);
${snippets.map((_, index) => `        Run(${index}, C${index}.Go);`).join("\n")}
    }
}
${bodies.join("\n")}
`,
    );
    return run("dotnet", ["run"], home);
  },
  go(snippets, home) {
    const bodies = snippets.map((one, index) => `func c${index}() {${between(one, "func main() {", "}")}}`);
    writeFileSync(
      path.join(home, "main.go"),
      `package main
import (
	"fmt"
	"regexp"
	"strings"
)
func run(index int, job func()) {
	fmt.Printf("\\x01%d\\x02", index)
	defer func() { if problem := recover(); problem != nil { fmt.Printf("\\x03%v", problem) } }()
	job()
}
func main() {
	_ = strings.Join
	_ = regexp.MustCompile
${snippets.map((_, index) => `	run(${index}, c${index})`).join("\n")}
}
${bodies.join("\n")}
`,
    );
    return run("go", ["run", "main.go"], home);
  },
  rust(snippets, home) {
    const bodies = snippets.map((one, index) => `fn c${index}() {${between(one, "fn main() {", "}")}}`);
    mkdirSync(path.join(home, "src"));
    writeFileSync(path.join(home, "Cargo.toml"), '[package]\nname = "all"\nversion = "0.1.0"\nedition = "2021"\n[dependencies]\nregex = "1"\n');
    writeFileSync(
      path.join(home, "src", "main.rs"),
      `use regex::Regex;
fn run(index: usize, job: fn()) {
    print!("\\x01{index}\\x02");
    if let Err(problem) = std::panic::catch_unwind(job) {
        print!("\\x03{}", problem.downcast_ref::<String>().cloned().unwrap_or_default());
    }
}
fn main() {
    std::panic::set_hook(Box::new(|_| {}));
${snippets.map((_, index) => `    run(${index}, c${index});`).join("\n")}
}
${bodies.join("\n")}
`,
    );
    // The crate is not a part of the language. Without it there is nothing to compare.
    try {
      run("cargo", ["fetch", "--quiet"], home);
    } catch {
      return null;
    }
    return run("cargo", ["run", "--quiet"], home);
  },
};

const asked: Record<Other, [command: string, argument: string]> = { python: ["python3", "--version"], php: ["php", "--version"], java: ["javac", "-version"], csharp: ["dotnet", "--version"], go: ["go", "version"], rust: ["cargo", "--version"] };
const versionOf = (language: Other): string | null => {
  try {
    return execFileSync(asked[language][0], [asked[language][1]], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n")[0];
  } catch {
    return null;
  }
};

/** Halves of character pairs cannot be written to a program's output. */
const printable = (text: string) => Buffer.from(text, "utf8").toString("utf8");
/** Remarks that say what was done, not what may come out differently. */
const plainRemark = /^(?:Positions are|PCRE reports|Python reports|Named groups were|Script properties|The u modifier|PHP replacement|\$ was written|\.NET numbers)|were written out so that|was added/;

describe("generated code for JavaScript and TypeScript, run here", () => {
  for (const id of ["javascript", "typescript"] as const)
    it(id, () => {
      for (const one of all) {
        const { code } = snippetOf(id, one);
        const plain = (id === "typescript" ? stripTypeScriptTypes(code) : code).replace('"your text here"', () => JSON.stringify(one.text));
        const printed: unknown[][] = [];
        new Function("console", plain)({ log: (...values: unknown[]) => printed.push(values) });
        const regex = new RegExp(one.pattern, one.flags);
        const mode = modeOf(one);
        const wanted =
          mode === "match"
            ? matchesOf(one).map((match) => [match.index, match[0], ...(match.length > 1 ? [match.slice(1)] : [])])
            : [[mode === "list" ? matchesOf(one).map((match) => match[0]) : mode === "split" ? one.text.split(regex) : one.text.replace(regex, unescapeTemplate(one.replacement ?? ""))]];
        expect(printed, `/${one.pattern}/${one.flags} (${mode})`).toEqual(wanted);
      }
    });
});

describe.skipIf(!process.env.CI)("generated code, run in its own language", () => {
  for (const { id, label } of LANGUAGES) {
    if (id === "javascript" || id === "typescript") continue;
    it(label, { timeout: 240_000 }, ({ skip }) => {
      const version = versionOf(id);
      if (!version) return skip(`${label} is not on this machine.`);
      const snippets = all.map((one) => snippetOf(id, one));
      const sources = snippets.map(({ code }, index) => {
        const text = code.includes("'your text here'") ? "'your text here'" : '"your text here"';
        const [from, to] = alike[id][modeOf(all[index])] ?? [text, text];
        if (!(typeof from === "string" ? code.includes(from) : from.test(code))) throw new Error(`The ${modeOf(all[index])} snippet prints in another way now:\n${code}`);
        return code.replace(from, () => to).replace(text, () => quoted(id, all[index].text));
      });
      const home = mkdtempSync(path.join(tmpdir(), `regexlab-${id}-`));
      let printed: string | null;
      try {
        printed = programs[id](sources, home);
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
      if (printed === null) return skip(`What ${label} needs could not be loaded.`);
      const found = new Map(
        printed
          .split("\x01")
          .slice(1)
          .map((part) => {
            const at = part.indexOf("\x02");
            return [Number(part.slice(0, at)), part.slice(at + 1)] as const;
          }),
      );
      const faults: string[] = [];
      const table: string[] = [];
      all.forEach((one, index) => {
        const { notes } = snippets[index];
        const out = found.get(index) ?? "\x03nothing was printed";
        const wanted = printable(inJavaScript(id, one));
        const failed = out.includes("\x03");
        const same = !failed && out.replace(/\n$/, "") === wanted;
        const has = (level: string) => notes.some((note) => note.level === level);
        const name = `/${one.pattern}/${one.flags}${one.mode ? ` (${one.mode})` : ""} on ${JSON.stringify(one.text.slice(0, 60))}`;
        const got = `${JSON.stringify(out.slice(0, 160))}, JavaScript ${JSON.stringify(wanted.slice(0, 160))}`;
        // An older version of a language may refuse what a newer one takes: a warning names it then.
        const refused = has("error") || notes.some((note) => note.level === "warning" && /version|newer|before|refuses some/i.test(note.text));
        if (one.mode === "match" && !notes.some((note) => /positions/i.test(note.text)) && matchesOf(one).some(({ index }) => placeIn(id, one.text.slice(0, index)) !== index)) faults.push(`${name} counts places in another way, and no note says so`);
        if (failed && !refused) faults.push(`${name} does not run, and no note says so: ${got}`);
        else if (same && has("error")) faults.push(`${name} is said not to work, but it does: ${got}`);
        else if (!same && notes.every((note) => note.level === "info" && plainRemark.test(note.text))) faults.push(`${name} finds something else, and no note says so: ${got}`);
        if (index < cases.length && (!same || has("warning")))
          table.push([`${failed ? "refused" : same ? "same   " : "differs"} ${name}${same ? "" : `: ${got}`}`, ...notes.filter((note) => note.level !== "info" || (!same && !plainRemark.test(note.text))).map((note) => `          ${note.level}: ${note.text.replace(/\{(\w+)\}/g, (whole, key) => String(note.vars?.[key] ?? whole))}`)].join("\n"));
      });
      console.log(`${label}, ${version}, ${all.length} snippets\n${table.join("\n")}`);
      expect(faults).toEqual([]);
    });
  }
});
