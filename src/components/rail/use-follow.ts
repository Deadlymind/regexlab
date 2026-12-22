"use client";

import { type RefObject, useEffect } from "react";
import { poseAt, standing } from "@/lib/rail/motion";
import { type Network, placeOn } from "@/lib/rail/network";
import type { Journey } from "@/lib/rail/stepper";
import type { Player } from "./use-player";

/** So near to the edge of its box the train may come before the drawing moves along. */
const ROOM = 60;

/**
 * Keeps the train in sight where a line is higher or wider than its box. Only the box scrolls, never
 * the page. Until somebody sends the train off, the line stays as it is, with its beginning in view.
 */
export function useFollow(outer: RefObject<HTMLElement | null>, selector: string, network: Network | undefined, journey: Journey, text: string, player: Player): void {
  const { at, last, moves, playing } = player;
  useEffect(() => {
    const box = outer.current?.querySelector<HTMLElement>(selector);
    const drawing = box?.querySelector("svg");
    if (!box || !drawing || !network || (at >= last && !moves && !playing)) return;
    const { clientWidth, clientHeight, scrollWidth, scrollHeight, scrollLeft, scrollTop } = box;
    if (scrollWidth <= clientWidth + 1 && scrollHeight <= clientHeight + 1) return;
    const { way, far } = standing(network, poseAt(journey, text, at));
    const [x, y] = placeOn(way, far);
    const [frame, sheet] = [box.getBoundingClientRect(), drawing.getBoundingClientRect()];
    const scale = sheet.width / network.width;
    const left = sheet.left - frame.left + scrollLeft + x * scale;
    const top = sheet.top - frame.top + scrollTop + y * scale;
    const to = { left: scrollLeft, top: scrollTop };
    if (left < scrollLeft + ROOM || left > scrollLeft + clientWidth - ROOM) to.left = left - clientWidth / 2;
    if (top < scrollTop + ROOM || top > scrollTop + clientHeight - ROOM) to.top = top - clientHeight / 2;
    if (to.left === scrollLeft && to.top === scrollTop) return;
    box.scrollTo({ ...to, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [outer, selector, network, journey, text, at, last, moves, playing]);
}
