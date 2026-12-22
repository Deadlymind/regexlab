"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import page from "@/components/pages/page.module.css";
import { PatternText } from "@/components/pattern/pattern-field";
import { MiniLine } from "@/components/rail/mini-line";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { copy } from "@/kit";
import { buildLine } from "@/lib/rail/line";
import { miniature, type Miniature, surveyMiniature } from "@/lib/rail/miniature";
import { LIBRARY, type LibraryEntry, searchLibrary } from "@/lib/regex/library";
import { tryParse } from "@/lib/regex/parser";
import { useLocale } from "@/use-locale";
import s from "./library.module.css";

const slug = (category: string) => category.toLowerCase().replaceAll(" ", "-");

/** The line of an entry, once in one piece and once for narrow places. */
const drawn = new Map<string, Miniature[]>();
function drawingsOf(entry: LibraryEntry): Miniature[] {
  const known = drawn.get(entry.id);
  if (known) return known;
  const parsed = tryParse(entry.pattern, entry.flags);
  if (!parsed.ok) return [];
  const line = buildLine(parsed.ast, entry.pattern, entry.flags);
  const made = [1000, 540].map((width) => miniature(surveyMiniature(line, width)));
  drawn.set(entry.id, made);
  return made;
}

function Entry({ entry, onPick }: { entry: LibraryEntry; onPick?: (entry: LibraryEntry) => void }) {
  const [wide, narrow] = drawingsOf(entry);
  const literal = `/${entry.pattern}/${entry.flags}`;
  return (
    <li className={s.entry} data-in={onPick ? "tester" : undefined}>
      <div className={s.about}>
        <h3>{entry.title}</h3>
        <p>{entry.summary}</p>
        {entry.mode && entry.mode !== "match" ? <p className={s.mode} translate="no">{t(entry.mode === "replace" ? "Opens in replace mode." : entry.mode === "list" ? "Opens in list mode." : "Opens in split mode.")}</p> : null}
      </div>
      <div className={s.line}>
        {wide ? (
          <>
            <MiniLine drawing={wide} scale={0.62} className={s.wide} />
            <MiniLine drawing={narrow} scale={0.62} className={s.narrow} />
          </>
        ) : null}
        <p className={s.pattern} dir="ltr">
          <PatternText pattern={entry.pattern} flags={entry.flags} />
          {entry.flags ? (
            <span className={s.flags} translate="no">
              {entry.flags}
            </span>
          ) : null}
        </p>
        <details>
          <summary>How it works</summary>
          <p>{entry.explanation}</p>
          <p translate="no">{t("Comes with {yes} “must match” and {no} “must not match” tests.", { yes: entry.tests.match.length, no: entry.tests.none.length })}</p>
        </details>
        <div className={s.actions}>
          {onPick ? (
            <button type="button" className={`${ui.button} ${ui.main}`} onClick={() => onPick(entry)}>
              Load into the tester
            </button>
          ) : (
            <Link href={`/tester/?example=${entry.id}`} className={`${ui.button} ${ui.main}`}>
              Open in the tester
            </Link>
          )}
          <button type="button" className={ui.button} onClick={() => void copy(literal, t("Copied the pattern"))}>
            Copy
          </button>
        </div>
      </div>
    </li>
  );
}

/** All patterns of the library. In the tester an entry is loaded in place, on its own page it links there. */
export function LibraryList({ onPick }: { onPick?: (entry: LibraryEntry) => void }) {
  const lang = useLocale();
  const [query, setQuery] = useState("");
  const entries = useMemo(() => {
    void lang;
    return searchLibrary(query);
  }, [query, lang]);
  const categories = [...new Set(entries.map((entry) => entry.category))];
  const every = [...new Set(LIBRARY.map((entry) => entry.category))];
  const id = onPick ? "dialog-" : "";
  const list = (
    <div>
      <label className={page.search}>
        <Search size={20} aria-hidden="true" />
        <input type="search" className={ui.field} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search patterns: email, date, trim…" aria-label="Search the pattern library" data-search-field="" />
      </label>
      <p className={page.sum} role="status" translate="no">
        {plural(entries.length, "{count} pattern", "{count} patterns")}
      </p>
      {entries.length ? null : (
        <p className={page.none} translate="no">
          {t("No pattern matches “{query}”.", { query: `\u2068${query}\u2069` })}
        </p>
      )}
      {categories.map((category) => (
        <section key={category} id={id + slug(category)} className={page.part} aria-labelledby={`${id}${slug(category)}-title`}>
          <h2 id={`${id}${slug(category)}-title`}>{category}</h2>
          <ul>
            {entries
              .filter((entry) => entry.category === category)
              .map((entry) => (
                <Entry key={entry.id} entry={entry} onPick={onPick} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
  if (onPick) return list;
  return (
    <div className={`${page.guide} wrap`}>
      <nav className={page.strip} aria-label={t("Categories")}>
        <ol>
          {every.map((category) => (
            <li key={category}>
              <a href={`#${slug(category)}`} onClick={() => setQuery("")}>
                {category}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {list}
    </div>
  );
}
