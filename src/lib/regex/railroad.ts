import { locale, plural, t } from "../../i18n";
import type { AlternativeNode, ClassItem, ClassNode, DisjunctionNode, ElementNode, GroupNode, PatternNode, QuantifiedNode, Span } from "./ast";
import { showChar } from "./explain";

/**
 * Railroad ("syntax") diagram of a pattern.
 * The tree is laid out here into plain shapes with coordinates; the page only has to draw them as SVG.
 */

export type BoxStyle = "literal" | "set" | "class" | "anchor" | "backref";

export type Shape =
  | { type: "rect"; x: number; y: number; width: number; height: number; style: BoxStyle | "group" | "lookaround"; span: Span; group?: number }
  | { type: "text"; x: number; y: number; text: string; style: BoxStyle | "label" | "group-label"; anchor: "start" | "middle"; span?: Span; group?: number }
  | { type: "path"; d: string; style: "rail" | "arrow" }
  | { type: "dot"; x: number; y: number };

export interface Diagram {
  width: number;
  height: number;
  shapes: Shape[];
}

type Item =
  | { kind: "box"; label: string; style: BoxStyle; span: Span }
  | { kind: "seq"; items: Item[] }
  | { kind: "choice"; items: Item[] }
  | { kind: "optional"; item: Item; label: string }
  | { kind: "loop"; item: Item; label: string }
  | { kind: "group"; item: Item; label: string; style: "group" | "lookaround"; span: Span; group?: number }
  | { kind: "skip" };

const CHAR_W = 7.25; // width of one character of the 12px monospace label font
const BOX_H = 26;
const GAP = 14;
const ARC = 10;
const SIDE = 2 * ARC;
const VGAP = 12;
const LABEL_H = 15;
const MAX_LABEL = 44;

function clip(text: string): string {
  const chars = [...text];
  return chars.length > MAX_LABEL ? `${chars.slice(0, MAX_LABEL - 1).join("")}…` : text;
}

function textWidth(text: string): number {
  // The SVG uses fallback fonts for scripts outside the monospace font.
  return [...text].reduce((width, ch) => width + (/[^\u0000-\u02FF]/.test(ch) ? 13 : CHAR_W), 0);
}

function visible(value: number): string {
  if (value === 32) return "␣";
  if (value === 9) return t("tab");
  if (value === 10) return t("line feed");
  if (value === 13) return t("return");
  return showChar(value);
}

function classItemLabel(item: ClassItem): string {
  switch (item.type) {
    case "char":
      return visible(item.value);
    case "range":
      return `${visible(item.from.value)}–${visible(item.to.value)}`;
    case "set":
      return setLabel(item.kind, item.negate, item.property);
    case "class":
      return classLabel(item);
    case "class-string":
      return item.strings.map((s) => `"${s}"`).join(" ");
    case "class-op":
      return t(item.op === "&&" ? "and in" : "minus");
  }
}

function classLabel(node: ClassNode): string {
  if (node.items.length === 0) return t(node.negate ? "any character" : "nothing");
  return `${t(node.negate ? "none of" : "one of")}: ${node.items.map(classItemLabel).join(" ")}`;
}

function setLabel(kind: string, negate: boolean, property?: string): string {
  if (kind === "property") return negate ? t("not {value}", { value: property ?? "" }) : property ?? "";
  const name = kind === "digit" ? "digit" : kind === "word" ? "word character" : "whitespace";
  return t(negate ? `not ${name}` : name);
}

function quantifierLabel(q: QuantifiedNode): string {
  const { min, max, greedy } = q;
  if (locale() !== "en") {
    const label = max === Infinity
      ? min <= 1 ? "" : plural(min, "{n} or more times", "{n} or more times", { n: min })
      : min === max ? plural(min, "{n} time", "{n} times", { n: min }) : plural(max, "between {min} and {max} times", "between {min} and {max} times", { min, max });
    return !greedy && min !== max ? [label, t("lazy")].filter(Boolean).join(", ") : label;
  }
  let text: string;
  if (max === Infinity) text = min <= 1 ? "" : `${min} or more`;
  else if (min === max) text = `${min} time${min === 1 ? "" : "s"}`;
  else text = `${min} to ${max} times`;
  if (!greedy && min !== max) text = text ? `${text}, lazy` : "lazy";
  return text;
}

