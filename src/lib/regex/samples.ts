import { locale, t } from "../../i18n";

/** Only for shipped examples. Keep actual tokens, dates and whitespace significant to the pattern intact. */
export function sampleText(id: string, source: string): string {
  if (locale() === "en") return source;
  const lines = (...values: string[]) => values.join("\n");
  const invalid = (values: string) => t("Invalid examples: {values}", { values });
  switch (id) {
    case "iso-date":
      return lines(
        t("Released {release}, patched {patch}.", { release: "2024-03-15", patch: "2024-04-02" }),
        t("Not dates: {dates}.", { dates: "2024-13-01, 24-03-15, 2024-00-10" }),
        t("Next review on {date}.", { date: "2025-01-31" }),
      );
    case "url":
      return lines(
        t("Documentation: {url}", { url: "https://example.com/docs/start?lang=en#intro." }),
        t("API: {api}, website: {site}", { api: "http://localhost:8080/v1/users", site: "https://www.example.org." }),
        invalid("ftp://files.example.com, example.com"),
      );
    case "ipv4":
      return lines(
        t("Gateway {address}, DNS {servers}.", { address: "192.168.0.1", servers: "8.8.8.8, 1.1.1.1" }),
        t("Broadcast: {address}", { address: "255.255.255.255" }),
        invalid("256.1.1.1, 1.2.3, 192.168.1"),
      );
    case "time-24h":
      return lines(t("Hours: {hours}. Backup at {time}.", { hours: "09:30–17:45", time: "23:59:59" }), invalid("24:00, 9:5, 12:60"));
    case "hex-colour":
      return source.replace("Not colours: #12345, #ggg, 123456", invalid("#12345, #ggg, 123456"));
    case "phone-us":
      return lines(
        t("Call {first} or {second}.", { first: "(415) 555-2671", second: "415.555.2671" }),
        t("Toll free: {number}", { number: "+1 800 555 0199" }),
        t("Office: {number}", { number: "4155552671" }),
        invalid("555-2671"),
      );
    case "uuid":
      return lines(
        t("Request {id} failed", { id: "123e4567-e89b-12d3-a456-426614174000" }),
        t("Retry of {id}", { id: "9B2F6A1C-0D3E-4F5A-8B7C-6D5E4F3A2B1C" }),
        invalid("123e4567-e89b-12d3-a456"),
      );
    case "thousands":
      return lines(
        t("Population: {n}", { n: "8336817" }),
        t("Budget: {n}", { n: "1250000.5075" }),
        t("Small: {n}", { n: "999" }),
        t("Large: {n}", { n: "1234567890" }),
      );
    case "trim":
      return lines("   " + t("leading spaces"), t("trailing spaces") + "   ", "\t " + t("both sides") + " \t", t("clean line"));
    case "collapse-spaces":
      return lines(t("This sentence has too many spaces.").split(" ").map((word, i) =>
        (["", "    ", "  ", "   ", "     "][i] ?? " ") + word
      ).join(""), t("This one is fine."));
    case "blank-lines":
      return lines(t("first line"), "", t("second line"), "   ", "\t", t("third line"), "");
    case "duplicate-words":
      // JavaScript \w matches ASCII word characters. Preserve the repeated tokens.
      return lines(t("Repeated words: {words}", { words: "is is, with with" }), t("Ignore case") + " — The the", t("This one is fine."));
    case "quoted-string":
      return lines(t("Say {words}", { words: `"${t("hello")}" ${t("and")} "${t("goodbye")} \\"!\\""` }), t('Empty: ""'), t('Unclosed: "oops'));
    case "html-tag":
      return source.replace("Hello", t("Hello")).replace("world", t("world")).replace(" and ", " " + t("and") + " ");
    case "markdown-link":
      return lines(t("Read {guide} or {faq}.", { guide: `[${t("guide")}](https://example.com/guide)`, faq: `[FAQ](/faq "${t("Questions")}")` }), t("{image} is an image, not a link.", { image: "![logo](logo.png)" }));
    case "hashtag":
      return t("Thanks {person} for the {tag} tips! More at {url} and mail {email} {extra}", {
        person: "@ada_l", tag: "#regex", url: "example.com/#section", email: "me@example.com", extra: "#100DaysOfCode",
      });
    case "key-value":
      return source.replace("# database", "# " + t("database")).replace("not a setting", t("not a setting"));
    case "log-line":
      return lines(
        "2024-03-15 09:30:01 INFO " + t("Server started on port {port}", { port: 8080 }),
        "2024-03-15 09:30:07 [WARN] " + t("Cache miss for key {key}", { key: "user:42" }),
        "2024-03-15T09:31:15 ERROR " + t("Database connection lost"),
        t("Malformed line without a timestamp"),
      );
    default:
      // Full-value validators and identifiers have no surrounding prose.
      return source;
  }
}

