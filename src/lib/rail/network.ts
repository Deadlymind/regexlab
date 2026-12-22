import type { Line, Lookout, Loop, Piece, Points, Row, Stop, Zone } from "./line";
import { gateName, lookoutName, loopName, markName, sign, zoneName } from "./names";
import type { Route } from "./stepper";

/**
 * Draws a line as a network: every piece gets its place, and every way through it a track with a
 * name. The stepper uses the same names, so the route of a train is a chain of these tracks.
 */

export type Point = readonly [x: number, y: number];

export interface Track {
  id: string;
  points: Point[];
  /** 0 for the main line, otherwise the number of the capture group it belongs to. */
  group: number;
  piece: number;
  kind: "main" | "skip" | "again" | "turn" | "scout";
}

/** The plate above a stop or a gate. */
export interface Plate {
  piece: number;
  /** Where it stands on the track. */
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Characters side by side, each with its own place on the plate. */
  cells: { x: number; text: string }[] | null;
  /** Words, line by line. */
  words: string[];
  /** White plates take a character, black ones only look. */
  takes: boolean;
  group: number;
}

export interface Area {
  piece: number;
  left: number;
  top: number;
  width: number;
  height: number;
  name: string;
  kind: "group" | "flags" | "lookout";
  group: number;
  /** Lookouts: where the train waits, and whether the answer has to be no. */
  gate?: Point;
}

export interface Caption {
  piece: number;
  x: number;
  y: number;
  text: string;
}

export interface Network {
  width: number;
  height: number;
  tracks: Map<string, Track>;
  plates: Plate[];
  areas: Area[];
  captions: Caption[];
  /** Where a train stands before it departs, and where it arrives. */
  start: Point;
  end: Point;
}

/** Corner of a track: it turns by 45 degrees twice. */
const TURN = 10;
/** Longer diagonal where the line divides. */
const DIVIDE = 18;
const ABOVE = 17;
const BELOW = 25;
const CELL = 12.5;
const LINE = 18;
/** A train is this long at most. The track in front of the first stop has room for all of it. */
export const LEAD_IN = 420;

const narrow = new Set("iljI.,:;'|!“”‘’()[]·");
const wide = new Set("mwMW@%–—…");
/** Width of a text in the sign font at 17 px. The page is drawn before the font is there, so it is a careful guess. */
export function textWidth(text: string, size = 17): number {
  let em = 0;
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code >= 0x1100 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u.test(char)) em += 1;
    else if (code >= 0x300) em += /\p{M}/u.test(char) ? 0.1 : 0.6;
    else if (char === " ") em += 0.2;
    else if (narrow.has(char)) em += 0.25;
    else if (wide.has(char)) em += 0.68;
    else if (/[A-Z]/.test(char)) em += 0.5;
    else if (/[frt]/.test(char)) em += 0.32;
    else em += 0.45;
  }
  return em * size;
}

function fill(words: readonly string[], most: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const longer = line ? `${line} ${word}` : word;
    if (line && textWidth(longer) > most) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return [...lines, line];
}

/** Breaks a name into lines of about the same width, as few as it takes. */
function wrap(text: string, most: number): string[] {
  const words = text.split(" ");
  let lines = fill(words, most);
  if (lines.length < 2) return lines;
  // A last line with a single sign on it looks like a mistake. Narrower lines share the words out evenly.
  for (let width = most - 6; width > 30; width -= 6) {
    const even = fill(words, width);
    if (even.length > lines.length) break;
    lines = even;
  }
  return lines.length > 3 ? [...lines.slice(0, 2), `${lines[2]} …`] : lines;
}

/** A piece that knows its size: how far it reaches above and below the track that runs through it. */
interface Box {
  width: number;
  up: number;
  down: number;
  draw: (x: number, y: number) => void;
}

class Surveyor {
  readonly tracks = new Map<string, Track>();
  readonly plates: Plate[] = [];
  readonly areas: Area[] = [];
  readonly captions: Caption[] = [];
  private group = 0;
  private scouting = false;

  /** Plain drawings have stops without plates: a line in miniature. */
  constructor(private readonly plain: boolean) {}

