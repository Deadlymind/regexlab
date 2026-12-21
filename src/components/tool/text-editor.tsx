"use client";

import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import type { MatchResult } from "@/lib/regex/engine";
import { buildSegments } from "@/lib/regex/segments";
import { groupColor } from "./pattern-code";
import { lab, useLab } from "./store";

/** Above this many characters the coloured copy would slow typing down, so the text is shown without highlights. */
const HIGHLIGHT_LIMIT = 400_000;

/** The test text: a textarea with a copy of its text behind it in which every match and capture group is coloured. */
export function TextEditor({ matches }: { matches: MatchResult[] }) {
  const text = useLab((s) => s.history.present.text);
  const hoverMatch = useLab((s) => s.hoverMatch);
  const backdrop = useRef<HTMLPreElement>(null);
  const tooLong = text.length > HIGHLIGHT_LIMIT;

  const content = useMemo(() => {
    // One plain text node still gives the box its height, so long text stays scrollable.
    if (tooLong) return text;
    return buildSegments(text.length, matches).map((s) => {
      const piece = text.slice(s.start, s.end);
      if (s.match === -1) return piece;
      if (s.end === s.start) return <span key={`${s.match}e`} data-m={s.match} className="hl-empty" />;
      return s.group === 0 ? (
        <span key={s.start} data-m={s.match} className={`hl hl-${s.match % 2}`}>
          {piece}
        </span>
      ) : (
        <span key={s.start} data-m={s.match} className="hl hl-g" style={groupColor(s.group)}>
          {piece}
        </span>
      );
    });
  }, [text, matches, tooLong]);

  // The outline of the hovered match is applied directly to the DOM: re-rendering thousands of spans on every pointer move would be slow.
  useEffect(() => {
    const root = backdrop.current;
    if (!root || hoverMatch === null) return;
    const spans = root.querySelectorAll<HTMLElement>(`[data-m="${hoverMatch.index}"]`);
    spans.forEach((el) => el.classList.add("hl-active"));
    if (hoverMatch.from === "list") spans[0]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return () => spans.forEach((el) => el.classList.remove("hl-active"));
  }, [hoverMatch, content]);

  const onMove = (event: MouseEvent) => {
    const el = document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((e): e is HTMLElement => e instanceof HTMLElement && e.dataset.m !== undefined && backdrop.current !== null && backdrop.current.contains(e));
    lab.setHoverMatch(el ? Number(el.dataset.m) : null, "text");
  };

  return (
    <div className="max-h-[30rem] overflow-auto rounded-lg border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
      <div className="relative min-h-44">
        <pre ref={backdrop} aria-hidden="true" className="editor-layer min-h-44 p-3">
          {content}
          {"\n"}
        </pre>
        <textarea dir="ltr"
          id="test-text"
          aria-label="Test text"
          className="editor-layer p-3"
          value={text}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Paste or type the text to search"
          onChange={(e) => lab.edit({ text: e.target.value }, "text")}
          onMouseMove={tooLong ? undefined : onMove}
          onMouseLeave={() => lab.setHoverMatch(null)}
        />
      </div>
    </div>
  );
}
