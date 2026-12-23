import { locale, t } from "../../i18n";
import type { AlternativeNode, ClassNode, DisjunctionNode, ElementNode, PatternNode, QuantifiedNode, RegexNode } from "./ast";
import { flagsAt, walk } from "./ast";

export interface LintWarning {
  /** Rule id. */
  id: string;
  severity: "warning" | "info";
  title: string;
  detail: string;
  /** What to write instead, when there is a simple fix. */
  suggestion?: string;
  start: number;
  end: number;
}

export interface LintContext {
  /** The test text, used for hints that depend on it (for example line breaks without the m flag). */
  text?: string;
  /** How many "must not match" tests currently match only part of their line. */
  partialTestMatches?: number;
}

const TLDS = new Set(["com", "org", "net", "io", "dev", "edu", "gov", "co", "uk", "de", "fr", "app", "info", "biz", "me", "xyz", "us", "ca", "au", "eu"]);
const EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "txt", "csv", "json", "pdf", "html", "htm", "js", "ts", "css", "md", "zip", "xml", "log", "exe", "mp3", "mp4"]);
const DELIMITERS: Record<string, string> = { '"': '"', "'": "'", "`": "`", "<": ">", "(": ")", "[": "]", "{": "}" };

/** The literal letters that start at `from` in a sequence of elements, lower-cased. */
function literalRun(elements: ElementNode[], from: number): string {
  let out = "";
  for (let i = from; i < elements.length; i++) {
    const el = elements[i];
    if (el.type !== "char" || !/^[A-Za-z]$/.test(String.fromCharCode(el.value))) break;
    out += String.fromCharCode(el.value).toLowerCase();
  }
  return out;
}

function literalRunBefore(elements: ElementNode[], before: number): string {
  let out = "";
  for (let i = before - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type !== "char" || !/^[A-Za-z]$/.test(String.fromCharCode(el.value))) break;
    out = String.fromCharCode(el.value).toLowerCase() + out;
  }
  return out;
}

/** Looks through a quantifier at the token being repeated. */
function core(el: ElementNode): ElementNode {
  return el.type === "quantified" ? el.element : el;
}

function isDigitToken(el: ElementNode | undefined): boolean {
  if (!el) return false;
  const c = core(el);
  if (c.type === "set") return c.kind === "digit" && !c.negate;
  if (c.type === "char") return c.value >= 48 && c.value <= 57;
  if (c.type === "class") {
    return !c.negate && c.items.length > 0 && c.items.every((i) => (i.type === "range" && i.from.value >= 48 && i.to.value <= 57) || (i.type === "set" && i.kind === "digit"));
  }
  return false;
}

function alternativesOf(body: DisjunctionNode | AlternativeNode): AlternativeNode[] {
  return body.type === "disjunction" ? body.alternatives : [body];
}

/**
 * True when one pass through the alternative can match the same text in more than one way under an outer repeat:
 * everything it requires is a single unbounded repeat, as in `(a+)+` or `(\w+\s?)*`. An anchor, or a look at what
 * stands beside the repeat, can leave one way only: `(?:\w+\b)*` takes whole words. Those are not counted.
 */
function loopsAmbiguously(alt: AlternativeNode): boolean {
  let unbounded = 0;
  let fixed = 0;
  for (const el of alt.elements) {
    if (el.type === "anchor") {
      if (el.kind !== "non-word-boundary") return false;
    } else if (el.type === "quantified") {
      if (el.max === Infinity) unbounded++;
      else if (el.min > 0) fixed++;
      else if (el.element.type === "group" && bodyLoopsAmbiguously(el.element.body)) unbounded++;
    } else if (el.type === "group" && (el.kind === "capturing" || el.kind === "non-capturing")) {
      if (bodyLoopsAmbiguously(el.body)) unbounded++;
      else fixed++;
    } else if (el.type === "group") {
      // (?!x) before the repeat rules out single places. What stands behind it, or looks back, may rule out all but one.
      if (el.kind !== "negative-lookahead" || unbounded) return false;
    } else {
      fixed++;
    }
  }
  return unbounded >= 1 && fixed === 0;
}

