# RegexLab

**Live site: [regexlab.deadlymind.com](https://regexlab.deadlymind.com)**

A free regular expression tester, explainer and pattern library that runs entirely in the browser. There is no backend, database, authentication or paid API: patterns are parsed, explained and matched on the user's device, and matching runs in a Web Worker.

RegexLab uses the **JavaScript (ECMAScript) flavour**. Matching is done by the browser's own `RegExp` engine, so what the tester shows is what JavaScript and TypeScript code will do.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and the new one. The button in the header changes between them, and a cookie remembers the choice. This branch holds the classic design; the new one is in the branch [`new-design`](https://github.com/Deadlymind/regexlab/tree/new-design). `.github/workflows/publish.yml` builds both and publishes them together, and `src/design/` explains how the change works.

## Features

- **Pattern editor**: syntax colouring, bracket and group matching at the caret, a one-line description of the token under the pointer or caret, and capture groups coloured by number.
- **Flags**: toggles for `g`, `i`, `m`, `s`, `u`, `v`, `y` and `d`, each with a one-line explanation.
- **Readable errors**: an invalid pattern gets a plain-language message with the position, and the offending character is underlined.
- **Live matching**: every match is highlighted in the test text as you type, with each capture group in its own colour. A match list shows the index, range, full match and every numbered and named group. Hovering a match in the list outlines it in the text, and the other way round.
- **No frozen tabs**: matching runs in a Web Worker with a two-second limit. A catastrophic-backtracking pattern such as `(a+)+$` is stopped, and the page explains why that kind of pattern is slow and how to fix it.
- **Explain**: the pattern is parsed into a tree by RegexLab's own parser and described token by token. Hovering a line marks its part of the pattern, and hovering the pattern marks the line.
- **Railroad diagram**: the same tree drawn as SVG, linked to the pattern by hover, with a full-size view for long patterns.
- **Modes**: match, replace (with `$1`, `$<name>`, `$&` and a live result), split, and list (a template written once per match, for extracting or reformatting data).
- **Unit tests**: lines that must match and lines that must not, re-run on every edit with pass and fail marks. Paste several lines to add them all.
- **Warnings for common mistakes**: unescaped dots in what looks like a domain or file name, greedy `.*` between delimiters, missing anchors in validation patterns, nested quantifiers that risk backtracking, `A-z` ranges, `|` inside a character class, and more.
- **Code generation**: a ready-to-paste snippet for JavaScript, TypeScript, Python, PHP, Java, C#, Go and Rust that follows the current mode, with the syntax translated where it differs and notes where a feature is not portable (lookaround and backreferences in Go and Rust, for example).
- **Library**: 30 common, explained patterns (email, URL, IPv4, ISO date, hex colour, slug, semantic version, UUID, whitespace clean-up and so on), each loading with sample text and tests.
- **Cheat sheet**: searchable reference of the syntax, with an example for every entry and an Insert button inside the tester.
- **Save, share, undo**: patterns are saved to `localStorage`; a share link carries the pattern, flags, text, mode and tests in the URL hash; undo and redo cover every change (`Ctrl+Z`, `Ctrl+Shift+Z` or `Ctrl+Y`). The experiment in progress is restored on the next visit.
- **Pages and SEO**: landing page, tester, library, cheat sheet, FAQ (with FAQPage JSON-LD), privacy policy, light and dark mode, Open Graph image, `sitemap.xml`, `robots.txt` and a web manifest.

## Tech stack

Next.js 16 (App Router, static export) · TypeScript · Tailwind CSS v4 · shadcn/ui (Radix) · Web Workers · Lucide icons · next-themes · Sonner · Vitest

## Getting started

Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Try http://localhost:3000/tester/?example=semver to load a pattern from the library.

### Scripts

| Script              | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `npm run dev`       | Starts the development server                                        |
| `npm run build`     | Builds the static site into `out/` (then runs the export fix below)  |
| `npm start`         | Serves `out/` locally (runs `npx serve`)                             |
| `npm run lint`      | Runs ESLint                                                          |
| `npm run typecheck` | Generates route types and runs `tsc --noEmit`                        |
| `npm test`          | Runs the unit tests of the regex library (Vitest)                    |
| `npm run check`     | Runs lint, type check, tests and build together                      |

`node scripts/make-assets.mjs` regenerates the Open Graph image and `favicon.ico`. The artwork is drawn by the script.

## Configuration

| Variable               | Purpose                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | Your production URL, for example `https://regexlab.example.com`. Used for canonical URLs, Open Graph, the sitemap and robots.txt. Defaults to `http://localhost:3000`. **Set it at build time.** |

```bash
NEXT_PUBLIC_SITE_URL=https://your-domain.com npm run build
```

On Windows PowerShell:

```powershell
$env:NEXT_PUBLIC_SITE_URL="https://your-domain.com"; npm run build
```

## Deployment

`next.config.ts` sets `output: "export"`, so `npm run build` produces a fully static site in `out/` that any static host can serve. The site uses trailing slashes (`/tester/` maps to `/tester/index.html`), so no rewrites are needed.

### Vercel

1. Import the repository in Vercel. The Next.js preset is detected automatically.
2. Add the `NEXT_PUBLIC_SITE_URL` environment variable.
3. Deploy. Vercel serves the static export.

### Netlify

- Build command: `npm run build`
- Publish directory: `out`
- Environment variable: `NEXT_PUBLIC_SITE_URL`

### Cloudflare Pages

- Framework preset: None
- Build command: `npm run build`
- Build output directory: `out`
- Environment variables: `NEXT_PUBLIC_SITE_URL`, and `NODE_VERSION=20` if needed

### GitHub Pages

Deploy the `out/` folder, for example with the `actions/upload-pages-artifact` and `actions/deploy-pages` actions after running `npm ci && npm run build`. Add an empty `out/.nojekyll` file so the `_next` folder is served.

The site expects to be served from the root of a domain (a custom domain or a `username.github.io` repository). To serve it from a project subpath such as `/regexlab`, add `basePath: "/regexlab"` to `next.config.ts`, include the subpath in `NEXT_PUBLIC_SITE_URL`, and update the absolute paths in `src/app/manifest.ts` and the sitemap link in `src/components/site/site-footer.tsx`.

### Any other static host (S3, nginx, Apache, …)

Upload the contents of `out/`. Serve `404.html` for unknown paths. For nginx:

```nginx
location / {
  try_files $uri $uri/ $uri.html =404;
}
error_page 404 /404.html;
```

### Building on Windows

Next.js 16.5 writes the per-page prefetch files of a static export with Windows path separators, which breaks client-side navigation (the next page stays empty). `scripts/fix-export.mjs` runs automatically after `npm run build` and renames those files. It does nothing on macOS and Linux, where the export is already correct.

## Project structure

```
src/
  app/
    (site)/               Landing page, tester (/tester), library, cheat sheet, FAQ and privacy
    layout.tsx            Root layout, metadata, fonts, theme and toasts
    sitemap.ts, robots.ts, manifest.ts, icon.svg
  components/
    tool/                 Workspace: pattern editor, flags, test text, match list, explanation,
                          diagram, tests, output, code, warnings, toolbar, library and cheat sheet
                          store.ts (state, undo history, saved patterns, share links)
    landing/              Landing page demo
    site/                 Header, footer, logo, theme toggle
    ui/                   shadcn/ui components
  lib/
    regex/
      ast.ts              Node types of the pattern tree
      parser.ts           Parser for JavaScript regex syntax (legacy, u and v modes) with error positions
      tokenize.ts         Tolerant tokenizer for syntax colouring and bracket matching
      explain.ts          Plain-language explanation of the tree
      railroad.ts         Layout of the railroad diagram
      lint.ts             Warnings for common mistakes
      codegen.ts          Snippets and portability notes for eight languages
      engine.ts           Matching, replace, split, list and unit tests
      template.ts         Replacement and list templates ($1, $<name>, $&)
      regex.worker.ts     Web Worker entry point
      runner.ts           Worker runner: time limit, newest job wins, main-thread fallback
      library.ts          The pattern library
      cheatsheet.ts       The cheat sheet
      share.ts            Share links (state in the URL hash)
      history.ts          Undo and redo
      state.ts, flags.ts, segments.ts, storage.ts
      __tests__/          Unit tests
scripts/
  make-assets.mjs         Generates the Open Graph image and favicon
  fix-export.mjs          Post-build fix for static exports built on Windows
public/
  og.png, favicon.ico
```

The parser is independent of the browser's engine: it builds the tree that the explanation, the diagram, the warnings and the code generator work from, and reports errors with a position. The unit tests check it against the native `RegExp` constructor over a corpus of valid and invalid patterns, in every flag mode, so the two agree on what is a valid pattern. Matching itself is always done by the native engine, inside a worker that is terminated when it runs past the time limit, which is the only way to interrupt a regular expression.

## Privacy

Nothing a user types is sent anywhere. The app is static HTML, CSS and JavaScript. The experiment in progress, saved patterns and the light or dark theme preference are kept in `localStorage`. Share links carry their content in the URL hash, which browsers do not send to servers; anyone who has the link can read the test text inside it.

## Limitations

- Only the JavaScript flavour is tested. Code for other languages is a translation: it rewrites the syntax that differs and warns about features the target engine lacks, but it is not run, so test it in the target language. Details such as what `\d`, `\w` and `\b` match differ between engines.
- Results depend on the browser's engine. The `v` flag, lookbehind, duplicate named groups and pattern modifiers such as `(?i:…)` need a recent browser; where the browser rejects a pattern that the parser accepts, the browser's error is shown.
- The time limit is two seconds per run and is not configurable in the interface. A slow pattern is stopped rather than finished, and the match list stops at 5,000 matches.
- Test text longer than 400,000 characters is still matched, but is shown without highlights to keep typing fast.
- The pattern field is a single line. A line break typed or pasted into it becomes `\n`.
- Share links hold the whole test text, so long texts make long links, which some apps cut short.
- Saved patterns live in one browser's `localStorage`. They are not synced, and clearing browsing data removes them.
- The warnings are heuristics: they can miss a slow pattern, and they can flag a pattern that is fine.
