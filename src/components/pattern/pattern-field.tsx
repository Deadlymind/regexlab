"use client";

import { type PointerEvent, type RefObject, useMemo, useRef, useState } from "react";
import { lineOf } from "@/components/rail/network-map";
import type { Span } from "@/lib/regex/ast";
import { bracketPairAt, type Token, tokenize } from "@/lib/regex/tokenize";
import s from "./pattern.module.css";

interface Mark {
  start: number;
  end: number;
  as: "lit" | "wrong" | "pair";
}

/** A pattern in colours. Tokens are cut where something inside them has to be marked. */
function Coloured({ pattern, tokens, marks }: { pattern: string; tokens: readonly Token[]; marks: readonly Mark[] }) {
  const cuts = new Set(marks.flatMap((mark) => [mark.start, mark.end]));
  const has = (as: Mark["as"], start: number) => marks.some((mark) => mark.as === as && start >= mark.start && start < mark.end) || undefined;
  return tokens.map((token) => {
    const inner = [...cuts].filter((cut) => cut > token.start && cut < token.end).sort((a, b) => a - b);
    const edges = [token.start, ...inner, token.end];
    return edges.slice(0, -1).map((start, index) => (
      <span
        key={start}
        data-at={start}
        data-type={token.type}
        data-line={token.group === undefined ? undefined : lineOf(token.group)}
        data-lit={has("lit", start)}
        data-wrong={has("wrong", start) ?? token.unmatched}
        data-pair={has("pair", start)}
      >
        {pattern.slice(start, edges[index + 1])}
      </span>
    ));
  });
}

/** A pattern to read, in the same colours as in the field. */
export function PatternText({ pattern, flags = "", className = "" }: { pattern: string; flags?: string; className?: string }) {
  const tokens = useMemo(() => tokenize(pattern, flags), [pattern, flags]);
  return (
    <code className={`${s.coloured} ${className}`} dir="ltr" translate="no">
      <Coloured pattern={pattern} tokens={tokens} marks={[]} />
    </code>
  );
}

/** The field for a pattern: a text area whose letters are see-through, over a coloured copy of the same text. */
export function PatternField({
  value,
  flags,
  onChange,
  label,
  id,
  lit = null,
  error = null,
  onHover,
  onCaret,
  placeholder,
  describedBy,
  field,
  className = "",
}: {
  value: string;
  flags: string;
  onChange: (value: string) => void;
  label?: string;
  id?: string;
  lit?: Span | null;
  error?: { index: number; end: number } | null;
  /** Place of the character under the pointer. */
  onHover?: (at: number | null) => void;
  onCaret?: (at: number | null) => void;
  placeholder?: string;
  describedBy?: string;
  field?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}) {
  const copy = useRef<HTMLPreElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const tokens = useMemo(() => tokenize(value, flags), [value, flags]);
  const pair = caret === null ? null : bracketPairAt(tokens, caret);
  const marks: Mark[] = [];
  if (lit && lit.end > lit.start) marks.push({ start: lit.start, end: lit.end, as: "lit" });
  if (error) marks.push({ start: error.index, end: Math.max(error.end, error.index + 1), as: "wrong" });
  for (const token of pair ?? []) marks.push({ start: tokens[token].start, end: tokens[token].end, as: "pair" });

  const place = (element: HTMLTextAreaElement) => {
    const at = element.selectionStart === element.selectionEnd ? element.selectionStart : null;
    setCaret(at);
    onCaret?.(at);
  };
  const hover = (event: PointerEvent) => {
    if (!onHover || event.pointerType === "touch") return;
    const under = document.elementsFromPoint(event.clientX, event.clientY).find((one): one is HTMLElement => one instanceof HTMLElement && one.dataset.at !== undefined && Boolean(copy.current?.contains(one)));
    onHover(under ? Number(under.dataset.at) : null);
  };
  return (
    <div className={`${s.field} ${className}`} dir="ltr" translate="no">
      <pre ref={copy} aria-hidden="true" className={s.coloured}>
        <Coloured pattern={value} tokens={tokens} marks={marks} />
        {/* Something that is missing at the very end has no character of its own to mark. */}
        {error && error.index >= value.length ? <span data-wrong="">{" "}</span> : null}
        {/* In an element of its own: a browser drops a line break that comes right after <pre>. */}
        <span>{"\n"}</span>
      </pre>
      <textarea
        ref={field}
        id={id}
        aria-label={label}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        translate="no"
        value={value}
        rows={1}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        placeholder={placeholder}
        onChange={(event) => {
          // A pattern stands in one line. Pasted line breaks become what they are called in a pattern.
          onChange(event.target.value.replace(/\r?\n/g, "\\n"));
          place(event.target);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        onSelect={(event) => place(event.currentTarget)}
        onFocus={(event) => {
          // From now on the caret stands where somebody has put it.
          event.currentTarget.dataset.used = "";
        }}
        onBlur={() => {
          setCaret(null);
          onCaret?.(null);
        }}
        onPointerMove={hover}
        onPointerLeave={() => onHover?.(null)}
      />
    </div>
  );
}
