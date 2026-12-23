![The RegexLab home page: a pattern drawn as a railway line, with a train that carries a text along it](.github/screenshot.jpg)

# RegexLab

**[regexlab.deadlymind.com](https://regexlab.deadlymind.com)**

A regular expression tester that draws the pattern as a railway line. Stops take a character, points are alternatives, loops are repeats, and your text is the train. Press Go and watch it run through, back up where it has to, and arrive or be stopped.

Free, without an account, and everything happens in your browser: no pattern and no text is ever sent to a server. The one cookie there is remembers the design if you change it.

RegexLab speaks the JavaScript flavour. The results come from the `RegExp` engine of your browser, so they are exactly what your own code will get.

## What it does

**See a pattern at work**

- The line: every part of the pattern as a stop, a set of points or a loop, with a train that goes forward and back step by step. It shows how many steps it took and how often it backed up, and heat marks the stops that were asked most.
- The explanation: the same pattern in plain sentences. Point at a part of the pattern, of the sentences or of the line, and it lights up in the other two.
- Live matches in the text and in a list, with every group in the colour of its track.

**Test it**

- Replace, split and list modes with a live result.
- Tests: lines that must match and lines that must not, checked after each change.
- Examples made from the pattern: texts that fit it, and texts that miss it by one small mistake.
- Load test: finds the text that costs the pattern the most, and tells you whether the steps grow with its length, with the square of it, or double with every letter.
- Warnings about common mistakes, such as a dot that takes any character in what looks like a file name.
- No pattern freezes the page. Matching runs in a worker and is stopped after two seconds.

**Write one**

- Twenty lessons, each with a small puzzle that checks itself. Progress stays on the device.
- From examples: mark a few pieces of your text and choose among patterns that find them, from narrow to wide.
- A library of 30 explained patterns, and a searchable cheat sheet that inserts at the caret.

**Take it with you**

- Code for JavaScript, TypeScript, Python, PHP, Java, C#, Go and Rust, for the mode you are in. What is spelled differently there is rewritten, and for each language it says whether the pattern does the same, may find something else, or does not work there.
- Matches as CSV or JSON, the result as text, the line as SVG or PNG.
- Links that carry the pattern, the text and the tests in the part after `#`, which browsers never send to a server.
- Saved patterns, undo for every change, and your work is there again when you come back.

It works offline after the first visit, on phones, with the keyboard alone, in light and dark, and in 20 languages.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/regexlab/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

## How it is built

A static site: Next.js 16 (App Router, `output: "export"`), React 19, TypeScript and plain CSS modules. No backend, no analytics, no component library.

The interesting parts live in `src/lib`:

| Place | What it is |
| --- | --- |
| `regex/parser.ts` | A parser for the whole JavaScript syntax with its old, `u` and `v` readings. Error messages say what is wrong and where. |
| `rail/line.ts`, `rail/network.ts` | From the tree to a railway line, and from the line to a plan: plates, switches, loops and rows that fit the width of the page. |
| `rail/stepper.ts` | A backtracking matcher that records each step, following the matching rules of the ECMAScript specification: captures, lookbehind from right to left, empty loops, case folding, Unicode sets. The unit tests compare it with the engine of the runtime in thousands of patterns made by chance. In the app its result is compared with the browser's as well, and a difference would be shown. |
| `rail/motion.ts` | Moves the train from one step to the next: back to where the two routes part, and on from there. |
| `rail/strain.ts` | The load test. It builds texts from the loops of a pattern, counts steps as they grow, and tells a steady line from a runaway. |
| `rail/examples.ts`, `rail/infer.ts` | Texts from a pattern, and patterns from pieces of text. Each answer is checked by the browser's engine before it is shown. |
| `regex/codegen.ts`, `regex/traits.ts` | The eight languages with their differences, down to group numbering in .NET and `\d` in Rust. The tests run the generated code in the real Python, PHP, Java, .NET, Go and Rust, and compare what it finds with JavaScript. |

Three things are not part of the step view, and the app says so when they come up: classes that contain whole strings, such as `\p{RGI_Emoji}` with the `v` flag, repeated emoji without the `u` flag, and patterns with more than 1,200 parts.

## Development

Node.js 20.9 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # lint, types, unit tests and build
npx playwright test
```

`npm run build` writes the site to `out/`; any static host can serve it from the root of a domain. Set `NEXT_PUBLIC_SITE_URL` to its address for the build, so that canonical links, the sitemap and the social cards are right.

Next.js writes some files of a static export with Windows path separators when it is built on Windows. `scripts/fix-export.mjs` runs after the build and puts that right.
