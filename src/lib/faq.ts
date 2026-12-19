export const faqs: { q: string; a: string }[] = [
  {
    q: "Is RegexLab really free?",
    a: "Yes. RegexLab is free to use with no account, no daily limit and no cap on the length of your pattern or text. There are no paid tiers and no ads.",
  },
  {
    q: "Is my pattern or test text sent to a server?",
    a: "No. Patterns are parsed, explained and matched by your own browser. Nothing you type is sent to a server, stored in a database or shared with anyone. Once the page has loaded you can go offline and keep working.",
  },
  {
    q: "Which regex flavour does RegexLab use?",
    a: "JavaScript (ECMAScript), the flavour built into every browser and into Node.js, Deno and Bun. Matching is done by your browser's own RegExp engine, so what you see is exactly what your JavaScript or TypeScript code will do. Other languages are close but not identical: the Code tab translates what it can and tells you what does not carry over.",
  },
  {
    q: "What do the flags g, i, m, s, u, v, y and d mean?",
    a: "g finds every match instead of only the first. i ignores upper and lower case. m lets ^ and $ match at the start and end of every line. s lets the dot match line breaks too. u reads the pattern and text as Unicode code points and turns on \\p{…}. v is the newer Unicode sets mode, with set subtraction and intersection inside character classes. y (sticky) only matches at the exact position where the last match ended. d records the start and end index of every capture group.",
  },
  {
    q: "What is catastrophic backtracking, and why did my pattern time out?",
    a: "JavaScript's regex engine tries one way of matching and, when the rest of the pattern fails, goes back and tries the next. If part of a pattern can match the same text in many ways, for example a repeat inside a repeat like (a+)+, the number of ways doubles with every extra character, and a 30-character string can take a billion steps. RegexLab runs every search in a background worker with a two-second limit, so a pattern like that is stopped and explained instead of freezing the page. The fix is usually to make sure a repeated part cannot match the same text in two different ways.",
  },
  {
    q: "How does the explanation work?",
    a: "RegexLab has its own parser that turns your pattern into a tree: groups, alternatives, character classes, quantifiers, anchors and so on. The Explain tab walks that tree and describes each part in plain language, and the Diagram tab draws the same tree as a railroad diagram. Point at any part of the pattern, the explanation or the diagram and the matching part is marked in the other two.",
  },
  {
    q: "How do replace, split and list modes work?",
    a: "Replace swaps every match for your replacement text, which can refer to capture groups with $1, to named groups with $<name> and to the whole match with $&. Split cuts the text at every match, exactly as String.prototype.split does. List writes a template once for each match, which is a quick way to extract a column of values, build a CSV or reformat data.",
  },
  {
    q: "What are the unit tests for?",
    a: "They keep a pattern honest while you change it. Add lines that must match and lines that must not, and RegexLab marks each one as passing or failing every time you edit the pattern. Tests are saved with the pattern and travel along in share links.",
  },
  {
    q: "Can I use the pattern in Python, PHP, Java, C#, Go or Rust?",
    a: "The Code tab writes a ready-to-paste snippet for JavaScript, TypeScript, Python, PHP, Java, C#, Go and Rust, and rewrites the syntax that differs, such as named groups in Python and Go. It also warns when a feature does not exist in the target language: Go and Rust, for example, do not support lookaround or backreferences. Always run your own tests in the target language, because engines differ in details such as what \\d and \\w match.",
  },
  {
    q: "How do share links work?",
    a: "Share packs the pattern, flags, test text, mode and tests into the part of the link after the # sign. Browsers never send that part to a server, so the content of a shared link is only read by the browser that opens it. Because everything is in the link itself, very long test texts make very long links.",
  },
  {
    q: "Where are my saved patterns kept?",
    a: "In your browser's local storage, on your device. They are not synced to an account or to other devices, and clearing your browsing data removes them. Use a share link to move a pattern to another browser.",
  },
  {
    q: "Why does a warning appear under my pattern?",
    a: "RegexLab checks valid patterns for common mistakes: an unescaped dot in something that looks like a domain or file name, a greedy .* between two delimiters, a validation pattern with no ^ and $ anchors, ranges like A-z that include punctuation, and nested quantifiers that risk catastrophic backtracking. A warning is a hint, not an error: the pattern still runs.",
  },
  {
    q: "Is a regular expression enough to validate an email address or a URL?",
    a: "It is enough to catch typos, which is what the patterns in the library are for. It cannot tell you whether an address exists or a link works, and patterns that try to follow the full standards become unreadable. Check the shape with a simple pattern, then confirm by sending an email or requesting the URL.",
  },
  {
    q: "Does RegexLab work offline and on a phone?",
    a: "Yes. After the first load everything runs locally, so the tester keeps working without a connection. The layout adapts to small screens, and every control can be reached with the keyboard.",
  },
];
