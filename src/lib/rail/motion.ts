import { LEAD_IN, type Network, placeOn, type Point, type Way, wayBack } from "./network";
import { type Journey, parting, type Route, type Scout } from "./stepper";
import { sceneAt } from "./trip";

/** Sizes of a train in the drawing: an engine and carriages with one character each. */
export const CAR = 20;
export const PITCH = 23;
const FIRST = 26;
/** More than this many would run into each other on a small loop. */
export const MOST_CARS = 8;
const LENGTH = FIRST + MOST_CARS * PITCH;
/** Distance of the engine from the first stop while it waits in the depot. */
const DEPOT = 22;

export interface Pose {
  route: Route | null;
  place: "depot" | "line" | "end";
  /** On the train before the stop is asked, and after it. */
  before: string[];
  after: string[];
  scout: { route: Route | null; sender: number } | null;
}

const signs = (text: string): string[] => [...text].slice(-MOST_CARS);

function outermost(scout: Scout): Scout {
  let outer = scout;
  while (outer.before) outer = outer.before;
  return outer;
}

/** How everything stands at a step of a journey. */
export function poseAt(journey: Journey, text: string, at: number): Pose {
  const { steps, arrival } = journey;
  if (at < 0 || (!steps.length && !arrival)) return { route: null, place: "depot", before: [], after: [], scout: null };
  const scene = sceneAt(journey, text, at);
  const after = signs(text.slice(scene.from, scene.to));
  if (at >= steps.length) {
    if (arrival) return { route: arrival.route, place: "end", before: after, after, scout: null };
    return { ...poseAt(journey, text, steps.length - 1), after: [] };
  }
  const step = steps[at];
  if (step.scout) return { route: outermost(step.scout).route, place: "line", before: after, after, scout: { route: step.route, sender: step.scout.at } };
  return { route: step.route, place: "line", before: signs(text.slice(step.from, step.pos)), after, scout: null };
}

/** A stretch that the train or its scout travels, in one direction. */
export interface Leg {
  who: "train" | "scout";
  way: Way;
  from: number;
  to: number;
}

/** Where the train stands in a pose, as a way that ends there. */
export function standing(network: Network, pose: Pose): { way: Way; far: number } {
  const { way } = wayBack(network, pose.route, pose.route, LENGTH, { arrived: pose.place === "end" });
  return { way, far: pose.place === "depot" ? LEAD_IN - DEPOT : pose.place === "end" ? way.length - DEPOT : way.length };
}

export function scoutPlace(network: Network, pose: Pose): Point | null {
  if (!pose.scout) return null;
  const { way } = wayBack(network, pose.scout.route, null, 0, { scout: true });
  return way.points.length ? placeOn(way, way.length) : null;
}

/** The way from one pose to another: back to where the two routes part, and on from there. */
export function legsBetween(network: Network, a: Pose, b: Pose): Leg[] {
  const legs: Leg[] = [];
  const split = parting(a.route, b.route);
  const here = wayBack(network, a.route, split, LENGTH, { arrived: a.place === "end" });
  const there = wayBack(network, b.route, split, LENGTH, { arrived: b.place === "end" });
  const from = a.place === "depot" ? LEAD_IN - DEPOT : a.place === "end" ? here.way.length - DEPOT : here.way.length;
  const to = b.place === "depot" ? LEAD_IN - DEPOT : b.place === "end" ? there.way.length - DEPOT : there.way.length;
  // Out of the depot and back into it there is only one track.
  if (a.place === "depot" || b.place === "depot") legs.push({ who: "train", ...(a.place === "depot" ? { way: there.way, from: there.split - DEPOT, to } : { way: here.way, from, to: here.split - DEPOT }) });
  else {
    if (from - here.split > 0.5) legs.push({ who: "train", way: here.way, from, to: here.split });
    if (to - there.split > 0.5) legs.push({ who: "train", way: there.way, from: there.split, to });
  }
  if (b.scout) {
    const same = a.scout && a.scout.sender === b.scout.sender && a.route === b.route;
    const fork = same ? parting(a.scout?.route ?? null, b.scout.route) : null;
    if (same) {
      const old = wayBack(network, a.scout?.route ?? null, fork, 0, { scout: true });
      if (old.way.length - old.split > 0.5) legs.push({ who: "scout", way: old.way, from: old.way.length, to: old.split });
    }
    const next = wayBack(network, b.scout.route, fork, 0, { scout: true });
    legs.push({ who: "scout", way: next.way, from: same ? next.split : 0, to: next.way.length });
  }
  return legs.filter((leg) => Math.abs(leg.to - leg.from) > 0.5);
}

export interface Placed {
  x: number;
  y: number;
  /** In degrees. */
  turn: number;
}

function placed(way: Way, far: number, half: number): Placed {
  const [ax, ay] = placeOn(way, far - half);
  const [bx, by] = placeOn(way, far + half);
  return { x: (ax + bx) / 2, y: (ay + by) / 2, turn: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI };
}

/** The engine, and the carriages behind it. `shift` moves the carriages towards the engine while one is being coupled. */
export function trainOn(way: Way, far: number, cars: number, shift = 0): { engine: Placed; cars: Placed[] } {
  return {
    engine: placed(way, far, 9),
    cars: Array.from({ length: cars }, (_, nth) => placed(way, far - FIRST - Math.max(0, nth - shift) * PITCH, 7)),
  };
}
