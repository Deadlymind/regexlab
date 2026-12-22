"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useEffect, useRef, useState } from "react";
import type { MatchResult } from "@/lib/regex/engine";
import { Button } from "@/components/ui/button";
import { groupColor } from "./pattern-code";
import { lab, useLab } from "./store";

const PAGE = 200;
const CLIP = 300;

function Value({ text }: { text: string }) {
  if (text === "") return <span className="text-muted-foreground italic">empty string</span>;
  const shown = text.length > CLIP ? `${text.slice(0, CLIP)}…` : text;
  return <code className="font-mono text-[13px] break-all whitespace-pre-wrap">{shown}</code>;
}

interface Props {
  matches: MatchResult[];
  groupNames: (string | undefined)[];
  truncated: boolean;
}

/** Every match with its position, its text and each capture group. Pointing at a match outlines it in the text. */
export function MatchList({ matches, groupNames, truncated }: Props) {
  const lang = useLocale();
  const hoverMatch = useLab((s) => s.hoverMatch);
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const root = list.current;
    if (!root || hoverMatch === null) return;
    const el = root.querySelector<HTMLElement>(`[data-match="${hoverMatch.index}"]`);
    if (!el) return;
    el.dataset.active = "true";
    if (hoverMatch.from === "text") el.scrollIntoView({ block: "nearest" });
    return () => {
      delete el.dataset.active;
    };
  }, [hoverMatch, limit, matches]);

  if (matches.length === 0) {
    return <p className="px-1 py-6 text-center text-sm text-muted-foreground">No matches in the test text.</p>;
  }

  return (
    <div>
      <ol ref={list} className="space-y-2">
        {matches.slice(0, limit).map((m, i) => (
          <li
            key={i}
            data-match={i}
            tabIndex={0}
            onMouseEnter={() => lab.setHoverMatch(i, "list")}
            onMouseLeave={() => lab.setHoverMatch(null)}
            onFocus={() => lab.setHoverMatch(i, "list")}
            onBlur={() => lab.setHoverMatch(null)}
            className="rounded-lg border bg-background p-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 data-[active=true]:border-foreground/60 data-[active=true]:bg-brand-soft/50"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground"><bdi translate="no">{t("Match {n}", { n: i + 1 })}</bdi></span>
              <span className="tabular">index {m.index}</span>
              <span className="tabular">
                range <bdi dir="ltr">{m.index}–{m.end}</bdi>
              </span>
              <span className="tabular">
                <bdi translate="no">{plural(m.end - m.index, "{count} char", "{count} chars")}</bdi>
              </span>
            </div>
            <div className={`mt-1.5 rounded px-1.5 py-1 hl-${i % 2}`}>
              <Value text={m.text} />
            </div>
            {m.groups.length > 0 && (
              <dl className="mt-2 space-y-1">
                {m.groups.map((g, gi) => (
                  <div key={gi} className="flex items-baseline gap-2 text-[13px]">
                    <dt dir="ltr" className="group-chip min-w-0 max-w-[50%] break-all rounded px-1.5 py-px font-mono text-[11px] font-semibold" style={groupColor(gi + 1)}>
                      {gi + 1}
                      {groupNames[gi] !== undefined && <span translate="no" className="font-normal"> {groupNames[gi]}</span>}
                    </dt>
                    <dd className="min-w-0 flex-1">
                      {g === null ? (
                        <span className="text-muted-foreground italic">did not take part</span>
                      ) : (
                        <>
                          <Value text={g.text} />
                          {g.start >= 0 && (
                            <span className="ml-2 text-xs whitespace-nowrap text-muted-foreground tabular">
                              <bdi dir="ltr">{g.start}–{g.end}</bdi>
                            </span>
                          )}
                        </>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ol>
      {matches.length > limit && (
        <div className="mt-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE * 2)}>
            <span translate="no">{t("Show more ({count} hidden)", { count: matches.length - limit })}</span>
          </Button>
        </div>
      )}
      {truncated && <p className="mt-3 text-center text-xs text-muted-foreground"><span translate="no">{t("Only the first {count} matches are listed.", { count: matches.length.toLocaleString(lang) })}</span></p>}
    </div>
  );
}