  private track(id: string, piece: number, points: Point[], kind: Track["kind"] = "main"): void {
    this.tracks.set(id, { id, piece, points, group: this.group, kind: this.scouting ? "scout" : kind });
  }

  private plate(piece: Stop | Extract<Piece, { type: "gate" }>, most: number): Box {
    if (this.plain) return this.dot(piece);
    const literal = piece.type === "stop" && piece.marks[0].type === "char";
    const names = literal ? (piece as Stop).marks.map((mark) => (mark.type === "char" ? sign(mark.value) : "")) : [];
    const cells = names.map((name) => ({ name, width: [...name].length > 1 ? textWidth(name) + 6 : CELL }));
    const words = literal ? [] : wrap(piece.type === "gate" ? gateName(piece) : markName(piece.marks[0], piece.flags), Math.min(150, Math.max(90, most - 40)));
    const inside = literal ? cells.reduce((sum, cell) => sum + cell.width, 0) : Math.max(...words.map((word) => textWidth(word)));
    const width = Math.round(Math.max(30, inside + 18));
    const height = 12 + LINE * Math.max(1, words.length);
    const whole = Math.max(44, width + 14);
    return {
      width: whole,
      up: ABOVE + height + 4,
      down: BELOW,
      draw: (x, y) => {
        const middle = x + whole / 2;
        this.track(`${piece.id}.in`, piece.id, [[x, y], [middle, y]]);
        this.track(`${piece.id}.out`, piece.id, [[middle, y], [x + whole, y]]);
        const left = middle - width / 2;
        let at = middle - inside / 2;
        this.plates.push({
          piece: piece.id,
          x: middle,
          y,
          left,
          top: y - ABOVE - height,
          width,
          height,
          cells: literal
            ? cells.map((cell) => {
                const place = at + cell.width / 2;
                at += cell.width;
                return { x: place, text: cell.name };
              })
            : null,
          words,
          takes: piece.type === "stop",
          group: this.group,
        });
      },
    };
  }

  private dot(piece: Stop | Extract<Piece, { type: "gate" }>): Box {
    const takes = piece.type === "stop";
    const whole = takes ? 26 : 18;
    return {
      width: whole,
      up: 9,
      down: 9,
      draw: (x, y) => {
        this.track(`${piece.id}.in`, piece.id, [[x, y], [x + whole, y]]);
        this.plates.push({ piece: piece.id, x: x + whole / 2, y, left: x, top: y, width: 0, height: 0, cells: null, words: [], takes, group: this.group });
      },
    };
  }

  /** Boxes side by side, in as many lines as they need. An open row ends where its last line ends. */
  row(piece: Row | null, items: Piece[], most: number, open: boolean): Box & { end: { x: number; y: number } } {
    const id = piece?.id ?? -1;
    if (!items.length) {
      return { width: 40, up: 12, down: 12, end: { x: 40, y: 0 }, draw: (x, y) => this.track(`${id}.empty`, id, [[x, y], [x + 40, y]]) };
    }
    const boxes = items.map((item) => this.place(item, most));
    const total = boxes.reduce((sum, box) => sum + box.width, 0);
    const lines: { boxes: Box[]; first: number; width: number; up: number; down: number }[] = [];
    const room = total > most ? most - 2 * TURN - (open ? TURN : 4 * TURN) : Infinity;
    boxes.forEach((box, index) => {
      const line = lines[lines.length - 1];
      if (line && line.width + box.width <= room) {
        line.boxes.push(box);
        line.width += box.width;
        line.up = Math.max(line.up, box.up);
        line.down = Math.max(line.down, box.down);
      } else lines.push({ boxes: [box], first: index, width: box.width, up: box.up, down: box.down });
    });
    const broken = lines.length > 1;
    const lead = broken ? 2 * TURN : 0;
    const widest = Math.max(...lines.map((line) => line.width));
    const width = broken ? lead + widest + (open ? TURN : 4 * TURN) : widest;
    const tops: number[] = [0];
    for (let nth = 1; nth < lines.length; nth++) tops.push(tops[nth - 1] + lines[nth - 1].down + 2 * TURN + 4 + lines[nth].up);
    const last = lines[lines.length - 1];
    return {
      width,
      up: lines[0].up,
      down: tops[tops.length - 1] + last.down,
      end: { x: lead + last.width, y: tops[tops.length - 1] },
      draw: (x, y) => {
        if (broken) this.track(`${id}.lead`, id, [[x, y], [x + lead, y]]);
        lines.forEach((line, nth) => {
          let at = x + lead;
          for (const box of line.boxes) {
            box.draw(at, y + tops[nth]);
            at += box.width;
          }
          const here = y + tops[nth];
          if (nth < lines.length - 1) {
            const next = y + tops[nth + 1];
            const between = here + line.down + TURN + 2;
            const start = x + lead;
            this.track(
              `${id}.turn${line.first + line.boxes.length - 1}`,
              id,
              [[at, here], [at + TURN, here + TURN], [at + TURN, between - TURN], [at, between], [start, between], [start - TURN, between + TURN], [start - TURN, next - TURN], [start, next]],
              "turn",
            );
          } else if (broken && !open) {
            const right = x + width;
            this.track(`${id}.rise`, id, [[at, here], [right - 2 * TURN, here], [right - TURN, here - TURN], [right - TURN, y + TURN], [right, y]], "turn");
          }
        });
      },
    };
  }

