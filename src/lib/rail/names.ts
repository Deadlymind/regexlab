import { locale, plural, t } from "../../i18n";
import type { ClassItem, ClassNode, SetNode } from "../regex/ast";
import { showChar } from "../regex/explain";
import type { Gate, Lookout, Loop, Mark, Zone } from "./line";

/** The words on the signs of a line. */

/** A character as it stands on a sign: the ones that cannot be seen get a name. */
export function sign(value: number): string {
  if (value === 32) return "␣";
  if (value === 9) return t("tab");
  if (value === 10) return t("line feed");
  if (value === 13) return t("return");
  return showChar(value);
}

function setName({ kind, negate, property }: SetNode): string {
  if (kind === "property") return negate ? t("not {value}", { value: property ?? "" }) : (property ?? "");
  const name = kind === "digit" ? "digit" : kind === "word" ? "word character" : "whitespace";
  return t(negate ? `not ${name}` : name);
}

function itemName(item: ClassItem): string {
  switch (item.type) {
    case "char":
      return sign(item.value);
    case "range":
      return `${sign(item.from.value)}–${sign(item.to.value)}`;
    case "set":
      return setName(item);
    case "class":
      return `(${className(item)})`;
    case "class-string":
      return item.strings.map((text) => `“${text}”`).join(" ");
    case "class-op":
      return t(item.op === "&&" ? "and in" : "minus");
  }
}

function className({ items, negate }: ClassNode): string {
  if (!items.length) return t(negate ? "any character" : "nothing");
  const list = items.map(itemName).join(" ");
  // "a–z 0–9" says it all. Single characters need the words, or they would read like a row of them.
  if (!negate && items.every((item) => item.type === "range" || item.type === "set")) return list;
  return `${t(negate ? "none of" : "one of")} ${list}`;
}

/** What a stop takes. Literal characters are shown one by one, so they have no name here. */
export function markName(mark: Mark, flags: string): string {
  switch (mark.type) {
    case "char":
      return sign(mark.value);
    case "set":
      return setName(mark);
    case "dot":
      return t(flags.includes("s") ? "any character" : "any character but line break");
    case "class":
      return className(mark);
    case "backref":
      return typeof mark.ref === "number" ? t("same as group {group}", { group: mark.ref }) : t("same as “{group}”", { group: mark.ref });
  }
}

export function gateName({ node, flags }: Gate): string {
  const lines = flags.includes("m");
  switch (node.kind) {
    case "start":
      return t(lines ? "start of line" : "start of text");
    case "end":
      return t(lines ? "end of line" : "end of text");
    case "word-boundary":
      return t("word boundary");
    case "non-word-boundary":
      return t("not a word boundary");
  }
}

export function lookoutName({ behind, negative }: Pick<Lookout, "behind" | "negative">): string {
  if (behind) return t(negative ? "not preceded by" : "preceded by");
  return t(negative ? "not followed by" : "followed by");
}

/** How often a loop is travelled. Nothing when the drawing already says it: once or more, or any number of times. */
export function loopName({ min, max, greedy }: Pick<Loop, "min" | "max" | "greedy">): string {
  if (max === 0) return t("never taken");
  const lazy = !greedy && min !== max;
  let often = "";
  if (max === Infinity) often = min <= 1 ? "" : locale() === "en" ? `${min} or more` : plural(min, "{n} or more times", "{n} or more times", { n: min });
  else if (min === max) often = min === 1 ? "" : plural(min, "{n} time", "{n} times", { n: min });
  else if (max > 1) often = locale() === "en" ? `${min} to ${max} times` : plural(max, "between {min} and {max} times", "between {min} and {max} times", { min, max });
  return [often, lazy ? t("lazy") : ""].filter(Boolean).join(", ");
}

export function zoneName({ node }: Pick<Zone, "node">): string {
  if (node.modifiers) return `${t("Flags")} ${node.modifiers.add ? `+${node.modifiers.add}` : ""}${node.modifiers.remove ? ` −${node.modifiers.remove}` : ""}`.trim();
  return node.name ? t("group {n} “{name}”", { n: node.number ?? "?", name: node.name }) : t("group {n}", { n: node.number ?? "?" });
}
