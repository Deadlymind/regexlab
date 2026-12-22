"use client";

import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import type { Line } from "@/lib/rail/line";
import { survey } from "@/lib/rail/network";
import type { Journey } from "@/lib/rail/stepper";
import type { Span } from "@/lib/regex/ast";
import { useLocale } from "@/use-locale";
import { NetworkMap, type Sight } from "./network-map";
import s from "./track.module.css";
import { Train } from "./train";
import { useFollow } from "./use-follow";
import type { Player } from "./use-player";

/** Before the page knows its width, the style sheet picks one of these. */
const rooms = [
  { room: 1180, name: s.wide },
  { room: 640, name: s.middle },
  { room: 400, name: s.narrow },
];

function useWidth(box: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [box]);
  return width;
}

/** A line in the width that is there, with the train on it. Lines that are wider all the same can be scrolled. */
export function Track({ line, journey, text, player, sight, lit = null, onLight, onPick, size = 1, children }: { line: Line; journey: Journey; text: string; player: Player; sight: Sight; lit?: Span | null; onLight?: (span: Span | null) => void; onPick?: (span: Span) => void; size?: number; children?: ReactNode }) {
  const lang = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const scale = width !== null && width < 700 ? 0.9 : size;
  const shown = useMemo(() => {
    void lang;
    if (width === null) return rooms.map(({ room, name }) => ({ name, network: survey(line, { width: room }) }));
    return [{ name: "", network: survey(line, { width: Math.max(300, width / scale) }) }];
  }, [line, width, scale, lang]);
  const wide = width !== null && shown[0].network.width * scale > width + 1;
  useFollow(box, "[data-scrolls]", width === null ? undefined : shown[0].network, journey, text, player);
  return (
    <div className={s.map} ref={box} data-wide={wide || undefined}>
      <div className={s.scroll} data-scrolls="" tabIndex={wide ? 0 : undefined} role={wide ? "group" : undefined} aria-label={wide ? t("The pattern as a railway line") : undefined}>
        {shown.map(({ name, network }) => (
          <div key={name} className={name}>
            <NetworkMap line={line} network={network} sight={sight} lit={lit} onLight={onLight} onPick={onPick} scale={scale} bleed={!wide} className={s.svg}>
              <Train network={network} journey={journey} text={text} player={player} speed={journey.steps.length > 400 ? 2.5 : 1} />
            </NetworkMap>
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}