  private points(piece: Points, most: number): Box {
    const boxes = piece.ways.map((way) => this.place(way, most - 4 * DIVIDE - 8));
    const inside = Math.max(...boxes.map((box) => box.width));
    const width = inside + 4 * DIVIDE + 8;
    const tops = [0];
    for (let nth = 1; nth < boxes.length; nth++) tops.push(tops[nth - 1] + boxes[nth - 1].down + 8 + boxes[nth].up);
    return {
      width,
      up: boxes[0].up,
      down: tops[tops.length - 1] + boxes[boxes.length - 1].down,
      draw: (x, y) => {
        const right = x + width;
        boxes.forEach((box, nth) => {
          const here = y + tops[nth];
          const from = x + (width - box.width) / 2;
          const to = from + box.width;
          // A way close to the first one leaves no room for two whole turns.
          const turn = Math.min(DIVIDE, tops[nth] / 2);
          this.track(`${piece.id}.in${nth}`, piece.id, nth ? [[x, y], [x + turn, y + turn], [x + turn, here - turn], [x + 2 * turn, here], [from, here]] : [[x, y], [from, y]]);
          this.track(`${piece.id}.out${nth}`, piece.id, nth ? [[to, here], [right - 2 * turn, here], [right - turn, here - turn], [right - turn, y + turn], [right, y]] : [[to, y], [right, y]]);
          box.draw(from, here);
        });
      },
    };
  }

  private loop(piece: Loop, most: number): Box {
    const side = 2 * TURN + 4;
    const inner = this.place(piece.body, most - 2 * side);
    const name = this.plain ? "" : loopName(piece);
    const skips = piece.min === 0;
    const again = piece.max > 1;
    const width = Math.max(inner.width, name ? textWidth(name, 15) : 0) + 2 * side;
    return {
      width,
      up: inner.up + (skips ? 14 : 0),
      down: inner.down + (again ? 14 : 0) + (name ? 19 : 0),
      draw: (x, y) => {
        const from = x + (width - inner.width) / 2;
        const to = from + inner.width;
        const right = x + width;
        this.track(`${piece.id}.in`, piece.id, [[x, y], [from, y]]);
        this.track(`${piece.id}.out`, piece.id, [[to, y], [right, y]]);
        if (skips) {
          const top = y - inner.up - 8;
          this.track(`${piece.id}.skip`, piece.id, [[x, y], [x + TURN, y - TURN], [x + TURN, top + TURN], [x + 2 * TURN, top], [right - 2 * TURN, top], [right - TURN, top + TURN], [right - TURN, y - TURN], [right, y]], "skip");
        }
        const bottom = y + inner.down + 8;
        if (again) this.track(`${piece.id}.again`, piece.id, [[to, y], [to + TURN, y + TURN], [to + TURN, bottom - TURN], [to, bottom], [from, bottom], [from - TURN, bottom - TURN], [from - TURN, y + TURN], [from, y]], "again");
        if (name) this.captions.push({ piece: piece.id, x: x + width / 2, y: (again ? bottom : y + inner.down - 4) + 19, text: name });
        inner.draw(from, y);
      },
    };
  }

