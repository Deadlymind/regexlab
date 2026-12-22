export const faqs: { q: string; a: string }[] = [
  {
    q: "Is RegexLab really free?",
    a: "Yes. There is no account, no daily limit, no paid tier and no advertising.",
  },
  {
    q: "Is my pattern or test text sent to a server?",
    a: "No. Patterns are parsed, explained and matched by your own browser. Nothing you type is sent to a server, stored in a database or shared with anyone. After the first visit the app even opens without a connection.",
  },
  {
    q: "Which regex flavour does RegexLab use?",
    a: "JavaScript (ECMAScript), the flavour built into every browser and into Node.js, Deno and Bun. Matching is done by your browser's own RegExp engine, so what you see is exactly what your JavaScript or TypeScript code will do. Other languages are close but not identical: Code in the tester translates what it can and tells you what does not carry over.",
  },
  {
    q: "What do the flags g, i, m, s, u, v, y and d mean?",
    a: "g finds every match instead of only the first. i ignores upper and lower case. m lets ^ and $ match at the start and end of every line. s lets the dot match line breaks too. u reads the pattern and text as Unicode code points and turns on \\p{…}. v is the newer Unicode sets mode, with set subtraction and intersection inside character classes. y (sticky) only matches at the exact position where the last match ended. d records the start and end index of every capture group.",
  },
  {
    q: "What is catastrophic backtracking, and why did my pattern time out?",
    a: "JavaScript's regex engine tries one way of matching and, when the rest of the pattern fails, goes back and tries the next. If part of a pattern can match the same text in many ways, for example a repeat inside a repeat like (a+)+, the number of ways doubles with every extra character, and a 30-character string can take a billion steps. RegexLab runs every search in a background worker with a two-second limit, so a pattern like that is stopped and explained instead of freezing the page. The load test under Checks looks for such a text and counts the steps it takes. The fix is usually to make sure a repeated part cannot match the same text in two different ways.",
  },
  {
    q: "What does the train show?",
    a: "The pattern is drawn as a railway line. Stops take a character, points are alternatives and loops are repeats. The train carries your text along it one step at a time, and backs up when it has to try another way. These steps come from a matcher of our own that works like the one in your browser. At the end the result is compared with the browser’s, and a difference would be reported. Three rare things are not part of the step view: classes that contain whole strings, repeated emoji without the u flag, and very long patterns.",
  },
  {
    q: "How does the explanation work?",
    a: "RegexLab has its own parser that turns your pattern into a tree: groups, alternatives, character classes, quantifiers, anchors and so on. The explanation describes each part of that tree in plain language, and the line draws the same tree. Point at a part of the pattern, of the explanation or of the line, and it is marked in the other two.",
  },
  {
    q: "Where do the examples come from?",
    a: "They are made from your pattern. RegexLab travels along the line, picks a way at every turn and writes down the characters. For the texts that nearly match it makes one small mistake in such a text. Your browser’s own engine then checks every one of them before it is shown.",
  },
  {
    q: "Can RegexLab write the pattern for me?",
    a: "It can make a first draft. Put your text into the tester, open From examples and mark two or three pieces that should be found. RegexLab offers patterns that fit them, from narrow to wide, and says for each whether it finds exactly your pieces or others as well. It goes by the characters of your examples, not by their meaning: it sees that a date is made of digits and hyphens, but not that there is no month 13.",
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
    a: "Code in the tester writes a ready-to-paste snippet for JavaScript, TypeScript, Python, PHP, Java, C#, Go and Rust. It rewrites what is spelled differently there, such as named groups in Python or \\d where it would cover every script. For each language it says whether the pattern does the same, may find something else or does not run at all: Go and Rust, for example, know neither lookaround nor backreferences. Still run your own tests in the target language.",
  },
  {
    q: "How do share links work?",
    a: "Share packs the pattern, flags, test text, mode and tests into the part of the link after the # sign. Browsers never send that part to a server, so the content of a shared link is only read by the browser that opens it. Because everything is in the link itself, very long test texts make very long links.",
  },
  {
    q: "How long may the text be?",
    a: "A text file may have up to 5 MB. Up to 400,000 characters the matches are coloured in the text itself; above that they are only listed. Each search may take two seconds before it is stopped.",
  },
  {
    q: "Where are my saved patterns kept?",
    a: "In your browser’s storage, on your device. They are not copied to an account or to other devices, and clearing your browsing data removes them. Use a share link to move a pattern to another browser. The page about privacy has a button that clears everything RegexLab has saved.",
  },
  {
    q: "What are the things to check under my pattern?",
    a: "RegexLab checks valid patterns for common mistakes: an unescaped dot in something that looks like a domain or file name, a greedy .* between two delimiters, a validation pattern with no ^ and $ anchors, ranges like A-z that include punctuation, and nested quantifiers that risk catastrophic backtracking. Each is a hint, not an error: the pattern still runs.",
  },
  {
    q: "Is a regular expression enough to validate an email address or a URL?",
    a: "It is enough to catch typos, which is what the patterns in the library are for. It cannot tell you whether an address exists or a link works, and patterns that try to follow the full standards become unreadable. Check the shape with a simple pattern, then confirm by sending an email or requesting the URL.",
  },
  {
    q: "Does RegexLab work offline and on a phone?",
    a: "Yes. After the first visit it opens and works without a connection. On a phone each part of the tester has a page of its own, and every control can be reached with the keyboard.",
  },
];
