"use client";

import { referenceText } from "@/lib/regex/samples";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useState, type ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import { searchCheatsheet, type CheatEntry } from "@/lib/regex/cheatsheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PatternCode } from "./pattern-code";

/** The example text with the parts the example pattern matches marked. */
function ExampleText({ example }: { example: NonNullable<CheatEntry["example"]> }) {
  const text = referenceText(example.text);
  const ranges: [number, number][] = [];
  try {
    const re = new RegExp(example.pattern, /\\p\{/.test(example.pattern) ? "gu" : "g");
    for (const m of text.matchAll(re)) {
      if (m[0] !== "") ranges.push([m.index, m.index + m[0].length]);
    }
  } catch {
    // An example the browser cannot run is shown without marks.
  }
  const out: ReactNode[] = [];
  let last = 0;
  ranges.forEach(([start, end], n) => {
    out.push(text.slice(last, start));
    out.push(
      <mark key={start} className={`hl hl-${n % 2} text-inherit`}>
        {text.slice(start, end)}
      </mark>,
    );
    last = end;
  });
  out.push(text.slice(last));
  return <span translate="no" dir="ltr" className="font-mono whitespace-pre-wrap">{out}</span>;
}

interface Props {
  /** In the tester: adds the syntax to the end of the pattern. */
  onInsert?: (syntax: string) => void;
  wide?: boolean;
}

/** A searchable reference of regular expression syntax. */
export function CheatsheetBrowser({ onInsert, wide = false }: Props) {
  useLocale();
  const [query, setQuery] = useState("");
  const sections = searchCheatsheet(query);
  const count = sections.reduce((n, s) => n + s.entries.length, 0);

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search syntax: lookahead, lazy, digit…"
          aria-label="Search the cheat sheet"
          className="h-10 ps-9"
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
        <span translate="no">{plural(count, "{count} entry", "{count} entries")}</span>
      </p>
      {count === 0 && <p translate="no" className="mt-8 break-words text-center text-sm text-muted-foreground">{t("Nothing matches “{query}”.", { query: "\u2068" + query + "\u2069" })}</p>}
      <div className={cn("mt-2", wide && "gap-x-8 lg:columns-2")}>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="mb-6 break-inside-avoid-column scroll-mt-20 pt-2">
            <h2 className="font-sans text-xs font-semibold tracking-wide text-muted-foreground uppercase">{section.title}</h2>
            <dl className="mt-2 divide-y rounded-xl border bg-card">
              {section.entries.map((entry) => (
                <div key={entry.syntax} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2.5 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                  <dt className="row-span-2">
                    <code className="font-mono text-[13px] font-semibold break-all text-brand-ink">{entry.syntax}</code>
                    {onInsert && !/\s{2}/.test(entry.syntax) && section.id !== "flags" && section.id !== "replacement" && (
                      <Button variant="ghost" size="xs" className="mt-1 -ml-1.5 flex text-muted-foreground" onClick={() => onInsert(entry.syntax)}>
                        <Plus /> Insert
                      </Button>
                    )}
                  </dt>
                  <dd className="text-sm">
                    <span className="font-medium">{entry.name}.</span> <span className="text-muted-foreground">{entry.description}</span>
                  </dd>
                  {entry.example && (
                    <dd className="col-start-2 text-[12.5px] text-muted-foreground">
                      <PatternCode pattern={entry.example.pattern} className="rounded bg-muted px-1 py-0.5 text-foreground" /> in <ExampleText example={entry.example} />
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