  private zone(piece: Zone, most: number): Box {
    const name = this.plain ? "" : zoneName(piece);
    const inner = this.within(piece, () => this.place(piece.body, most - 28));
    if (this.plain) return { ...inner, draw: (x, y) => this.within(piece, () => inner.draw(x, y)) };
    const width = Math.max(inner.width + 28, textWidth(name, 15) + 28);
    const up = inner.up + 24;
    const down = inner.down + 8;
    return {
      width,
      up: up + 2,
      down: down + 2,
      draw: (x, y) =>
        this.within(piece, () => {
          const from = x + (width - inner.width) / 2;
          this.areas.push({ piece: piece.id, left: x + 3, top: y - up, width: width - 6, height: up + down, name, kind: piece.node.number === undefined ? "flags" : "group", group: this.group });
          this.track(`${piece.id}.in`, piece.id, [[x, y], [from, y]]);
          this.track(`${piece.id}.out`, piece.id, [[from + inner.width, y], [x + width, y]]);
          inner.draw(from, y);
        }),
    };
  }

  private lookout(piece: Lookout, most: number): Box {
    if (this.plain) {
      return {
        width: 18,
        up: 9,
        down: 9,
        draw: (x, y) => {
          this.track(`${piece.id}.in`, piece.id, [[x, y], [x + 18, y]]);
          this.plates.push({ piece: piece.id, x: x + 9, y, left: x, top: y, width: 0, height: 0, cells: null, words: [], takes: false, group: this.group });
        },
      };
    }
    const name = lookoutName(piece);
    const inner = this.place(piece.body, most - 48);
    const width = Math.max(inner.width + 48, textWidth(name, 15) + 40);
    const above = 20;
    const height = 24 + inner.up + inner.down + 2;
    return {
      width,
      up: above + height + 4,
      down: BELOW,
      draw: (x, y) => {
        const middle = x + width / 2;
        const top = y - above - height;
        const inside = top + 24 + inner.up;
        const from = x + (width - inner.width) / 2;
        const to = from + inner.width;
        this.track(`${piece.id}.in`, piece.id, [[x, y], [middle, y]]);
        this.track(`${piece.id}.out`, piece.id, [[middle, y], [x + width, y]]);
        this.areas.push({ piece: piece.id, left: x + 6, top, width: width - 12, height, name, kind: "lookout", group: this.group, gate: [middle, y] });
        const before = this.scouting;
        this.scouting = true;
        this.track(`${piece.id}.from`, piece.id, [[x + 14, inside], [from, inside]]);
        this.track(`${piece.id}.to`, piece.id, [[to, inside], [x + width - 14, inside]]);
        inner.draw(from, inside);
        this.scouting = before;
      },
    };
  }

  private within<T>(piece: Zone, work: () => T): T {
    const before = this.group;
    this.group = piece.node.number ?? before;
    const result = work();
    this.group = before;
    return result;
  }

  place(piece: Piece, most: number): Box {
    switch (piece.type) {
      case "stop":
      case "gate":
        return this.plate(piece, most);
      case "row":
        return this.row(piece, piece.items, most, false);
      case "points":
        return this.points(piece, most);
      case "loop":
        return this.loop(piece, most);
      case "zone":
        return this.zone(piece, most);
      case "lookout":
        return this.lookout(piece, most);
    }
  }
}

/** Lays a line out in the given width. Parts that cannot be broken may still be wider: then the drawing is, too. */
export function survey(line: Line, { width = Infinity, lead = 46, plain = false }: { width?: number; lead?: number; plain?: boolean } = {}): Network {
  const surveyor = new Surveyor(plain);
  const { root } = line;
  const row = root.type === "row" ? surveyor.row(root, root.items, width - 2 * lead, true) : surveyor.row(null, [root], width - 2 * lead, true);
  const y = plain ? row.up + 4 : Math.max(row.up, 30) + 10;
  row.draw(lead, y);
  const end: Point = [lead + row.end.x + lead, y + row.end.y];
  const { tracks } = surveyor;
  tracks.set("start", { id: "start", piece: -1, group: 0, kind: "main", points: [[lead - LEAD_IN, y], [lead, y]] });
  tracks.set("end", { id: "end", piece: -1, group: 0, kind: "main", points: [[lead + row.end.x, end[1]], end] });
  return {
    width: Math.ceil(Math.max(row.width + 2 * lead, end[0])),
    height: Math.ceil(y + row.down + (plain ? 4 : 8)),
    tracks,
    plates: surveyor.plates,
    areas: surveyor.areas,
    captions: surveyor.captions,
    start: [lead - 22, y],
    end,
  };
}