function bodyLoopsAmbiguously(body: DisjunctionNode | AlternativeNode): boolean {
  return alternativesOf(body).some(loopsAmbiguously);
}

/** Whether there is a ^ or a $. With `flags` only those count for which the m flag is off. */
function hasAnchor(node: RegexNode, flags?: string): boolean {
  let found = false;
  walk(node, (n, parents) => {
    if (n.type === "anchor" && (n.kind === "start" || n.kind === "end") && (flags === undefined || !flagsAt(parents, flags).includes("m"))) found = true;
    return !found;
  });
  return found;
}

/** Checks a parsed pattern for common mistakes. The pattern is valid; these are things that often do not do what was meant. */
export function lint(ast: PatternNode, pattern: string, flags = "", context: LintContext = {}): LintWarning[] {
  const warnings: LintWarning[] = [];
  const src = (node: { start: number; end: number }) => pattern.slice(node.start, node.end);
  const seen = new Set<string>();
  const add = (w: LintWarning) => {
    const key = `${w.id}:${w.start}`;
    if (seen.has(key)) return;
    seen.add(key);
    warnings.push({ ...w, detail: t(w.detail), suggestion: w.suggestion ? t(w.suggestion) : undefined });
  };

  const checkSequence = (elements: ElementNode[]) => {
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      const prev = elements[i - 1];
      const next = elements[i + 1];

      // An unescaped dot where a literal dot was almost certainly meant.
      if (el.type === "dot") {
        const after = literalRun(elements, i + 1);
        const before = literalRunBefore(elements, i);
        const prevIsToken = prev !== undefined && prev.type !== "anchor";
        const domain = prevIsToken && TLDS.has(after);
        const extension = prevIsToken && EXTENSIONS.has(after);
        const www = before.endsWith("www") && next !== undefined;
        const numeric = isDigitToken(prev) && isDigitToken(next);
        if (domain || www || extension || numeric) {
          const what = numeric
            ? "between two numbers"
            : extension && !domain && !www
              ? "in what looks like a file extension"
              : "in what looks like a domain name";
          const example = numeric ? "1x2" : `${www ? "www" : "example"}x${after || "example"}`;
          add({
            id: "unescaped-dot",
            severity: "warning",
            title: "Unescaped dot",
            detail: locale() === "en" ? `This dot sits ${what}, but an unescaped . takes any character: the x in "${example}" just as well.` : t('An unescaped dot {where} also matches "{example}".', { where: t(what), example }),
            suggestion: "Write \\. to match a literal dot.",
            start: el.start,
            end: el.end,
          });
        }
      }

      // Greedy .* or .+ between a pair of delimiters.
      if (
        el.type === "quantified" &&
        el.element.type === "dot" &&
        el.max === Infinity &&
        el.greedy &&
        prev?.type === "char" &&
        next?.type === "char"
      ) {
        const open = String.fromCodePoint(prev.value);
        const close = String.fromCodePoint(next.value);
        if (DELIMITERS[open] === close) {
          const negated = close === "]" || close === "\\" || close === "^" ? `\\${close}` : close;
          const quant = el.min === 0 ? "*" : "+";
          add({
            id: "greedy-between-delimiters",
            severity: "warning",
            title: "Greedy match between delimiters",
            detail: locale() === "en" ? `${src(prev)}${src(el)}${src(next)} is greedy: it runs to the last ${close} it can reach, so two ${open}…${close} pairs on one line are swallowed as a single match.` : t("{pattern} is greedy and can join two {pair} pairs into a single match by continuing to the last {end}.", { pattern: src(prev) + src(el) + src(next), pair: open + "…" + close, end: close }),
            suggestion: locale() === "en" ? `Use the lazy form ${src(prev)}.${quant}?${src(next)}, or better ${src(prev)}[^${negated}]${quant}${src(next)}, which cannot run past the closing ${close}.` : t("Use {lazy} or {safe} to stop at the closing {end}.", { lazy: `${src(prev)}.${quant}?${src(next)}`, safe: `${src(prev)}[^${negated}]${quant}${src(next)}`, end: close }),
            start: el.start,
            end: el.end,
          });
        }
      }

      // Two unbounded repeats of the same token side by side.
      if (
        el.type === "quantified" &&
        el.max === Infinity &&
        next?.type === "quantified" &&
        next.max === Infinity &&
        el.element.type !== "group" &&
        src(el.element) === src(next.element)
      ) {
        add({
          id: "adjacent-repeats",
          severity: "info",
          title: "Two repeats of the same token in a row",
          detail: locale() === "en" ? `${src(el)}${src(next)} can share the same run of characters in many ways. When the rest of the pattern fails, the engine tries every split, which gets slow on long input.` : t("{pattern} can divide the same text many ways. Trying each split on failure is slow.", { pattern: src(el) + src(next) }),
          suggestion: locale() === "en" ? `One repeat is enough: ${src(el.element)}${el.min + next.min <= 1 ? (el.min + next.min === 0 ? "*" : "+") : `{${el.min + next.min},}`}` : t("One repeat is enough: {pattern}", { pattern: src(el.element) + (el.min + next.min <= 1 ? (el.min + next.min === 0 ? "*" : "+") : `{${el.min + next.min},}`) }),
          start: el.start,
          end: next.end,
        });
      }
    }
  };

  walk(ast, (node, parents) => {
    if (node.type === "alternative") checkSequence(node.elements);

    // Nested unbounded quantifiers: the classic cause of catastrophic backtracking.
    if (node.type === "quantified" && node.max === Infinity && node.element.type === "group") {
      const group = node.element;
      if ((group.kind === "capturing" || group.kind === "non-capturing") && bodyLoopsAmbiguously(group.body)) {
        add({
          id: "nested-quantifier",
          severity: "warning",
          title: "Nested quantifiers can backtrack catastrophically",
          detail: locale() === "en" ? `${src(node)} repeats a group whose contents are themselves an open-ended repeat. The same run of characters can be divided between the inner and outer repeat in exponentially many ways, and when the overall match fails the engine tries them all.` : t("{pattern} nests unlimited repeats. On failure the engine may try exponentially many ways to split the text.", { pattern: src(node) }),
          suggestion: "Make each repetition start or end with something required and unambiguous, or flatten the two repeats into one.",
          start: node.start,
          end: node.end,
        });
      }
    }

    if (node.type === "class") checkClass(node);

    // A lazy quantifier with nothing after it always matches the minimum.
    if (node.type === "quantified" && !node.greedy && node.max !== node.min) {
      if (isLastInPattern(node, parents, ast)) {
        add({
          id: "lazy-at-end",
          severity: "info",
          title: "Lazy quantifier at the end of the pattern",
          detail: locale() === "en" ? `${src(node)} is lazy and nothing follows it, so it always stops at the minimum (${node.min === 0 ? "matching nothing" : `${node.min} repetition${node.min === 1 ? "" : "s"}`}).` : t("{pattern} is lazy and comes last, so it always stops at the minimum ({min}).", { pattern: src(node), min: node.min }),
          suggestion: "Add what should come after it, or make it greedy.",
          start: node.quantifier.start,
          end: node.quantifier.end,
        });
      }
    }

    if (node.type === "char" && node.value > 0xffff) checkPair(node);
  });

  function checkPair(node: { start: number; end: number }) {
    if (/[uv]/.test(flags)) return;
    add({
      id: "astral-without-u",
      severity: "info",
      title: "Character outside the basic plane without the u flag",
      detail: locale() === "en" ? `${src(node)} is stored as two code units. Without the u (or v) flag, quantifiers and classes act on each half separately.` : t("{value} uses two code units. Without u or v, classes and quantifiers treat each half separately.", { value: src(node) }),
      suggestion: "Switch on the u flag.",
      start: node.start,
      end: node.end,
    });
  }

  function checkClass(node: ClassNode) {
    // Without the u flag a class holds the two halves of an emoji, one by one.
    for (const pair of src(node).matchAll(/[\ud800-\udbff][\udc00-\udfff]/g)) checkPair({ start: node.start + pair.index, end: node.start + pair.index + 2 });
    for (const item of node.items) {
      if (item.type === "range" && item.from.value >= 65 && item.from.value <= 90 && item.to.value >= 97 && item.to.value <= 122) {
        add({
          id: "range-A-z",
          severity: "warning",
          title: "Range covers more than letters",
          detail: locale() === "en" ? `${src(item)} runs through the ASCII table from upper to lower case, which also includes [ \\ ] ^ _ and the backtick.` : t("The ASCII range {range} also includes these symbols: {symbols}", { range: src(item), symbols: "[ \\ ] ^ _ `" }),
          suggestion: "Write A-Za-z for letters only.",
          start: item.start,
          end: item.end,
        });
      }
    }
    const pipes = node.items.filter((i) => i.type === "char" && i.value === 124 && i.kind === "literal");
    if (pipes.length > 0 && node.items.length >= 3) {
      add({
        id: "pipe-in-class",
        severity: "info",
        title: "| inside a character class",
        detail: "Inside [ ] the | is a literal pipe character, not “or”. A class already matches any one of its members.",
        suggestion: "Remove the |, or use a group such as (?:a|b) for alternatives longer than one character.",
        start: pipes[0].start,
        end: pipes[0].end,
      });
    }
  }

  // Anchors.
  const top = alternativesOf(ast.body);
  const startsAnchored = (alt: AlternativeNode) => {
    const first = alt.elements[0];
    return first?.type === "anchor" && first.kind === "start";
  };
  const endsAnchored = (alt: AlternativeNode) => {
    const last = alt.elements[alt.elements.length - 1];
    return last?.type === "anchor" && last.kind === "end";
  };
  if (top.length === 1 && !flags.includes("m")) {
    const alt = top[0];
    if (startsAnchored(alt) && !endsAnchored(alt) && alt.elements.length > 1) {
      add({
        id: "missing-end-anchor",
        severity: "info",
        title: "Anchored at the start but not at the end",
        detail: "The match must begin at the start, but anything may follow it. If this pattern validates a whole value, “good-value plus junk” passes.",
        suggestion: "Add $ at the end to require the whole value to match.",
        start: alt.end,
        end: alt.end,
      });
    }
    if (endsAnchored(alt) && !startsAnchored(alt) && alt.elements.length > 1) {
      add({
        id: "missing-start-anchor",
        severity: "info",
        title: "Anchored at the end but not at the start",
        detail: "The match must finish at the end, but anything may come before it. If this pattern validates a whole value, “junk plus good-value” passes.",
        suggestion: "Add ^ at the start to require the whole value to match.",
        start: alt.start,
        end: alt.start,
      });
    }
  } else if (top.length > 1 && (startsAnchored(top[0]) || endsAnchored(top[top.length - 1]))) {
    // ^\s+|\s+$ (the same thing at either end) is the trim idiom and is meant exactly as written.
    const bare = top.map((alt) => pattern.slice(alt.start, alt.end).replace(/^\^/, "").replace(/\$$/, ""));
    // ^a|^b and a$|b$ anchor every alternative on the same side: that is meant as written.
    const hasStart = startsAnchored(top[0]);
    const hasEnd = endsAnchored(top[top.length - 1]);
    const sameSide = (hasStart && !hasEnd && top.every(startsAnchored)) || (hasEnd && !hasStart && top.every(endsAnchored));
    const loose =
      !sameSide &&
      new Set(bare).size > 1 && top.some((alt, i) => (i === 0 ? !endsAnchored(alt) : i === top.length - 1 ? !startsAnchored(alt) : !startsAnchored(alt) || !endsAnchored(alt)));
    if (loose) {
      add({
        id: "anchor-alternation",
        severity: "warning",
        title: "Anchors apply to one alternative only",
        detail: "| has the lowest precedence, so ^ belongs only to the first alternative and $ only to the last. The alternatives in between are not anchored at all.",
        suggestion: locale() === "en" ? `Group the alternatives: ${hasStart ? "^" : ""}(?:${pattern.slice(hasStart ? 1 : 0, hasEnd ? pattern.length - 1 : pattern.length)})${hasEnd ? "$" : ""}` : t("Group the alternatives: {pattern}", { pattern: `${hasStart ? "^" : ""}(?:${pattern.slice(hasStart ? 1 : 0, hasEnd ? pattern.length - 1 : pattern.length)})${hasEnd ? "$" : ""}` }),
        start: ast.start,
        end: ast.end,
      });
    }
  }

  const emptyAlt = top.length > 1 ? top.find((alt) => alt.elements.length === 0) : undefined;
  if (emptyAlt) {
    add({
      id: "empty-alternative",
      severity: "warning",
      title: "Empty alternative",
      detail: "One side of a | is empty, and an empty alternative matches the empty string. The pattern can therefore match nothing at every position.",
      suggestion: "Remove the stray |, or escape it as \\| to match a literal pipe.",
      start: Math.max(0, emptyAlt.start - 1),
      end: Math.min(pattern.length, emptyAlt.end + 1),
    });
  }

  if (context.partialTestMatches && context.partialTestMatches > 0 && !hasAnchor(ast)) {
    const n = context.partialTestMatches;
    add({
      id: "validation-without-anchors",
      severity: "warning",
      title: "Missing anchors for validation",
      detail: locale() === "en" ? `${n} “must not match” test${n === 1 ? "" : "s"} matched only part of the line. Without anchors a pattern matches anywhere inside the text, so a valid piece inside an invalid value is enough.` : t("Partial matches in negative tests: {count}. Without anchors even part of an invalid value can match.", { count: n }),
      suggestion: "Wrap the pattern in ^ … $ to require the whole line to match.",
      start: 0,
      end: pattern.length,
    });
  }

  if (context.text !== undefined && /[\r\n]/.test(context.text) && !flags.includes("m") && hasAnchor(ast, flags)) {
    add({
      id: "anchors-without-multiline",
      severity: "info",
      title: "^ and $ without the m flag",
      detail: "The test text has several lines, but without the m flag ^ and $ only match at the very start and very end of the whole text.",
      suggestion: "Switch on the m flag to match at the start and end of every line.",
      start: 0,
      end: pattern.length,
    });
  }

  if (flags.includes("y") && flags.includes("g")) {
    add({
      id: "sticky-and-global",
      severity: "info",
      title: "g and y together",
      detail: "With the sticky flag every match must start exactly where the previous one ended, so searching stops at the first gap even though g is set.",
      start: 0,
      end: pattern.length,
    });
  }

  return warnings.sort((a, b) => (a.severity === b.severity ? a.start - b.start : a.severity === "warning" ? -1 : 1));
}

/** True when nothing that consumes text can follow the node in a match. */
function isLastInPattern(node: QuantifiedNode, parents: RegexNode[], ast: PatternNode): boolean {
  let current: RegexNode = node;
  for (let i = parents.length - 1; i >= 0; i--) {
    const parent = parents[i];
    if (parent.type === "alternative") {
      const index = parent.elements.indexOf(current as ElementNode);
      if (index < parent.elements.length - 1) return false;
    } else if (parent.type === "quantified") {
      if (parent.max > 1) return false;
    } else if (parent.type === "group") {
      if (parent.kind !== "capturing" && parent.kind !== "non-capturing") return false;
    }
    current = parent;
  }
  return current === ast;
}
