"use client";

import { useCallback, useMemo, useState } from "react";
import type { Journey } from "@/lib/rail/stepper";

/** Goes through a journey step by step. -1 is the depot, one more than the last step is the end. */
export interface Player {
  /** Where the train is going to. */
  at: number;
  /** Where it last came to a stand: the words and colours belong to this step. */
  shown: number;
  playing: boolean;
  last: number;
  /** True when the train travels, false when it is simply put in its place. */
  moves: boolean;
  pause: () => void;
  toggle: () => void;
  /** Off from the depot, wherever the train is. */
  depart: () => void;
  step: (by: 1 | -1) => void;
  seek: (at: number) => void;
  /** The train tells that it has come to a stand. */
  settled: (at: number) => void;
}

interface State {
  journey: Journey;
  at: number;
  shown: number;
  playing: boolean;
  moves: boolean;
}

const fromDepot = (was: State): State => ({ ...was, at: -1, shown: -1, playing: true, moves: false });
const standing = (journey: Journey, at = journey.steps.length): State => ({ journey, at, shown: at, playing: false, moves: false });

/** `start` is the step to begin with. Every other journey is first shown at its end, so that the result is there at once. */
export function usePlayer(journey: Journey, start?: number): Player {
  const last = journey.steps.length;
  const [state, setState] = useState<State>(() => standing(journey, start === undefined ? last : Math.min(start, last)));
  if (state.journey !== journey) setState(standing(journey));
  const now = state.journey === journey ? state : standing(journey);

  const pause = useCallback(() => setState((was) => ({ ...was, playing: false })), []);
  const toggle = useCallback(
    () =>
      setState((was) => {
        if (was.playing) return { ...was, playing: false };
        // From the end it goes back to the depot first.
        if (was.at >= was.journey.steps.length) return fromDepot(was);
        return { ...was, at: was.shown + 1, playing: true, moves: true };
      }),
    [],
  );
  const depart = useCallback(() => setState(fromDepot), []);
  const step = useCallback((by: 1 | -1) => setState((was) => ({ ...was, at: Math.min(was.journey.steps.length, Math.max(-1, was.at + by)), playing: false, moves: true })), []);
  const seek = useCallback((at: number) => setState((was) => ({ ...was, at, shown: at, playing: false, moves: false })), []);
  const settled = useCallback(
    (at: number) =>
      setState((was) => {
        if (was.at !== at) return was;
        const next = was.playing && at < was.journey.steps.length;
        return { ...was, shown: at, at: next ? at + 1 : at, playing: next, moves: true };
      }),
    [],
  );
  return useMemo(() => ({ at: now.at, shown: now.shown, playing: now.playing, moves: now.moves, last, pause, toggle, depart, step, seek, settled }), [now.at, now.shown, now.playing, now.moves, last, pause, toggle, depart, step, seek, settled]);
}
