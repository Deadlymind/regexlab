import { locale, t } from "../../i18n";
import type { LabState, Mode } from "./state";
import { EMPTY_STATE, makeTests } from "./state";

export interface LibraryEntry {
  id: string;
  title: string;
  category: "Validation" | "Web" | "Numbers and dates" | "Text clean-up" | "Extraction" | "Code";
  /** One sentence on what the pattern is for. */
  summary: string;
  /** How it works and what it deliberately leaves out. */
  explanation: string;
  pattern: string;
  flags: string;
  /** Sample text loaded into the tester. */
  text: string;
  /** Lines the pattern must match and lines it must not. */
  tests: { match: string[]; none: string[] };
  mode?: Mode;
  replacement?: string;
  template?: string;
}

export const LIBRARY: LibraryEntry[] = [
  {
    id: "email",
    title: "Email address (practical)",
    category: "Validation",
    summary: "Checks that a value has the shape of an email address: name, @, domain and a top-level domain.",
    explanation:
      "The part before @ allows letters, digits and the common punctuation . _ % + -. The domain is one or more labels separated by dots, and the last label must be at least two letters. No regular expression can prove an address exists, and the full standard allows far stranger addresses than anyone uses, so this is deliberately a sanity check. Send a confirmation message to be sure.",
    pattern: "^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}$",
    flags: "gm",
    text: "ada@example.com\nfirst.last+tag@mail.example.org\nno-at-sign.example.com\nspaces in@example.com\nuser@localhost\nUPPER@EXAMPLE.IO",
    tests: {
      match: ["ada@example.com", "first.last+tag@mail.example.org", "x_1@sub.domain.co"],
      none: ["no-at-sign.example.com", "user@localhost", "spaces in@example.com", "user@example.c"],
    },
  },
  {
    id: "url",
    title: "URL (http and https)",
    category: "Web",
    summary: "Finds web addresses in running text and captures the host and the path.",
    explanation:
      "Starts at http:// or https://, then takes a host made of letters, digits, dots and hyphens, an optional port, and an optional path, query and fragment made of anything but whitespace, quotes and angle brackets. The final lookbehind stops the match before trailing punctuation, so a full stop at the end of a sentence is not swallowed.",
    pattern: "https?:\\/\\/(?<host>[A-Za-z0-9.-]+)(?::\\d+)?(?<path>[\\/?#][^\\s\"'<>]*)?(?<![.,;:!?)])",
    flags: "g",
    text: "Docs live at https://example.com/docs/start?lang=en#intro.\nThe API is on http://localhost:8080/v1/users, and the site is https://www.example.org.\nNot a URL: ftp://files.example.com or example.com",
    tests: {
      match: ["https://example.com", "http://localhost:8080/v1/users", "see https://a.io/x?y=1#z now"],
      none: ["example.com", "ftp://files.example.com", "https//missing-colon.com"],
    },
  },
  {
    id: "domain",
    title: "Domain name",
    category: "Web",
    summary: "Validates a host name such as example.com or sub.example.co.uk.",
    explanation:
      "Each label starts and ends with a letter or digit, may have hyphens in the middle, and is at most 63 characters long. Labels are joined with escaped dots, and the last one must be letters only, at least two of them.",
    pattern: "^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,}$",
    flags: "",
    text: "sub.example.co.uk",
    tests: {
      match: ["example.com", "sub.example.co.uk", "xn--bcher-kva.example", "a-b.io"],
      none: ["-start.com", "end-.com", "no_underscore.com", "example", "double..dot.com"],
    },
  },
  {
    id: "ipv4",
    title: "IPv4 address",
    category: "Validation",
    summary: "Matches four numbers from 0 to 255 separated by dots.",
    explanation:
      "A number from 0 to 255 cannot be written as a simple range, so it is spelled out: 250–255, 200–249, 100–199, and one or two digits. That choice stands there three times with a dot behind it, and once more for the last number. The word boundaries keep it from matching inside a longer number.",
    pattern: "\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b",
    flags: "g",
    text: "Gateway 192.168.0.1, DNS 8.8.8.8 and 1.1.1.1.\nBroadcast: 255.255.255.255\nNot addresses: 256.1.1.1, 1.2.3, 192.168.1",
    tests: {
      match: ["192.168.0.1", "8.8.8.8", "255.255.255.255", "0.0.0.0"],
      none: ["256.1.1.1", "1.2.3", "a.b.c.d", "1.2.3.999"],
    },
  },
  {
    id: "iso-date",
    title: "ISO date (YYYY-MM-DD)",
    category: "Numbers and dates",
    summary: "Finds calendar dates in the ISO 8601 form and names the year, month and day.",
    explanation:
      "The month is limited to 01–12 and the day to 01–31. It does not know how many days each month has, so 2024-02-31 passes: check real calendar validity in code. Switch to Replace to see the named groups reused to reorder the date.",
    pattern: "(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])",
    flags: "g",
    text: "Released 2024-03-15, patched 2024-04-02.\nNot dates: 2024-13-01, 24-03-15, 2024-00-10.\nNext review on 2025-01-31.",
    tests: { match: ["2024-03-15", "1999-12-31", "on 2025-01-31."], none: ["2024-13-01", "2024-02-32", "24-03-15"] },
    replacement: "$<day>/$<month>/$<year>",
    template: "$<year> · $<month> · $<day>\\n",
  },
  {
    id: "iso-datetime",
    title: "ISO 8601 date and time",
    category: "Numbers and dates",
    summary: "Validates a timestamp such as 2024-03-15T09:30:00Z, with optional fractions and time zone offset.",
    explanation:
      "A date, the letter T, hours 00–23, minutes and optional seconds 00–59, an optional fraction, and then either Z or an offset such as +02:00. The time zone is required here because a timestamp without one is ambiguous.",
    pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])T(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$",
    flags: "",
    text: "2024-03-15T09:30:00Z",
    tests: {
      match: ["2024-03-15T09:30:00Z", "2024-03-15T09:30:00.123+02:00", "1999-12-31T23:59Z"],
      none: ["2024-03-15 09:30:00", "2024-03-15T24:00:00Z", "2024-03-15T09:30:00"],
    },
  },
  {
    id: "time-24h",
    title: "Time of day (24-hour)",
    category: "Numbers and dates",
    summary: "Matches times such as 09:30 or 23:59:59.",
    explanation: "Hours run from 00 to 23, minutes and optional seconds from 00 to 59. Word boundaries stop it matching inside a longer number.",
    pattern: "\\b(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?\\b",
    flags: "g",
    text: "Opens 09:30, closes 17:45. Backup runs at 23:59:59.\nNot times: 24:00, 9:5, 12:60",
    tests: { match: ["09:30", "23:59:59", "00:00"], none: ["24:00", "12:60", "9:5"] },
  },
  {
    id: "hex-colour",
    title: "Hex colour",
    category: "Web",
    summary: "Finds CSS colours written as #RGB, #RGBA, #RRGGBB or #RRGGBBAA.",
    explanation:
      "After the # come exactly 3, 4, 6 or 8 hex digits. The alternatives are listed longest first, and the word boundary at the end rejects lengths in between such as five digits.",
    pattern: "#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\\b",
    flags: "g",
    text: "color: #1a2B3c;\nbackground: #fff;\nborder-color: #00000080;\noutline: #abcd;\nNot colours: #12345, #ggg, 123456",
    tests: { match: ["#fff", "#1a2B3c", "#00000080", "#abcd"], none: ["#12345", "#ggg", "123456", "#12"] },
  },
  {
    id: "slug",
    title: "URL slug",
    category: "Validation",
    summary: "Validates lower-case words joined by single hyphens, as used in URLs.",
    explanation: "One run of lower-case letters and digits, followed by any number of “hyphen plus another run”. That shape rules out leading, trailing and doubled hyphens.",
    pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
    flags: "",
    text: "my-first-post-2024",
    tests: { match: ["my-first-post", "hello", "a-1-b-2"], none: ["My-Post", "-leading", "trailing-", "double--hyphen", "has space"] },
  },
  {
    id: "semver",
    title: "Semantic version",
    category: "Validation",
    summary: "Validates versions such as 1.4.2, 2.0.0-rc.1 or 1.0.0+build.5 and names each part.",
    explanation:
      "Three numbers without leading zeros, an optional pre-release after a hyphen, and optional build metadata after a plus. This follows the pattern suggested by the Semantic Versioning specification, except that it does not reject leading zeros inside numeric pre-release parts.",
    pattern: "^(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?(?:\\+(?<build>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?$",
    flags: "gm",
    text: "1.4.2\n2.0.0-rc.1\n1.0.0+build.5\n10.20.30-alpha.1+exp.sha.5114f85\n1.2\nv1.2.3\n01.2.3",
    tests: { match: ["1.4.2", "2.0.0-rc.1", "1.0.0+build.5", "0.0.0"], none: ["1.2", "v1.2.3", "01.2.3", "1.2.3-"] },
  },
  {
    id: "username",
    title: "Username",
    category: "Validation",
    summary: "3 to 16 characters: letters, digits, underscore and hyphen, starting with a letter.",
    explanation: "One letter, then 2 to 15 more characters from the allowed set. The anchors make the rule apply to the whole value, not just part of it.",
    pattern: "^[A-Za-z][A-Za-z0-9_-]{2,15}$",
    flags: "",
    text: "ada_lovelace",
    tests: { match: ["ada_lovelace", "x-1", "Grace99"], none: ["ab", "1starts_with_digit", "has space", "this_name_is_far_too_long"] },
  },
  {
    id: "password",
    title: "Password rules (lookaheads)",
    category: "Validation",
    summary: "At least 8 characters with a lower-case letter, an upper-case letter, a digit and a symbol.",
    explanation:
      "Each lookahead checks one rule from the start of the value without consuming anything, so the rules can be satisfied in any order. The final .{8,} then takes the whole value and enforces the length. Length matters far more than character rules for real password strength.",
    pattern: "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{8,}$",
    flags: "",
    text: "Correct-Horse-7",
    tests: { match: ["Correct-Horse-7", "aB3$efgh"], none: ["password", "Password1", "Sh0rt!", "alllowercase1!", "Ab1!"] },
  },
  {
    id: "phone-e164",
    title: "International phone number (E.164)",
    category: "Validation",
    summary: "A plus sign followed by 8 to 15 digits, with no spaces or punctuation.",
    explanation: "E.164 is the format phone networks and messaging APIs expect. The first digit cannot be zero. Strip spaces, dots and brackets from user input before testing it.",
    pattern: "^\\+[1-9]\\d{7,14}$",
    flags: "",
    text: "+442079460123",
    tests: { match: ["+442079460123", "+14155550132", "+493023125042"], none: ["442079460123", "+0123456789", "+1 415 555 0132", "+123"] },
  },
  {
    id: "phone-us",
    title: "US phone number",
    category: "Extraction",
    summary: "Finds North American numbers in common layouts and captures area code, exchange and line.",
    explanation:
      "An optional +1 or 1, an area code with or without brackets, then three and four digits, each separated by an optional space, dot or hyphen. The lookarounds at both ends stop it matching inside a longer run of digits.",
    pattern: "(?<!\\d)(?:\\+?1[ .-]?)?\\(?(?<area>[2-9]\\d{2})\\)?[ .-]?(?<exchange>\\d{3})[ .-]?(?<line>\\d{4})(?!\\d)",
    flags: "g",
    text: "Call (415) 555-0132 or 415.555.0147.\nToll free: +1 800 555 0199\nOffice: 4155550168\nToo short: 555-0132",
    tests: { match: ["(415) 555-0132", "415.555.0147", "+1 800 555 0199", "4155550168"], none: ["555-0132", "123-456-7890", "41555501680"] },
  },
  {
    id: "uuid",
    title: "UUID",
    category: "Validation",
    summary: "Matches a UUID such as 123e4567-e89b-12d3-a456-426614174000.",
    explanation: "Five groups of hex digits (8-4-4-4-12) joined with hyphens. The i flag accepts upper and lower case. The version and variant digits are not checked.",
    pattern: "\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b",
    flags: "gi",
    text: "request 123e4567-e89b-12d3-a456-426614174000 failed\nretry of 9B2F6A1C-0D3E-4F5A-8B7C-6D5E4F3A2B1C\nnot a uuid: 123e4567-e89b-12d3-a456",
    tests: { match: ["123e4567-e89b-12d3-a456-426614174000", "9B2F6A1C-0D3E-4F5A-8B7C-6D5E4F3A2B1C"], none: ["123e4567-e89b-12d3-a456", "123e4567e89b12d3a456426614174000", "g23e4567-e89b-12d3-a456-426614174000"] },
  },
  {
    id: "number",
    title: "Number with optional sign and decimals",
    category: "Numbers and dates",
    summary: "Validates integers and decimals such as 42, -3.14 or +0.5.",
    explanation: "An optional sign, at least one digit, and optionally a dot followed by at least one digit. Forms such as .5 and 5. are rejected on purpose; add alternatives if you need them.",
    pattern: "^[+-]?\\d+(?:\\.\\d+)?$",
    flags: "",
    text: "-3.14",
    tests: { match: ["42", "-3.14", "+0.5", "007"], none: [".5", "5.", "1,000", "1e5", "abc"] },
  },
  {
    id: "thousands",
    title: "Add thousands separators",
    category: "Numbers and dates",
    summary: "Inserts a comma every three digits in whole numbers (Replace mode).",
    explanation:
      "The pattern matches no characters at all: it finds positions. (?<=\\d) requires a digit before the position, which rules out the start of a number and a digit that follows a letter, the lookahead requires groups of exactly three digits up to the end of the number, and the lookbehind skips digits after a decimal point. Each of those positions is replaced with a comma.",
    pattern: "(?<=\\d)(?<!\\.\\d*)(?=(?:\\d{3})+(?!\\d))",
    flags: "g",
    text: "Population: 8336817\nBudget: 1250000.5075\nSmall: 999\nLarge: 1234567890",
    tests: { match: ["8336817", "1250000.50", "1000"], none: ["999", "12", "0.123456"] },
    mode: "replace",
    replacement: ",",
  },
  {
    id: "trim",
    title: "Trim each line",
    category: "Text clean-up",
    summary: "Removes spaces and tabs at the start and end of every line (Replace mode, empty replacement).",
    explanation: "Two alternatives: whitespace after the start of a line, or whitespace before the end of one. With the m flag the anchors work per line, and [ \\t] is used instead of \\s so that line breaks themselves are kept.",
    pattern: "^[ \\t]+|[ \\t]+$",
    flags: "gm",
    text: "   leading spaces\ntrailing spaces   \n\t both sides \t\nclean line",
    tests: { match: ["  leading", "trailing  ", "\tboth\t"], none: ["clean line", "inner  spaces only"] },
    mode: "replace",
    replacement: "",
  },
  {
    id: "collapse-spaces",
    title: "Collapse repeated spaces",
    category: "Text clean-up",
    summary: "Finds runs of two or more spaces or tabs so they can be replaced with one space.",
    explanation: "[ \\t]{2,} matches only runs of at least two, so single spaces are left alone and nothing is replaced needlessly. Line breaks are not included.",
    pattern: "[ \\t]{2,}",
    flags: "g",
    text: "This    sentence  has   too many     spaces.\nThis one is fine.",
    tests: { match: ["two  spaces", "tab\t\ttab"], none: ["single spaces only", "none"] },
    mode: "replace",
    replacement: " ",
  },
  {
    id: "blank-lines",
    title: "Remove blank lines",
    category: "Text clean-up",
    summary: "Matches lines that are empty or contain only whitespace, including their line break.",
    explanation: "(?<![^\\n]) finds the start of a line: nothing but a line break may stand before it. Optional spaces and tabs follow, then a line break (Windows or Unix). Replacing every match with nothing removes the blank lines and keeps the rest. In JavaScript, ^ with the m flag would not do: it also fits between the two characters of a Windows line break.",
    pattern: "(?<![^\\n])[ \\t]*\\r?\\n",
    flags: "g",
    text: "first line\n\nsecond line\n   \n\t\nthird line\n",
    tests: { match: ["\n", "   \n"], none: ["text", "  indented text"] },
    mode: "replace",
    replacement: "",
  },
  {
    id: "duplicate-words",
    title: "Repeated words",
    category: "Text clean-up",
    summary: "Finds a word typed twice in a row, such as “the the”, using a backreference.",
    explanation: "The group captures a word; \\1 then requires exactly the same text again after some whitespace. The i flag lets “The the” count, and the word boundaries stop “this is” from matching on “is is”.",
    pattern: "\\b(\\w+)\\s+\\1\\b",
    flags: "gi",
    text: "This is is a sentence with with repeated words.\nThe the cat sat on the mat.\nThis is fine.",
    tests: { match: ["the the", "is is a", "Hello hello"], none: ["this is", "the cat", "no repeats here"] },
    mode: "replace",
    replacement: "$1",
  },
  {
    id: "quoted-string",
    title: "Quoted string with escapes",
    category: "Extraction",
    summary: "Matches double-quoted strings and allows escaped quotes inside them.",
    explanation:
      "Between the quotes, each step is either a character that is not a quote or backslash, or a backslash followed by any character. Because the two alternatives can never match the same character, the pattern cannot backtrack badly, unlike \".*\" which also runs to the last quote on the line.",
    pattern: "\"((?:[^\"\\\\]|\\\\.)*)\"",
    flags: "g",
    text: "say \"hello\" and \"good \\\"bye\\\"\"\nempty: \"\"\nunclosed: \"oops",
    tests: { match: ["\"hello\"", "\"with \\\"escape\\\"\"", "\"\""], none: ["no quotes", "\"unclosed"] },
    template: "$1\\n",
  },
  {
    id: "html-tag",
    title: "HTML tag (simple)",
    category: "Extraction",
    summary: "Finds opening and closing tags and captures the tag name.",
    explanation:
      "A <, an optional slash, a tag name, then anything that is not > up to the closing >. Using [^>]* instead of .* keeps each match inside one tag. Regular expressions cannot parse nested HTML reliably: use this for quick searches, and a real parser for anything that matters.",
    pattern: "<\\/?([A-Za-z][A-Za-z0-9-]*)\\b[^>]*>",
    flags: "g",
    text: "<p class=\"lead\">Hello <strong>world</strong></p>\n<img src=\"a.png\" alt=\"\">\n<br/>\n2 < 3 and 5 > 4",
    tests: { match: ["<p>", "</div>", "<img src=\"a.png\">", "<br/>"], none: ["2 < 3", "<>", "< p>"] },
    template: "$1\\n",
  },
  {
    id: "markdown-link",
    title: "Markdown link",
    category: "Extraction",
    summary: "Captures the text and the URL of [text](url) links.",
    explanation: "The lookbehind skips images, which start with an exclamation mark. The text is everything up to the closing bracket, and the URL is everything up to a space or closing bracket, so an optional title after the URL is ignored.",
    pattern: "(?<!!)\\[(?<text>[^\\[\\]]+)\\]\\((?<url>[^)\\s]+)(?:\\s+\"[^\"]*\")?\\)",
    flags: "g",
    text: "Read the [guide](https://example.com/guide) or the [FAQ](/faq \"Questions\").\n![logo](logo.png) is an image, not a link.",
    tests: { match: ["[guide](https://example.com/guide)", "[FAQ](/faq \"Questions\")"], none: ["![logo](logo.png)", "[no url]", "(just brackets)"] },
    mode: "list",
    template: "$<text> -> $<url>\\n",
  },
  {
    id: "hashtag",
    title: "Hashtags and mentions",
    category: "Extraction",
    summary: "Extracts #hashtags and @mentions from a post.",
    explanation: "The lookbehind requires that the symbol is not glued to a preceding word character, which skips email addresses and URL fragments. The name must start with a letter or underscore.",
    pattern: "(?<![\\w/])[#@][A-Za-z_]\\w*",
    flags: "g",
    text: "Thanks @ada_l for the #regex tips! More at example.com/#section and mail me@example.com #100DaysOfCode",
    tests: { match: ["#regex", "hi @ada_l", "#_private"], none: ["me@example.com", "example.com/#section", "#100"] },
    mode: "list",
    template: "$&\\n",
  },
  {
    id: "key-value",
    title: "Key=value pairs",
    category: "Extraction",
    summary: "Reads settings lines such as name = value and names both sides.",
    explanation: "With the m flag each line is handled on its own. Lines that start with # are skipped by the negative lookahead. The value is matched lazily so that the trailing whitespace is left out of the capture.",
    pattern: "^(?![ \\t]*#)[ \\t]*(?<key>[A-Za-z_][\\w.-]*)[ \\t]*=[ \\t]*(?<value>.*?)[ \\t]*$",
    flags: "gm",
    text: "# database\nhost = localhost\nport=5432\n  user.name = ada  \n# disabled = true\nnot a setting",
    tests: { match: ["host = localhost", "port=5432", "empty="], none: ["# comment = 1", "not a setting", "= no key"] },
    mode: "list",
    template: "$<key>: $<value>\\n",
  },
  {
    id: "log-line",
    title: "Log line",
    category: "Extraction",
    summary: "Splits a log line into timestamp, level and message with named groups.",
    explanation: "A timestamp, a level from a fixed list, and the rest of the line as the message. Named groups make the pieces easy to use from code (match.groups.level) and in replacements ($<level>).",
    pattern: "^(?<time>\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}:\\d{2})[ \\t]+\\[?(?<level>DEBUG|INFO|WARN|ERROR)\\]?[ \\t]+(?<message>.*)$",
    flags: "gm",
    text: "2024-03-15 09:30:01 INFO Server started on port 8080\n2024-03-15 09:30:07 [WARN] Cache miss for key user:42\n2024-03-15T09:31:15 ERROR Database connection lost\nmalformed line without a timestamp",
    tests: { match: ["2024-03-15 09:30:01 INFO started", "2024-03-15T09:31:15 [ERROR] lost"], none: ["malformed line", "2024-03-15 09:30:01 TRACE too chatty"] },
    mode: "list",
    template: "[$<level>] $<message>\\n",
  },
  {
    id: "camel-case",
    title: "Split camelCase",
    category: "Code",
    summary: "Finds the boundaries inside camelCase and PascalCase names (Split mode).",
    explanation:
      "Lookarounds match positions, not characters. A boundary is where a lower-case letter or digit is followed by an upper-case letter, or where a run of capitals meets a capitalised word (HTMLParser splits into HTML and Parser). Splitting at those positions keeps every character.",
    pattern: "(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])",
    flags: "g",
    text: "parseHTMLDocumentFromURL",
    tests: { match: ["camelCase", "HTMLParser", "getValue2Go"], none: ["lowercase", "UPPERCASE", "snake_case"] },
    mode: "split",
  },
  {
    id: "mac-address",
    title: "MAC address",
    category: "Validation",
    summary: "Six pairs of hex digits separated by colons or hyphens.",
    explanation: "The first separator is captured and reused with \\1, so the same separator must be used throughout: a mix of colons and hyphens is rejected.",
    pattern: "^[0-9A-Fa-f]{2}([:-])(?:[0-9A-Fa-f]{2}\\1){4}[0-9A-Fa-f]{2}$",
    flags: "",
    text: "00:1A:2b:3C:4d:5E",
    tests: { match: ["00:1A:2b:3C:4d:5E", "00-1a-2b-3c-4d-5e"], none: ["00:1A-2b:3C:4d:5E", "00:1A:2b:3C:4d", "001A2b3C4d5E", "0G:1A:2b:3C:4d:5E"] },
  },
  {
    id: "file-extension",
    title: "File name and extension",
    category: "Extraction",
    summary: "Splits a file name into its base name and its extension.",
    explanation: "The base name is matched greedily, so for archive.tar.gz it runs to the last dot and the extension is gz. Files that start with a dot and have no other dot (.gitignore) are treated as having no extension and do not match.",
    pattern: "^(?<name>.+)\\.(?<ext>[A-Za-z0-9]+)$",
    flags: "gm",
    text: "report.pdf\narchive.tar.gz\nphoto.final.JPEG\nREADME\n.gitignore",
    tests: { match: ["report.pdf", "archive.tar.gz", "a.b"], none: ["README", ".gitignore", "trailing."] },
    mode: "list",
    template: "$<ext>\\t$<name>\\n",
  },
];

/** The tester state for a library entry: pattern, flags, sample text and tests. */
export function libraryState(entry: LibraryEntry): LabState {
  return {
    pattern: entry.pattern,
    flags: entry.flags,
    text: entry.text,
    mode: entry.mode ?? "match",
    replacement: entry.replacement ?? "",
    template: entry.template ?? EMPTY_STATE.template,
    tests: makeTests(entry.tests.match, entry.tests.none),
  };
}

export function findLibraryEntry(id: string): LibraryEntry | undefined {
  return LIBRARY.find((e) => e.id === id);
}

/** Entries whose title, summary, category or pattern contain every word of the query. */
export function searchLibrary(query: string): LibraryEntry[] {
  const words = query.toLocaleLowerCase(locale()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return LIBRARY;
  return LIBRARY.filter((e) => {
    const haystack = `${e.id} ${e.title} ${e.summary} ${e.category} ${e.pattern} ${t(e.title)} ${t(e.summary)} ${t(e.category)} ${t(e.explanation)}`.toLocaleLowerCase(locale());
    return words.every((w) => haystack.includes(w));
  });
}
