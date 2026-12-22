"use client";

import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { explainItemAt, type ExplainItem } from "@/lib/regex/explain";
import { bracketPairAt, tokenize } from "@/lib/regex/tokenize";
import { cn } from "@/lib/utils";
import { groupColor, tokenClass } from "./pattern-code";
import { lab, useLab } from "./store";

interface Props {
  /** Explanation of the pattern, used to describe the token under the pointer or the caret. Empty while the pattern is invalid. */
  items: ExplainItem[];
  /** Where the syntax error is, if there is one. */
  error: { index: number; end: number } | null;
}

/** The regular expression field: a textarea with a syntax-coloured copy of its text behind it. */
export function PatternEditor({ items, error }: Props) {
  const pattern = useLab((s) => s.history.present.pattern);
  const flags = useLab((s) => s.history.present.flags);
  const hover = useLab((s) => s.hover);
  const backdrop = useRef<HTMLPreElement>(null);
  const [caret, setCaret] = useState<number | null>(null);

  const tokens = useMemo(() => tokenize(pattern, flags), [pattern, flags]);
  const pair = caret === null ? null : bracketPairAt(tokens, caret);

  const chars: ReactNode[] = [];
  tokens.forEach((token, t) => {
    const base = tokenClass(token);
    const inPair = pair !== null && (pair[0] === t || pair[1] === t);
    const style = token.group !== undefined ? groupColor(token.group) : undefined;
    let i = token.start;
    while (i < token.end) {
      const size = pattern.codePointAt(i)! > 0xffff ? 2 : 1;
      const hovered = hover !== null && i >= hover.start && i < hover.end;
      const wrong = error !== null && i >= error.index && i < error.end;
      chars.push(
        <span key={i} data-i={i} data-g={token.group} style={style} className={cn(base, inPair && "tok-bracket", hovered && "tok-hover", wrong && "tok-error")}>
          {pattern.slice(i, i + size)}
        </span>,
      );
      i += size;
    }
  });
  // An error at the very end (a missing bracket, say) has no character to underline: mark the end instead.
  if (error !== null && error.index >= pattern.length) {
    chars.push(
      <span key="end" className="tok-error">
        {" "}
      </span>,
    );
  }

  const onMove = (event: MouseEvent) => {
    const el = document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((e): e is HTMLElement => e instanceof HTMLElement && e.dataset.i !== undefined && backdrop.current !== null && backdrop.current.contains(e));
    const item = el ? explainItemAt(items, Number(el.dataset.i)) : null;
    lab.setHover(item);
  };

  const hinted = hover
    ? items.length > 0
      ? findItem(items, hover.start, hover.end)
      : null
    : caret !== null && caret > 0
      ? explainItemAt(items, caret - 1)
      : null;

  return (
    <div>
      <div dir="ltr" className="flex items-start rounded-xl border bg-card shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
        <span aria-hidden="true" className="py-2.5 pr-1 pl-3.5 font-mono text-lg leading-[1.35] text-muted-foreground/60 select-none">
          /
        </span>
        <div className="relative min-w-0 flex-1">
          <pre ref={backdrop} aria-hidden="true" className="editor-layer min-h-[2.9rem] py-3 text-[15px]!">
            {chars}
            {"\n"}
          </pre>
          <textarea dir="ltr"
            id="pattern"
            aria-label="Regular expression"
            aria-describedby="pattern-hint"
            aria-invalid={error !== null}
            className="editor-layer py-3 text-[15px]!"
            value={pattern}
            rows={1}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            placeholder="Type a regular expression"
            onChange={(e) => {
              lab.edit({ pattern: e.target.value.replace(/\r?\n/g, "\\n") }, "pattern");
              setCaret(e.target.selectionStart === e.target.selectionEnd ? e.target.selectionStart : null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            onSelect={(e) => {
              const t = e.currentTarget;
              setCaret(t.selectionStart === t.selectionEnd ? t.selectionStart : null);
            }}
            onBlur={() => setCaret(null)}
            onMouseMove={onMove}
            onMouseLeave={() => lab.setHover(null)}
          />
        </div>
        <span aria-hidden="true" className="py-2.5 pr-3.5 pl-1 font-mono text-lg leading-[1.35] select-none">
          <span className="text-muted-foreground/60">/</span>
          <span className="text-brand-ink">{flags}</span>
        </span>
      </div>
      <p id="pattern-hint" className="mt-1.5 min-h-5 break-words px-1 text-[13px] text-muted-foreground" aria-live="off">
        {hinted ? (
          <>
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{clip(hinted.source)}</code> <span translate="no">{hinted.text}</span>
          </>
        ) : (
          <span className="opacity-80">Point at any part of the pattern, or move the caret through it, to see what it does.</span>
        )}
      </p>
    </div>
  );
}

function clip(text: string): string {
  return text.length > 28 ? `${text.slice(0, 27)}…` : text;
}

/** The explanation line with exactly this span, searching the whole tree. */
function findItem(items: ExplainItem[], start: number, end: number): ExplainItem | null {
  for (const item of items) {
    if (item.start === start && item.end === end) return item;
    if (start >= item.start && end <= item.end) {
      const inner = findItem(item.children, start, end);
      if (inner) return inner;
    }
  }
  return null;
}
