"use client";

import { type RefObject, useEffect, useRef } from "react";
import type { Scene } from "@/lib/rail/trip";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import s from "./rail.module.css";

type State = "gone" | "aboard" | "fits" | "miss" | "match" | undefined;

function stateOf(scene: Scene, at: number): State {
  if (scene.state === "ready") return undefined;
  if (scene.state === "arrived") return at >= scene.from && at < scene.to ? "match" : at < scene.from ? "gone" : undefined;
  if (scene.asked && at >= scene.asked[0] && at < scene.asked[1]) return scene.fits ? "fits" : "miss";
  if (at < scene.from) return "gone";
  return at < scene.to ? "aboard" : undefined;
}

/**
 * The text, one tile for each character. With `onText` it is a field at the same time: the letters
 * of the field are see-through and lie exactly over the tiles.
 */
export function Platform({ text, scene, onText, start = 0, field }: { text: string; scene: Scene; onText?: (text: string) => void; /** Place of the first character, when this is a piece of a longer text. */ start?: number; field?: RefObject<HTMLInputElement | null> }) {
  useLocale();
  const strip = useRef<HTMLDivElement>(null);
  const focus = scene.asked?.[0] ?? scene.to;

  // The place where the train is stays in sight, also when the platform is only now shown or gets another width.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const keep = () => {
      const tile = box.querySelector<HTMLElement>(`[data-at="${Math.max(start, focus)}"]`) ?? [...box.querySelectorAll<HTMLElement>("[data-at]")].at(-1);
      if (!tile || box.scrollWidth <= box.clientWidth) return;
      const room = tile.offsetWidth * 3;
      if (tile.offsetLeft < box.scrollLeft + room) box.scrollLeft = Math.max(0, tile.offsetLeft - room);
      else if (tile.offsetLeft + tile.offsetWidth > box.scrollLeft + box.clientWidth - room) box.scrollLeft = tile.offsetLeft + tile.offsetWidth - box.clientWidth + room;
    };
    keep();
    const watch = new ResizeObserver(keep);
    watch.observe(box);
    return () => watch.disconnect();
  }, [focus, start]);

  let at = start;
  return (
    <div className={s.strip} ref={strip} data-user-content="" {...(onText ? {} : { tabIndex: 0, role: "group", "aria-label": t("The text on the platform") })}>
      <div className={s.tiles} translate="no">
        {onText ? null : <span className="sr">{text}</span>}
        {[...text].map((char) => {
          const place = at;
          at += char.length;
          const state = stateOf(scene, place);
          const looked = scene.scouting && scene.asked !== null && place >= scene.asked[0] && place < scene.asked[1];
          return (
            <span key={place} className={s.tile} data-at={place} data-state={state} data-look={looked || undefined} data-as={char === " " ? "space" : undefined} aria-hidden="true">
              {char === " " ? "␣" : char === "\n" ? "↵" : char === "\t" ? "⇥" : char}
            </span>
          );
        })}
        {!text && !onText ? <span className={s.nothing}>{t("The text is empty.")}</span> : null}
        {onText ? <input ref={field} className={s.type} translate="no" value={text} onChange={(event) => onText(event.target.value)} aria-label={t("Text on the platform")} maxLength={200} spellCheck={false} autoComplete="off" autoCapitalize="off" autoCorrect="off" /> : null}
      </div>
    </div>
  );
}