class Builder {
  constructor(private readonly flags: string) {}

  body(node: DisjunctionNode | AlternativeNode): Item {
    if (node.type === "alternative") return this.alternative(node);
    return { kind: "choice", items: node.alternatives.map((a) => this.alternative(a)) };
  }

  private alternative(node: AlternativeNode): Item {
    const items: Item[] = [];
    let run: { text: string; start: number; end: number } | null = null;
    const flush = () => {
      if (run) items.push({ kind: "box", label: clip(`“${run.text}”`), style: "literal", span: { start: run.start, end: run.end } });
      run = null;
    };
    for (const el of node.elements) {
      if (el.type === "char") {
        const piece = el.value === 32 ? "␣" : el.value < 32 || el.value === 127 ? ` ${visible(el.value)} ` : showChar(el.value);
        if (run) {
          run.text += piece;
          run.end = el.end;
        } else run = { text: piece, start: el.start, end: el.end };
      } else {
        flush();
        items.push(this.element(el));
      }
    }
    flush();
    if (items.length === 0) return { kind: "skip" };
    return items.length === 1 ? items[0] : { kind: "seq", items };
  }

  private element(node: ElementNode): Item {
    switch (node.type) {
      case "quantified":
        return this.quantified(node);
      case "char":
        return { kind: "box", label: `“${visible(node.value)}”`, style: "literal", span: node };
      case "set":
        return { kind: "box", label: setLabel(node.kind, node.negate, node.property), style: "set", span: node };
      case "dot":
        return { kind: "box", label: t(this.flags.includes("s") ? "any character" : "any character but line break"), style: "set", span: node };
      case "anchor": {
        const m = this.flags.includes("m");
        const label =
          node.kind === "start" ? (m ? "start of line" : "start of text") : node.kind === "end" ? (m ? "end of line" : "end of text") : node.kind === "word-boundary" ? "word boundary" : "not a word boundary";
        return { kind: "box", label: t(label), style: "anchor", span: node };
      }
      case "backref":
        return { kind: "box", label: typeof node.ref === "number" ? t("same as group {group}", { group: node.ref }) : t("same as “{group}”", { group: node.ref }), style: "backref", span: node };
      case "class":
        return { kind: "box", label: clip(classLabel(node)), style: "class", span: node };
      case "group":
        return this.group(node);
    }
  }

  private quantified(node: QuantifiedNode): Item {
    const item = this.element(node.element);
    const label = quantifierLabel(node);
    if (node.max === 0) return { kind: "optional", item, label: t("never taken") };
    if (node.max === 1) return node.min === 1 ? item : { kind: "optional", item, label: node.greedy ? "" : t("lazy") };
    const loop: Item = { kind: "loop", item, label };
    return node.min === 0 ? { kind: "optional", item: loop, label: "" } : loop;
  }

  private group(node: GroupNode): Item {
    const item = this.body(node.body);
    const span = { start: node.start, end: node.end };
    switch (node.kind) {
      case "capturing":
        return { kind: "group", item, label: node.name ? t("group {n} “{name}”", { n: node.number ?? "?", name: node.name }) : t("group {n}", { n: node.number ?? "?" }), style: "group", span, group: node.number };
      case "non-capturing":
        if (!node.modifiers) return item.kind === "choice" || item.kind === "skip" ? { kind: "group", item, label: t("group"), style: "group", span } : item;
        return {
          kind: "group",
          item,
          label: `${locale() === "en" ? "flags" : t("Flags")} ${node.modifiers.add ? `+${node.modifiers.add}` : ""}${node.modifiers.remove ? ` −${node.modifiers.remove}` : ""}`.trim(),
          style: "group",
          span,
        };
      case "lookahead":
        return { kind: "group", item, label: t("followed by"), style: "lookaround", span };
      case "negative-lookahead":
        return { kind: "group", item, label: t("not followed by"), style: "lookaround", span };
      case "lookbehind":
        return { kind: "group", item, label: t("preceded by"), style: "lookaround", span };
      case "negative-lookbehind":
        return { kind: "group", item, label: t("not preceded by"), style: "lookaround", span };
    }
  }
}

