"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { searchLibrary, type LibraryEntry } from "@/lib/regex/library";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PatternCode } from "./pattern-code";

interface Props {
  /** In the tester: load the entry in place. Without it each entry links to the tester page. */
  onPick?: (entry: LibraryEntry) => void;
  /** Wider cards in two columns, for the library page. */
  wide?: boolean;
}

/** The searchable library of common patterns, each with an explanation, sample text and tests. */
export function LibraryBrowser({ onPick, wide = false }: Props) {
  useLocale();
  const [query, setQuery] = useState("");
  const entries = searchLibrary(query);
  const categories = [...new Set(entries.map((e) => e.category))];

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search patterns: email, date, trim…"
          aria-label="Search the pattern library"
          className="h-10 ps-9"
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
        <span translate="no">{plural(entries.length, "{count} pattern", "{count} patterns")}</span>
      </p>
      {entries.length === 0 && <p translate="no" className="mt-8 break-words text-center text-sm text-muted-foreground">{t("No pattern matches “{query}”.", { query: "\u2068" + query + "\u2069" })}</p>}
      {categories.map((category) => (
        <section key={category} className="mt-6">
          <h2 className="font-sans text-xs font-semibold tracking-wide text-muted-foreground uppercase">{category}</h2>
          <ul className={cn("mt-2 grid grid-cols-1 gap-3", wide && "lg:grid-cols-2")}>
            {entries
              .filter((e) => e.category === category)
              .map((entry) => (
                <li key={entry.id} className="flex flex-col rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-sans text-[15px] font-semibold">{entry.title}</h3>
                    {entry.mode && entry.mode !== "match" && (
                      <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-foreground"><span translate="no">{t(`${entry.mode} mode`)}</span></span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{entry.summary}</p>
                  <div dir="ltr" className="mt-3 rounded-lg bg-muted/60 px-2.5 py-2 text-[12.5px] leading-relaxed">
                    <span className="text-muted-foreground/70 select-none">/</span>
                    <PatternCode pattern={entry.pattern} flags={entry.flags} />
                    <span className="text-muted-foreground/70 select-none">/</span>
                    <span className="font-mono text-brand-ink">{entry.flags}</span>
                  </div>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer rounded text-[13px] font-medium outline-none select-none hover:text-brand-ink focus-visible:ring-3 focus-visible:ring-ring/40">
                      How it works
                    </summary>
                    <p className="mt-2 leading-relaxed text-muted-foreground">{entry.explanation}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      <span translate="no">{t("Comes with {yes} “must match” and {no} “must not match” tests.", { yes: entry.tests.match.length, no: entry.tests.none.length })}</span>
                    </p>
                  </details>
                  <div className="mt-auto pt-3">
                    {onPick ? (
                      <Button size="sm" variant="outline" onClick={() => onPick(entry)}>
                        Load into the tester <ArrowRight />
                      </Button>
                    ) : (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/tester/?example=${entry.id}`}>
                          Open in the tester <ArrowRight />
                        </Link>
                      </Button>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