/** Keep literal/ASCII targets of the illustrated regex in the translated sample. */
export function referenceText(text: string): string {
  if (locale() === "en") return text;
  switch (text) {
    case "pi is 3.14": return "π ≈ 3.14";
    case "room 42": return t("Room {n}", { n: 42 });
    case "gray and grey": return "gray " + t("and") + " grey";
    case "-12.5 units": return t("{n} units", { n: "-12.5" });
    case "naïve café": return t("naïve café");
    case "first word only": return "abc " + t("first word only");
    case "last word only": return t("last word only") + " xyz";
    case "year 2024":
    case "in 2024": return t("Year {year}", { year: 2024 });
    case "<b>bold</b>": return "<b>" + t("bold") + "</b>";
    case "cat and dog": return "cat " + t("and") + " dog";
    case "say 'hi' now": return t("Say {words}", { words: "'" + t("hello") + "'" });
    case "$40 and 40":
    case "$40 and 50": return text.replace(" and ", " " + t("and") + " ");
    default: return text;
  }
}

/** Only called with original bundled test strings. Keep the literal targets of ASCII validators. */
export function sampleTest(source: string): string {
  if (locale() === "en") return source;
  switch (source) {
    case "see https://a.io/x?y=1#z now": return t("Documentation: {url}", { url: "https://a.io/x?y=1#z" });
    case "on 2025-01-31.": return t("Next review on {date}.", { date: "2025-01-31" });
    case "  leading": return "  " + t("leading spaces");
    case "trailing  ": return t("trailing spaces") + "  ";
    case "\tboth\t": return "\t" + t("both sides") + "\t";
    case "clean line": return t("clean line");
    case "inner  spaces only":
    case "two  spaces": return t("Hello") + "  " + t("world");
    case "tab\t\ttab": return t("tab") + "\t\t" + t("tab");
    case "single spaces only": return t("Hello") + " " + t("world");
    case "none": return t("hello").replace(/\s/g, "");
    case "text": return t("first line");
    case "  indented text": return "  " + t("second line");
    case "is is a": return "is is " + t("hello");
    case "this is": return t("Hello") + " " + t("world");
    case "the cat": return t("first line");
    case "no repeats here": return t("This one is fine.");
    case '"hello"': return '"' + t("hello") + '"';
    case '"with \\"escape\\""': return '"' + t("hello") + ' \\"' + t("world") + '\\""';
    case "no quotes": return t("clean line");
    case '"unclosed': return '"' + t("hello");
    case "[guide](https://example.com/guide)": return "[" + t("guide") + "](https://example.com/guide)";
    case '[FAQ](/faq "Questions")': return '[FAQ](/faq "' + t("Questions") + '")';
    case "[no url]": return "[" + t("guide") + "]";
    case "(just brackets)": return "(" + t("guide") + ")";
    case "hi @ada_l": return t("hello") + " @ada_l";
    case "# comment = 1": return "# " + t("database") + " = 1";
    case "not a setting": return t("not a setting");
    case "= no key": return "= " + t("database");
    case "2024-03-15 09:30:01 INFO started": return "2024-03-15 09:30:01 INFO " + t("Server started on port {port}", { port: 8080 });
    case "2024-03-15T09:31:15 [ERROR] lost": return "2024-03-15T09:31:15 [ERROR] " + t("Database connection lost");
    case "malformed line": return t("Malformed line without a timestamp");
    case "2024-03-15 09:30:01 TRACE too chatty": return "2024-03-15 09:30:01 TRACE " + t("Cache miss for key {key}", { key: "user:42" });
    default: return source;
  }
}
