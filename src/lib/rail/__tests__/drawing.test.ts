import { describe, expect, it } from "vitest";
import { LIBRARY } from "../../regex/library";
import { departures, tryOn } from "../board";
import { shapesOf, toSvg } from "../drawing";
import { legsBetween, poseAt, standing, trainOn } from "../motion";
import { type Point, survey, wayBack } from "../network";
import { type Route, run } from "../stepper";
import { planTrip } from "../trip";
import { chance, randomPattern, randomText } from "./patterns";

function plan(pattern: string, flags = "") {
  const trip = planTrip(pattern, flags);
  if (!trip.ok || !trip.program) throw new Error(`${pattern} is not covered`);
  return { line: trip.line, program: trip.program };
}
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const drawn = [String.raw`\d{1,2}:\d\d [a-z]+ing (?:now|late)`, "(a(b|c)*)+(?=d)|(?<name>e{2,}?)", "", "a|b|c|", "(((x)))", "^(?:one|two)(?<!three)$", "[a-zA-Z0-9_.+-]+@[a-z]+", ...LIBRARY.map(({ pattern }) => pattern)];

describe("the plan of a line", () => {
  it("holds together: every way of a train is one track without a gap", () => {
    const luck = chance(7);
    const rides: [string, string][] = [["\\d{1,2}:\\d\\d [a-z]+ing (?:now|late)", "9:45 arriving late"], ["(?:(?=(a))a)+b", "aab"], ["(?<=(\\d+)(\\d+))$", "1053"], ["(a|b)*?c", "abac"]];
    while (rides.length < 300) rides.push([randomPattern(luck), randomText(luck)]);
    let looked = 0;
    for (const [pattern, text] of rides) {
      const trip = planTrip(pattern, "");
      if (!trip.ok || !trip.program) continue;
      const journey = run(trip.program, text, { limit: 400 });
      for (const width of [340, 900]) {
        const network = survey(trip.line, { width });
        const ways: { route: Route | null; scout: boolean }[] = journey.steps.map((step) => ({ route: step.route, scout: Boolean(step.scout) }));
        const last = network.tracks.get("end")?.points[0];
        if (journey.arrival) ways.push({ route: journey.arrival.route, scout: false });
        for (const { route, scout } of ways) {
          let next: Point | null = route === journey.arrival?.route && !scout && last ? last : null;
          for (let at = route; at; at = at.before) {
            const track = network.tracks.get(at.track);
            if (!track) continue;
            const points = at.back ? [...track.points].reverse() : track.points;
            if (next) expect(apart(points[points.length - 1], next), `${pattern} at ${at.track}, ${width} wide`).toBeLessThan(0.01);
            next = points[0];
            looked += 1;
          }
          const start = network.tracks.get("start")?.points[1];
          if (next && start && !scout) expect(apart(start, next), pattern).toBeLessThan(0.01);
        }
      }
    }
    expect(looked).toBeGreaterThan(10_000);
  });

  it("lets no two stops lie on each other, at any width", () => {
    for (const pattern of drawn) {
      for (const width of [320, 700, 1300]) {
        const { plates, height } = survey(plan(pattern, /\\p\{/.test(pattern) ? "u" : "").line, { width });
        plates.forEach((one, index) => {
          expect(one.top, pattern).toBeGreaterThanOrEqual(0);
          expect(one.top + one.height, pattern).toBeLessThanOrEqual(height);
          for (const other of plates.slice(index + 1)) {
            const over = Math.min(one.left + one.width, other.left + other.width) - Math.max(one.left, other.left) > 0.5 && Math.min(one.top + one.height, other.top + other.height) - Math.max(one.top, other.top) > 0.5;
            expect(over, `${pattern} at ${width}: “${one.words.join(" ")}” and “${other.words.join(" ")}”`).toBe(false);
          }
        });
      }
    }
  });

  it("goes on in a second row where the page is narrow", () => {
    const { line } = plan(drawn[0]);
    const wide = survey(line, { width: 1300 });
    const narrow = survey(line, { width: 360 });
    expect(wide.width).toBeGreaterThan(700);
    expect(narrow.width).toBeLessThanOrEqual(360);
    expect(narrow.height).toBeGreaterThan(wide.height);
  });
});

describe("the motion of the train", () => {
  const text = "9:45 arriving late";
  const { line, program } = plan(drawn[0]);
  const network = survey(line, { width: 1300 });
  const journey = run(program, text);
  const poses = Array.from({ length: journey.steps.length + 2 }, (_, at) => poseAt(journey, text, at - 1));

  it("goes from step to step without a jump", () => {
    for (let at = 1; at < poses.length; at++) {
      const before = standing(network, poses[at - 1]);
      const after = standing(network, poses[at]);
      const legs = legsBetween(network, poses[at - 1], poses[at]).filter(({ who }) => who === "train");
      const engine = ({ way, far }: { way: typeof before.way; far: number }): Point => {
        const { engine: place } = trainOn(way, far, 0);
        return [place.x, place.y];
      };
      if (!legs.length) {
        expect(apart(engine(before), engine(after)), `step ${at}`).toBeLessThan(1);
        continue;
      }
      expect(apart(engine(before), engine({ way: legs[0].way, far: legs[0].from })), `start of step ${at}`).toBeLessThan(3);
      const last = legs[legs.length - 1];
      expect(apart(engine(after), engine({ way: last.way, far: last.to })), `end of step ${at}`).toBeLessThan(3);
    }
  });

  it("couples a carriage for each character, and no more than fit on a loop", () => {
    expect(poses[0].after).toEqual([]);
    expect(poses[1].after).toEqual(["9"]);
    expect(poses[poses.length - 1].after.join("")).toBe(text.slice(-7));
    // Round the loop of [a-z] once: the engine does not run into its last carriage.
    const deep = poses.findIndex(({ after }) => after.join("").endsWith("rriving"));
    const { engine, cars: curled } = trainOn(standing(network, poses[deep]).way, standing(network, poses[deep]).far, poses[deep].after.length);
    expect(Math.hypot(engine.x - curled[curled.length - 1].x, engine.y - curled[curled.length - 1].y)).toBeGreaterThan(18);
    const { cars } = trainOn(standing(network, poses[poses.length - 1]).way, 400, 5);
    expect(cars).toHaveLength(5);
    for (let nth = 1; nth < cars.length; nth++) expect(cars[nth].x).toBeLessThan(cars[nth - 1].x);
  });

  it("reaches back further than the train is long", () => {
    const { way } = wayBack(network, journey.steps[0].route, null, 210);
    expect(way.length).toBeGreaterThan(210);
  });
});

describe("the line as a file", () => {
  it("is a drawing with the signs of every stop, and what the pattern says is escaped", () => {
    const { line } = plan("<b>&\"(x)");
    const svg = toSvg(line, survey(line, { width: 1200 }), "@font-face{}");
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+" height="\d+"/);
    expect(svg).toContain("<title>/&lt;b&gt;&amp;&quot;(x)/</title>");
    expect(svg).toContain("<style>@font-face{}</style>");
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    const letters = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, words]) => words);
    for (const sign of ["&lt;", "b", "&gt;", "&amp;", "&quot;", "x"]) expect(letters).toContain(sign);
  });

  it("has numbers for every place, whatever the pattern", () => {
    for (const pattern of drawn) {
      for (const shape of shapesOf(survey(plan(pattern, /\\p\{/.test(pattern) ? "u" : "").line, { width: 900 }))) {
        const numbers = shape.kind === "way" ? shape.ways.flat(2) : shape.kind === "box" ? [shape.x, shape.y, shape.width, shape.height] : [shape.x, shape.y];
        expect(numbers.every(Number.isFinite), pattern).toBe(true);
      }
    }
  });
});