/** A stretch of track as one chain of points, with the distance of each from the first. */
export interface Way {
  points: Point[];
  far: number[];
  length: number;
}

export function wayOf(points: Point[]): Way {
  const clean: Point[] = [];
  const far: number[] = [];
  let length = 0;
  for (const point of points) {
    const last = clean[clean.length - 1];
    const step = last ? Math.hypot(point[0] - last[0], point[1] - last[1]) : 0;
    if (last && step < 0.01) continue;
    length += step;
    clean.push(point);
    far.push(length);
  }
  return { points: clean, far, length };
}

/** The place this far along a way. Before its start and after its end it goes on straight. */
export function placeOn({ points, far, length }: Way, distance: number): Point {
  if (points.length < 2) return points[0] ?? [0, 0];
  let low = 1;
  let high = points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (far[middle] < distance) low = middle + 1;
    else high = middle;
  }
  const at = distance > length ? points.length - 1 : low;
  const [x0, y0] = points[at - 1];
  const [x1, y1] = points[at];
  const share = (distance - far[at - 1]) / (far[at] - far[at - 1]);
  return [x0 + (x1 - x0) * share, y0 + (y1 - y0) * share];
}

/**
 * The end of a route as one way. It reaches back past `split`, the place where the route parts from
 * another one, and then by at least `least` more: enough for a train that stands on it.
 */
export function wayBack(network: Network, route: Route | null, split: Route | null, least: number, { arrived = false, scout = false }: { arrived?: boolean; scout?: boolean } = {}): { way: Way; split: number } {
  const parts: Point[][] = [];
  let length = 0;
  /** Distance from the end of the route to the split. */
  let after = -1;
  const add = (id: string, back: boolean) => {
    const track = network.tracks.get(id);
    if (!track) return;
    parts.push(back ? [...track.points].reverse() : track.points);
    for (let i = 1; i < track.points.length; i++) length += Math.hypot(track.points[i][0] - track.points[i - 1][0], track.points[i][1] - track.points[i - 1][1]);
  };
  if (arrived) add("end", false);
  let at = route;
  for (;;) {
    if (at === split) after = length;
    if (!at) {
      if (!scout) add("start", false);
      break;
    }
    if (after >= 0 && length - after >= least) break;
    add(at.track, at.back);
    at = at.before;
  }
  const way = wayOf(parts.reverse().flat());
  return { way, split: way.length - Math.max(0, after) };
}

/** Capture groups take the colours of the lines in turn; 0 is the main line. */
export const lineOf = (group: number): number => (group ? ((group - 1) % 5) + 1 : 0);

/** All tracks of one colour. Drawn one by one, their round ends would lie over each other and show as bumps. */
export interface Stroke {
  line: number;
  scout: boolean;
  ways: (readonly Point[])[];
}

export function strokesOf(network: Network): Stroke[] {
  const strokes = new Map<string, Stroke>();
  for (const { points, group, kind } of network.tracks.values()) {
    const line = lineOf(group);
    const scout = kind === "scout";
    const key = `${line} ${scout}`;
    const stroke = strokes.get(key) ?? { line, scout, ways: [] };
    stroke.ways.push(points);
    strokes.set(key, stroke);
  }
  return [...strokes.values()];
}

/** The same as the outline of a path in SVG. */
export function outline(ways: readonly (readonly Point[])[]): string {
  const short = (value: number) => String(Math.round(value * 10) / 10);
  return ways.map((points) => `M${points.map(([x, y]) => `${short(x)} ${short(y)}`).join("L")}`).join("");
}
