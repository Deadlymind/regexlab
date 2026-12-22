import type { Line } from "./line";
import type { Network, Point } from "./network";

/** A line as a picture file. The page draws it with React; files need the same shapes as plain data. */

export type Shape =
  | { kind: "way"; points: readonly Point[]; colour: string; width: number }
  | { kind: "box"; x: number; y: number; width: number; height: number; round: number; fill: string; edge?: string; thick?: number; dashed?: boolean }
  | { kind: "dot"; x: number; y: number; radius: number; fill: string; edge: string; thick: number }
  | { kind: "text"; x: number; y: number; text: string; size: number; colour: string; font: "sign" | "code"; middle: boolean };

const colours = ["#cf202b", "#0a5cad", "#22803a", "#e59a00", "#7b3f98", "#00797a"];
const words = ["#ad1520", "#0a5299", "#17642b", "#7a4f00", "#6b3187", "#006062"];
/** The colours of the capture groups on the grey ground, already mixed: not every program knows see-through fills. */
const tints = ["#e2c9c9", "#c4d1db", "#c8d7ca", "#e5dbc1", "#d5cdd8", "#c3d6d5"];
const ink = "#1c2126";
export const ground = "#e5e6e3";
const nth = (group: number) => (group ? ((group - 1) % 5) + 1 : 0);

export const MARGIN = 24;

export function shapesOf(network: Network): Shape[] {
  const shapes: Shape[] = [];
  for (const { left, top, width, height, name, kind, group, gate } of network.areas) {
    const lookout = kind === "lookout";
    shapes.push({ kind: "box", x: left, y: top, width, height, round: 3, fill: lookout ? "#f2f3f1" : tints[nth(group)], ...(lookout ? { edge: ink, thick: 2, dashed: true } : {}) });
    shapes.push({ kind: "text", x: left + 9, y: top + 17, text: name, size: 15, colour: lookout ? ink : words[nth(group)], font: "sign", middle: false });
    if (gate) shapes.push({ kind: "way", points: [[gate[0], top + height], [gate[0], gate[1] - 13]], colour: ink, width: 2 });
  }
  const { start, end } = network;
  shapes.push({ kind: "way", points: [[0, start[1]], [start[0] + 24, start[1]]], colour: colours[0], width: 9 });
  for (const { id, points, group, kind } of network.tracks.values()) if (id !== "start") shapes.push({ kind: "way", points, colour: kind === "scout" ? "#6d757a" : colours[nth(group)], width: kind === "scout" ? 5 : 9 });
  for (const { x, y, text } of network.captions) shapes.push({ kind: "text", x, y, text, size: 15, colour: ink, font: "sign", middle: true });
  for (const { x, y, left, top, width, height, cells, words: lines, takes } of network.plates) {
    shapes.push({ kind: "box", x: left, y: top, width, height, round: 3, fill: takes ? "#ffffff" : ink, edge: ink, thick: 2 });
    const colour = takes ? ink : "#ffffff";
    if (cells) for (const cell of cells) shapes.push({ kind: "text", x: cell.x, y: top + height / 2 + 6, text: cell.text, size: [...cell.text].length > 1 ? 17 : 16, colour, font: [...cell.text].length > 1 ? "sign" : "code", middle: true });
    else lines.forEach((text, index) => shapes.push({ kind: "text", x, y: top + 21 + index * 18, text, size: 17, colour, font: "sign", middle: true }));
    if (takes) shapes.push({ kind: "dot", x, y, radius: 6.5, fill: "#ffffff", edge: ink, thick: 3 });
    else shapes.push({ kind: "box", x: x - 3, y: y - 12, width: 6, height: 24, round: 1, fill: ink });
  }
  shapes.push({ kind: "dot", x: end[0], y: end[1], radius: 8, fill: "#ffffff", edge: ink, thick: 4 });
  return shapes;
}

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const short = (value: number) => String(Math.round(value * 10) / 10);

/** Names of the two fonts, for people and programs without the ones of this page. */
const families = { sign: '"Barlow Condensed", "Arial Narrow", sans-serif', code: '"B612 Mono", Consolas, monospace' };

/** An SVG file. `fonts` are style rules that carry the fonts inside the file. */
export function toSvg(line: Line, network: Network, fonts = ""): string {
  const width = Math.ceil(network.width + 2 * MARGIN);
  const height = Math.ceil(network.height + 2 * MARGIN);
  const parts = shapesOf(network).map((shape) => {
    switch (shape.kind) {
      case "way":
        return `<polyline points="${shape.points.map(([x, y]) => `${short(x)},${short(y)}`).join(" ")}" fill="none" stroke="${shape.colour}" stroke-width="${shape.width}" stroke-linejoin="round" stroke-linecap="round"/>`;
      case "box":
        return `<rect x="${short(shape.x)}" y="${short(shape.y)}" width="${short(shape.width)}" height="${short(shape.height)}" rx="${shape.round}" fill="${shape.fill}"${shape.edge ? ` stroke="${shape.edge}" stroke-width="${shape.thick}"` : ""}${shape.dashed ? ' stroke-dasharray="6 4"' : ""}/>`;
      case "dot":
        return `<circle cx="${short(shape.x)}" cy="${short(shape.y)}" r="${shape.radius}" fill="${shape.fill}" stroke="${shape.edge}" stroke-width="${shape.thick}"/>`;
      case "text":
        return `<text x="${short(shape.x)}" y="${short(shape.y)}" font-family="${escape(families[shape.font])}" font-size="${shape.size}" font-weight="${shape.font === "sign" ? 600 : 400}" fill="${shape.colour}"${shape.middle ? ' text-anchor="middle"' : ""}>${escape(shape.text)}</text>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-MARGIN} ${-MARGIN} ${width} ${height}"><title>${escape(`/${line.pattern}/${line.flags}`)}</title>${fonts ? `<style>${fonts}</style>` : ""}<rect x="${-MARGIN}" y="${-MARGIN}" width="${width}" height="${height}" fill="${ground}"/>${parts.join("")}</svg>`;
}

/** Paints the same picture. `fonts` are the names under which the page has loaded them. */
export function paint(context: CanvasRenderingContext2D, network: Network, scale: number, fonts: { sign: string; code: string }): void {
  context.setTransform(scale, 0, 0, scale, MARGIN * scale, MARGIN * scale);
  context.fillStyle = ground;
  context.fillRect(-MARGIN, -MARGIN, network.width + 2 * MARGIN, network.height + 2 * MARGIN);
  context.lineJoin = "round";
  context.lineCap = "round";
  for (const shape of shapesOf(network)) {
    context.beginPath();
    context.setLineDash([]);
    if (shape.kind === "way") {
      shape.points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.strokeStyle = shape.colour;
      context.lineWidth = shape.width;
      context.stroke();
    } else if (shape.kind === "text") {
      context.font = `${shape.font === "sign" ? 600 : 400} ${shape.size}px ${fonts[shape.font]}`;
      context.textAlign = shape.middle ? "center" : "left";
      context.fillStyle = shape.colour;
      context.fillText(shape.text, shape.x, shape.y);
    } else {
      if (shape.kind === "box") context.roundRect(shape.x, shape.y, shape.width, shape.height, shape.round);
      else context.arc(shape.x, shape.y, shape.radius, 0, 2 * Math.PI);
      context.fillStyle = shape.fill;
      context.fill();
      if (shape.edge) {
        if (shape.kind === "box" && shape.dashed) context.setLineDash([6, 4]);
        context.strokeStyle = shape.edge;
        context.lineWidth = shape.thick ?? 2;
        context.stroke();
      }
    }
  }
}