describe("the departure board", () => {
  const board = departures(["iso-date", "ipv4", "hex-colour"]);

  it("says how much of a text each line takes", () => {
    expect(board).toHaveLength(3);
    const [date, address, colour] = board;
    expect(tryOn(date, "2026-12-24")).toMatchObject({ takes: "all", match: "2026-12-24" });
    expect(tryOn(date, "on 2026-12-24")).toMatchObject({ takes: "part", match: "2026-12-24" });
    expect(tryOn(address, "2026-12-24").takes).toBe("nothing");
    expect(tryOn(colour, "#cf202b")).toMatchObject({ takes: "all" });
  });

  it("agrees with the browser about the whole library", () => {
    for (const line of departures()) {
      for (const text of ["2026-12-24", "ada@example.com", "#cf202b", "192.168.0.1", "", "a b  c", "https://example.com/a?b=c"]) {
        const found = new RegExp(line.entry.pattern, line.entry.flags.replace("g", "")).exec(text);
        const panel = tryOn(line, text);
        expect([line.entry.id, text, panel.takes === "nothing" ? null : panel.match]).toEqual([line.entry.id, text, found ? found[0] : null]);
      }
    }
  });

  it("puts the red lamp at the stop that was reached with the most on board", () => {
    const panel = tryOn(board[0], "2026-99-24");
    expect(panel.takes).toBe("nothing");
    for (const { red, route } of panel.views) {
      expect(red).not.toBeNull();
      expect(route.length).toBeGreaterThan(0);
    }
    // It is the same stop when the first departures do not get anywhere.
    expect(tryOn(board[0], "on 2026-99-24").views.map(({ red }) => red)).toEqual(panel.views.map(({ red }) => red));
  });
});
