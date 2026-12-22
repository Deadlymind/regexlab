import type { Miniature } from "@/lib/rail/miniature";
import type { Point } from "@/lib/rail/network";
import { lineOf } from "./network-map";
import s from "./rail.module.css";

/**
 * A line without words. With `route` the tracks are dark until a train has come along them, as on the
 * panel of a signal box; without it the whole line has its colours.
 */
export function MiniLine({ drawing, route, red, on = true, scale = 0.6, className = "" }: { drawing: Miniature; route?: { group: number; path: string }[]; red?: Point | null; on?: boolean; scale?: number; className?: string }) {
  const { width, height, tracks, stops, gates } = drawing;
  return (
    <svg className={`${s.mini} ${className}`} viewBox={`0 0 ${width} ${height}`} width={Math.round(width * scale)} height={Math.round(height * scale)} aria-hidden="true" data-panel={route ? "" : undefined} data-on={on || undefined}>
      {tracks.map(({ group, path }) => (
        <path key={group} d={path} data-line={route ? undefined : lineOf(group)} className={s.rail} />
      ))}
      {route?.map(({ group, path }) => (
        <path key={group} d={path} data-line={lineOf(group)} className={s.set} />
      ))}
      <path d={gates} className={s.gates} />
      <path d={stops} className={s.rims} />
      <path d={stops} className={s.dots} />
      {red ? <circle cx={red[0]} cy={red[1]} r="8" className={s.red} /> : null}
    </svg>
  );
}