interface Size {
  width: number;
  /** Height above the rail. */
  up: number;
  /** Height below the rail. */
  down: number;
}

function measure(item: Item, cache: Map<Item, Size>): Size {
  const hit = cache.get(item);
  if (hit) return hit;
  let size: Size;
  switch (item.kind) {
    case "box":
      size = { width: Math.max(BOX_H, Math.ceil(textWidth(item.label)) + 18), up: BOX_H / 2, down: BOX_H / 2 };
      break;
    case "skip":
      size = { width: 24, up: 8, down: 8 };
      break;
    case "seq": {
      const sizes = item.items.map((i) => measure(i, cache));
      size = {
        width: sizes.reduce((sum, s) => sum + s.width, 0) + GAP * (sizes.length - 1),
        up: sizes.reduce((m, s) => Math.max(m, s.up), -Infinity),
        down: sizes.reduce((m, s) => Math.max(m, s.down), -Infinity),
      };
      break;
    }
    case "choice": {
      const sizes = item.items.map((i) => measure(i, cache));
      size = {
        width: sizes.reduce((m, s) => Math.max(m, s.width), -Infinity) + 2 * SIDE,
        up: sizes[0].up,
        down: sizes[0].down + sizes.slice(1).reduce((sum, s) => sum + VGAP + s.up + s.down, 0),
      };
      break;
    }
    case "optional": {
      const inner = measure(item.item, cache);
      size = {
        width: Math.max(inner.width, textWidth(item.label)) + 2 * SIDE,
        up: inner.up + VGAP + (item.label ? LABEL_H : 0) + 2,
        down: inner.down,
      };
      break;
    }
    case "loop": {
      const inner = measure(item.item, cache);
      size = {
        width: Math.max(inner.width, textWidth(item.label)) + 2 * SIDE,
        up: inner.up,
        down: inner.down + VGAP + (item.label ? LABEL_H : 0) + 2,
      };
      break;
    }
    case "group": {
      const inner = measure(item.item, cache);
      size = {
        width: Math.max(inner.width + 2 * GAP, textWidth(item.label) + 16),
        up: inner.up + 8 + LABEL_H,
        down: inner.down + 8,
      };
      break;
    }
  }
  cache.set(item, size);
  return size;
}

const n = (value: number) => Math.round(value * 10) / 10;

function rail(shapes: Shape[], x1: number, x2: number, y: number): void {
  if (x2 - x1 > 0.01) shapes.push({ type: "path", d: `M${n(x1)} ${n(y)}H${n(x2)}`, style: "rail" });
}

