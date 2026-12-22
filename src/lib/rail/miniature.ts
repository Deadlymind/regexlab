import type { Line } from "./line";
import { type Network, type Point, survey, type Track } from "./network";
import type { Route } from "./stepper";

/** A line without words, small enough to stand beside its name. One path for each colour keeps the page light. */
export interface Miniature {
  width: number;
  height: number;
  /** All tracks, by the capture group they belong to. */
  tracks: { group: number; path: string }[];
  stops: string;
  gates: string;
}

const spell = (points: readonly Point[]) => points.map(([x, y], index) => `${index ? "L" : "M"}${Math.round(x)} ${Math.round(y)}`).join("");

function pathsOf(tracks: Iterable<Track>): { group: number; path: string }[] {
  const paths = new Map<number, string>();
  for (const { group, points, id } of tracks) if (id !== "start") paths.set(group, (paths.get(group) ?? "") + spell(points));
  return [...paths].map(([group, path]) => ({ group, path }));
}

export function surveyMiniature(line: Line, width = Infinity): Network {
  return survey(line, { plain: true, lead: 12, width });
}

export function miniature(network: Network): Miniature {
  const at = (takes: boolean, path: (x: number, y: number) => string) =>
    network.plates
      .filter((plate) => plate.takes === takes)
      .map(({ x, y }) => path(Math.round(x), Math.round(y)))
      .join("");
  return {
    width: network.width,
    height: network.height,
    tracks: pathsOf(network.tracks.values()),
    stops: at(true, (x, y) => `M${x} ${y}h0`),
    gates: at(false, (x, y) => `M${x} ${y - 8}v16`),
  };
}

/** The tracks that a train has come along. */
export function along(network: Network, route: Route | null, arrived = false): { group: number; path: string }[] {
  const passed = new Set<Track>();
  for (let part = route; part; part = part.before) {
    const track = network.tracks.get(part.track);
    if (track) passed.add(track);
  }
  const end = network.tracks.get("end");
  if (arrived && end) passed.add(end);
  return pathsOf(passed);
}
