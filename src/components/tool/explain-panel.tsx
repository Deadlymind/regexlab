"use client";

import { useEffect, useMemo, useRef } from "react";
import { flattenExplain, type ExplainItem, type ExplainKind } from "@/lib/regex/explain";
import { FLAGS } from "@/lib/regex/flags";
import { cn } from "@/lib/utils";
import { groupColor } from "./pattern-code";
import { lab, useLab } from "./store";

const KIND_CLASS: Record<ExplainKind, string> = {
  literal: "",
  set: "tok-set",
  class: "tok-class",
  anchor: "tok-anchor",
  group: "tok-group",
  lookaround: "tok-quantifier",
  alternative: "tok-alternation",
  backref: "tok-backref",
  empty: "",
};

/** The pattern explained token by token. Pointing at a line marks its part of the pattern, and the other way round. */
export function ExplainPanel({ items }: { items: ExplainItem[] }) {
  const flags = useLab((s) => s.history.present.flags);
  const hover = useLab((s) => s.hover);
  const rows = useMemo(() => flattenExplain(items), [items]);
  const list = useRef<HTMLUListElement>(null);
  const fromHere = useRef(false);

  const activeKey = hover ? (rows.find((r) => r.item.start === hover.start && r.item.end === hover.end)?.item.key ?? null) : null;

  // When the hover comes from the pattern or the diagram, bring the matching line into view.
  useEffect(() => {
    if (activeKey === null || fromHere.current) return;
    list.current?.querySelector(`[data-key="${CSS.escape(activeKey)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);

  const enter = (item: ExplainItem) => {
    fromHere.current = true;
    lab.setHover(item);
  };
  const leave = () => {
    fromHere.current = false;
    lab.setHover(null);
  };

  return (
    <div>
      <ul ref={list} className="space-y-0.5">
        {rows.map(({ item, depth }) => (
          <li
            key={item.key}
            data-key={item.key}
            tabIndex={0}
            onMouseEnter={() => enter(item)}
            onMouseLeave={leave}
            onFocus={() => enter(item)}
            onBlur={leave}
            style={{ marginInlineStart: `${Math.min(depth, 8) * 0.9}rem` }}
            className={cn(
              "rounded-md border border-transparent px-2 py-1.5 text-[13px] leading-snug outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              depth > 0 && "border-s-border rounded-s-none",
              activeKey === item.key && "bg-brand-soft/70",
            )}
          >
            {item.source !== "" && (
              <code
                className={cn("mr-2 rounded bg-muted px-1 py-0.5 font-mono text-xs break-all", KIND_CLASS[item.kind])}
                data-g={item.group}
                style={item.group !== undefined ? groupColor(item.group) : undefined}
              >
                {item.source.length > 48 ? `${item.source.slice(0, 47)}…` : item.source}
              </code>
            )}
            <span translate="no">{item.text}</span>
            {item.note && <span className="mt-0.5 block text-xs text-muted-foreground">{item.note}</span>}
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t pt-3">
        <h3 className="font-sans text-xs font-medium tracking-wide text-muted-foreground uppercase">Flags</h3>
        {flags === "" ? (
          <p className="mt-1.5 text-[13px] text-muted-foreground">None: the search stops at the first match and is case-sensitive.</p>
        ) : (
          <ul className="mt-1.5 space-y-1 text-[13px]">
            {FLAGS.filter((f) => flags.includes(f.flag)).map((f) => (
              <li key={f.flag}>
                <code className="mr-2 rounded bg-muted px-1 py-0.5 font-mono text-xs font-bold text-brand-ink">{f.flag}</code>
                {f.summary}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
