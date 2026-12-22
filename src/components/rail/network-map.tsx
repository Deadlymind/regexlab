"use client";

import { type CSSProperties, memo, type PointerEvent, type ReactNode } from "react";
import type { Span } from "@/lib/regex/ast";
import type { Line } from "@/lib/rail/line";
import type { Area, Network, Plate } from "@/lib/rail/network";
import { t } from "@/i18n";
import s from "./rail.module.css";

/** Capture groups take the colours of the lines in turn; 0 is the main line. */
export const lineOf = (group: number): number => (group ? ((group - 1) % 5) + 1 : 0);

const join = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(" ");

/** What one step of a journey changes in the drawing. */
export interface Sight {
  /** The stop where the train or its scout is, which of its characters, and how it went. */
  at: number;
  mark: number;
  fits: boolean;
  /** Tries at each piece so far. */
  heat: readonly number[];
  end: "arrived" | "stopped" | null;
}

/** How warm a stop is, from 0 to 4, on a scale that makes ten tries and ten thousand both visible. */
function warmth(tries: number, most: number): number {
  if (tries < 2 || most < 4) return 0;
  return Math.max(1, Math.round((4 * Math.log(tries)) / Math.log(most)));
}

const Ground = memo(function Ground({ network, bleed }: { network: Network; bleed: boolean }) {
  const { start, end } = network;
  return (
    <>
      <polyline data-line="0" className={s.track} points={join([[bleed ? -4000 : start[0] - 200, start[1]], [start[0] + 24, start[1]]])} />
      {[...network.tracks.values()].map((track) => (
        <polyline key={track.id} data-line={lineOf(track.group)} data-kind={track.kind} className={s.track} points={join(track.points)} />
      ))}
      {bleed ? <polyline data-line="0" className={s.track} points={join([end, [end[0] + 4000, end[1]]])} /> : null}
      {network.captions.map((caption) => (
        <text key={caption.piece} className={s.caption} x={caption.x} y={caption.y} textAnchor="middle">
          {caption.text}
        </text>
      ))}
    </>
  );
});

function AreaView({ area, lit, spot }: { area: Area; lit: boolean; spot: object }) {
  return (
    <g data-line={lineOf(area.group)} data-lit={lit || undefined} className={area.kind === "lookout" ? s.lookout : s.area} {...spot}>
      <rect x={area.left} y={area.top} width={area.width} height={area.height} rx="3" />
      <text x={area.left + 9} y={area.top + 17}>
        {area.name}
      </text>
      {area.gate ? <path className={s.wire} d={`M${area.gate[0]} ${area.top + area.height}V${area.gate[1] - 13}`} /> : null}
    </g>
  );
}

function PlateView({ plate, state, mark, heat, warm, lit, litCells, spot }: { plate: Plate; state: "fit" | "miss" | undefined; mark: number; heat: number; warm: number; lit: boolean; litCells: readonly boolean[] | null; spot: object }) {
  const { x, y, left, top, width, height, cells, words, takes } = plate;
  return (
    <g className={takes ? s.plate : s.gate} data-state={state} data-warm={warm || undefined} data-lit={lit || undefined} {...spot}>
      <rect className={s.face} x={left} y={top} width={width} height={height} rx="3" />
      {cells
        ? cells.map((cell, index) => (
            <g key={index} data-on={(state && index === mark) || undefined} data-lit={litCells?.[index] || undefined}>
              <rect className={s.cell} x={cell.x - 6.5} y={top + 3.5} width={13} height={height - 7} rx="1.5" />
              <text x={cell.x} y={top + height / 2 + 6} textAnchor="middle" className={[...cell.text].length > 1 ? s.word : s.sign}>
                {cell.text}
              </text>
            </g>
          ))
        : words.map((word, index) => (
            <text key={index} x={x} y={top + 21 + index * 18} textAnchor="middle" className={s.word}>
              {word}
            </text>
          ))}
      {takes ? <circle className={s.stop} cx={x} cy={y} r="6.5" /> : <rect className={s.bar} x={x - 3} y={y - 12} width="6" height="24" rx="1" />}
      {heat > 0 ? (
        <text className={s.heat} x={x} y={y + 22} textAnchor="middle">
          {heat > 9999 ? `${Math.round(heat / 1000)}k` : heat}
        </text>
      ) : null}
    </g>
  );
}

/**
 * A pattern drawn as a railway line. Everything on it knows its place in the pattern, so pointing at a
 * stop can light up the same part elsewhere, and the other way round.
 */
export function NetworkMap({
  line,
  network,
  sight = null,
  lit = null,
  onLight,
  onPick,
  scale = 1,
  bleed = false,
  className = "",
  children,
}: {
  line: Line;
  network: Network;
  sight?: Sight | null;
  /** A part of the pattern to light up. */
  lit?: Span | null;
  onLight?: (span: Span | null) => void;
  onPick?: (span: Span) => void;
  scale?: number;
  /** Lets the line run in from the side of the page and out again. */
  bleed?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const most = sight ? Math.max(...sight.heat, 0) : 0;
  const inside = (span: Span) => lit !== null && span.start >= lit.start && span.end <= lit.end;
  /** The smallest piece around a part that is no piece of its own, such as one character of a word. */
  const around = (span: Span) => lit !== null && lit.end > lit.start && span.start <= lit.start && span.end >= lit.end;
  const spot = (piece: number) => {
    if (!onLight && !onPick) return {};
    const { start, end } = line.pieces[piece];
    return {
      "data-span": "",
      onPointerEnter: (event: PointerEvent) => (event.pointerType === "touch" ? undefined : onLight?.({ start, end })),
      onPointerLeave: () => onLight?.(null),
      onClick: () => onPick?.({ start, end }),
    };
  };
  const [endX, endY] = network.end;
  return (
    <svg
      className={`${s.map} ${className}`}
      viewBox={`0 0 ${network.width} ${network.height}`}
      width={network.width * scale}
      height={network.height * scale}
      style={{ "--w": network.width } as CSSProperties}
      role="img"
      aria-label={t("The pattern as a railway line")}
      data-bleed={bleed || undefined}
      data-picks={onPick ? "" : undefined}
    >
      {network.areas.map((area) => (
        <AreaView key={area.piece} area={area} lit={inside(line.pieces[area.piece])} spot={spot(area.piece)} />
      ))}
      <Ground network={network} bleed={bleed} />
      {network.plates.map((plate) => {
        const piece = line.pieces[plate.piece];
        const marks = piece.type === "stop" ? piece.marks : null;
        const here = sight !== null && sight.at === plate.piece;
        const whole = inside(piece);
        return (
          <PlateView
            key={plate.piece}
            plate={plate}
            state={here ? (sight.fits ? "fit" : "miss") : undefined}
            mark={here ? sight.mark : -1}
            heat={sight?.heat[plate.piece] ?? 0}
            warm={warmth(sight?.heat[plate.piece] ?? 0, most)}
            lit={whole || (!plate.cells && around(piece))}
            litCells={plate.cells && marks && !whole && lit ? marks.map((mark) => inside(mark) || around(mark)) : null}
            spot={spot(plate.piece)}
          />
        );
      })}
      <g className={s.signal} data-state={sight?.end ?? undefined}>
        <path d={`M${endX - 4} ${endY - 6}V${endY - 26}`} />
        <rect x={endX - 13} y={endY - 48} width="18" height="24" rx="3" />
        <circle cx={endX - 4} cy={endY - 36} r="5.5" />
      </g>
      {children}
    </svg>
  );
}