/** Draws `item` with its left edge at `x` and its rail at height `y`. */
function draw(item: Item, x: number, y: number, cache: Map<Item, Size>, shapes: Shape[]): void {
  const size = measure(item, cache);
  switch (item.kind) {
    case "box":
      shapes.push({ type: "rect", x, y: y - BOX_H / 2, width: size.width, height: BOX_H, style: item.style, span: item.span });
      shapes.push({ type: "text", x: x + size.width / 2, y: y + 4, text: item.label, style: item.style, anchor: "middle", span: item.span });
      break;
    case "skip":
      rail(shapes, x, x + size.width, y);
      break;
    case "seq": {
      let cx = x;
      item.items.forEach((child, i) => {
        const w = measure(child, cache).width;
        draw(child, cx, y, cache, shapes);
        if (i < item.items.length - 1) rail(shapes, cx + w, cx + w + GAP, y);
        cx += w + GAP;
      });
      break;
    }
    case "choice": {
      const inner = size.width - 2 * SIDE;
      let cy = y;
      item.items.forEach((child, i) => {
        const s = measure(child, cache);
        if (i > 0) cy += measure(item.items[i - 1], cache).down + VGAP + s.up;
        const cx = x + SIDE + (inner - s.width) / 2;
        draw(child, cx, cy, cache, shapes);
        if (i === 0) {
          rail(shapes, x, cx, y);
          rail(shapes, cx + s.width, x + size.width, y);
        } else {
          const right = x + size.width;
          shapes.push({
            type: "path",
            style: "rail",
            d: `M${n(x)} ${n(y)}q${ARC} 0 ${ARC} ${ARC}V${n(cy - ARC)}q0 ${ARC} ${ARC} ${ARC}H${n(cx)}`,
          });
          shapes.push({
            type: "path",
            style: "rail",
            d: `M${n(cx + s.width)} ${n(cy)}H${n(right - SIDE)}q${ARC} 0 ${ARC} ${-ARC}V${n(y + ARC)}q0 ${-ARC} ${ARC} ${-ARC}`,
          });
        }
      });
      break;
    }
    case "optional": {
      const inner = measure(item.item, cache);
      const cx = x + (size.width - inner.width) / 2;
      const top = y - inner.up - VGAP;
      const right = x + size.width;
      draw(item.item, cx, y, cache, shapes);
      rail(shapes, x, cx, y);
      rail(shapes, cx + inner.width, right, y);
      shapes.push({
        type: "path",
        style: "rail",
        d: `M${n(x)} ${n(y)}q${ARC} 0 ${ARC} ${-ARC}V${n(top + ARC)}q0 ${-ARC} ${ARC} ${-ARC}H${n(right - SIDE)}q${ARC} 0 ${ARC} ${ARC}V${n(y - ARC)}q0 ${ARC} ${ARC} ${ARC}`,
      });
      if (item.label) shapes.push({ type: "text", x: x + size.width / 2, y: top - 5, text: item.label, style: "label", anchor: "middle" });
      break;
    }
    case "loop": {
      const inner = measure(item.item, cache);
      const cx = x + (size.width - inner.width) / 2;
      const bottom = y + inner.down + VGAP;
      const right = x + size.width;
      draw(item.item, cx, y, cache, shapes);
      rail(shapes, x, cx, y);
      rail(shapes, cx + inner.width, right, y);
      const from = right - SIDE;
      const to = x + SIDE;
      shapes.push({
        type: "path",
        style: "rail",
        d: `M${n(from)} ${n(y)}q${ARC} 0 ${ARC} ${ARC}V${n(bottom - ARC)}q0 ${ARC} ${-ARC} ${ARC}H${n(to)}q${-ARC} 0 ${-ARC} ${-ARC}V${n(y + ARC)}q0 ${-ARC} ${ARC} ${-ARC}`,
      });
      const mid = x + size.width / 2;
      shapes.push({ type: "path", style: "arrow", d: `M${n(mid - 4)} ${n(bottom)}l7 -4v8z` });
      if (item.label) shapes.push({ type: "text", x: mid, y: bottom + LABEL_H - 1, text: item.label, style: "label", anchor: "middle" });
      break;
    }
    case "group": {
      const inner = measure(item.item, cache);
      const cx = x + (size.width - inner.width) / 2;
      const top = y - inner.up - 8;
      const rect: Shape = { type: "rect", x, y: top, width: size.width, height: inner.up + inner.down + 16, style: item.style, span: item.span };
      const label: Shape = { type: "text", x: x + 2, y: top - 4, text: item.label, style: "group-label", anchor: "start", span: item.span };
      if (item.group !== undefined) {
        rect.group = item.group;
        label.group = item.group;
      }
      shapes.push(rect, label);
      draw(item.item, cx, y, cache, shapes);
      rail(shapes, x, cx, y);
      rail(shapes, cx + inner.width, x + size.width, y);
      break;
    }
  }
}

/** Lays out the railroad diagram for a parsed pattern. */
export function buildDiagram(ast: PatternNode, flags = ""): Diagram {
  const item = new Builder(flags).body(ast.body);
  const cache = new Map<Item, Size>();
  const size = measure(item, cache);
  const pad = 12;
  const lead = 22;
  const y = pad + size.up;
  const shapes: Shape[] = [];
  const x = pad + lead;
  shapes.push({ type: "dot", x: pad + 4, y }, { type: "dot", x: x + size.width + lead - 4, y });
  rail(shapes, pad + 4, x, y);
  rail(shapes, x + size.width, x + size.width + lead - 4, y);
  draw(item, x, y, cache, shapes);
  return {
    width: Math.ceil(x + size.width + lead + pad),
    height: Math.ceil(pad + size.up + size.down + pad),
    shapes,
  };
}
