"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { runRegex } from "@/lib/regex/engine";
import { explain, flattenExplain } from "@/lib/regex/explain";
import { parse } from "@/lib/regex/parser";
import { buildSegments } from "@/lib/regex/segments";
import { groupColor, PatternCode } from "@/components/tool/pattern-code";

const PATTERN = String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`;
const FLAGS = "g";
/** Re-run the real example on the translated text to keep all offsets accurate. */
export function HeroDemo() {
  useLocale();
  const text = [
    t("Released {release}, patched {patch}.", { release: "2024-02-29", patch: "2024-03-15" }),
    t("Next review: {date} (not {other}).", { date: "2025-01-07", other: "07/01/2025" }),
  ].join("\n");
  const result = runRegex({ pattern: PATTERN, flags: FLAGS, text, mode: "match", replacement: "", template: "", tests: [] });
  const matches = result.ok ? result.matches : [];
  const names = result.ok ? result.groupNames : [];
  const lines = flattenExplain(explain(parse(PATTERN, FLAGS), PATTERN, FLAGS)).filter((row) => row.depth <= 1);
  const first = matches[0];

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-xl shadow-foreground/5" aria-label="Example: a date pattern tested in RegexLab">
      <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-fail/70" />
        <span className="size-2.5 rounded-full bg-warn/70" />
        <span className="size-2.5 rounded-full bg-pass/70" />
        <span className="ml-2 font-mono text-xs text-muted-foreground">iso-date.regex</span>
        <span className="ms-auto rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium tabular"><span translate="no">{plural(matches.length, "{count} match", "{count} matches")}</span></span>
      </div>
      <div className="space-y-3 p-4">
        <div dir="ltr" className="overflow-x-auto rounded-lg border bg-background px-3 py-2 text-[13px] whitespace-nowrap">
          <span className="font-mono text-muted-foreground/60">/</span>
          <PatternCode pattern={PATTERN} flags={FLAGS} />
          <span className="font-mono text-muted-foreground/60">/</span>
          <span className="font-mono font-bold text-brand-ink">{FLAGS}</span>
        </div>
        <pre style={{ direction: "inherit" }} className="editor-layer rounded-lg border bg-background px-3 py-2 !text-[13px]">
          {buildSegments(text.length, matches).map((s) => {
            const piece = text.slice(s.start, s.end);
            if (s.match === -1) return piece;
            return (
              <span key={s.start} className={s.group === 0 ? `hl hl-${s.match % 2}` : "hl hl-g"} style={s.group === 0 ? undefined : groupColor(s.group)}>
                {piece}
              </span>
            );
          })}
        </pre>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-background p-3">
            <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Explanation</div>
            <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug">
              {lines.slice(0, 5).map(({ item, depth }) => (
                <li key={item.key} style={{ marginInlineStart: `${depth * 0.75}rem` }}>
                  <code className="mr-1.5 rounded bg-muted px-1 py-0.5 font-mono text-[11px]">{item.source.length > 16 ? `${item.source.slice(0, 15)}…` : item.source}</code>
                  <span translate="no" className="text-muted-foreground">{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
          {first && (
            <div className="rounded-lg border bg-background p-3">
              <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <bdi translate="no">{t("Match {n}", { n: 1 })}</bdi> <span dir="ltr" className="font-normal tabular">· {first.index}–{first.end}</span>
              </div>
              <div dir="ltr" className="mt-2 rounded px-1.5 py-1 font-mono text-[13px] hl-0">{first.text}</div>
              <dl className="mt-2 space-y-1">
                {first.groups.map((g, i) => (
                  <div key={i} className="flex items-baseline gap-2 text-[13px]">
                    <dt dir="ltr" className="group-chip rounded px-1.5 py-px font-mono text-[11px] font-semibold" style={groupColor(i + 1)}>
                      {i + 1} <span translate="no" className="font-normal">{names[i]}</span>
                    </dt>
                    <dd translate="no" className="font-mono">{g?.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
