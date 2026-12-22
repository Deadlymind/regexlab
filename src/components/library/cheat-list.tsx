"use client";

import { Search } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import page from "@/components/pages/page.module.css";
import { PatternText } from "@/components/pattern/pattern-field";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { CHEATSHEET, type CheatEntry, searchCheatsheet } from "@/lib/regex/cheatsheet";
import { referenceText } from "@/lib/regex/samples";
import { useLocale } from "@/use-locale";
import s from "./library.module.css";

/** The example text, with the parts marked that the example finds. */
function Found({ example }: { example: NonNullable<CheatEntry["example"]> }) {
  const text = referenceText(example.text);
  const parts: ReactNode[] = [];
  let last = 0;
  // These patterns are part of the page and short: the browser may run them right here.
  for (const match of text.matchAll(new RegExp(example.pattern, /\\p\{/.test(example.pattern) ? "gu" : "g"))) {
    if (!match[0]) continue;
    parts.push(text.slice(last, match.index), <mark key={match.index}>{match[0]}</mark>);
    last = match.index + match[0].length;
  }
  return (
    <span translate="no" dir="ltr">
      {parts}
      {text.slice(last)}
    </span>
  );
}

/** Some entries are lists of signs, flags or parts of a replacement: those do not belong into a pattern. */
const fits = (section: string, syntax: string) => !/\s{2}/.test(syntax) && section !== "flags" && section !== "replacement";

/** All syntax, to look up. In the tester each entry can be put into the pattern. */
export function CheatList({ onInsert }: { onInsert?: (syntax: string) => void }) {
  const lang = useLocale();
  const [query, setQuery] = useState("");
  const sections = useMemo(() => {
    void lang;
    return searchCheatsheet(query);
  }, [query, lang]);
  const count = sections.reduce((sum, section) => sum + section.entries.length, 0);
  const id = onInsert ? "dialog-" : "";
  const list = (
    <div>
      <label className={page.search}>
        <Search size={20} aria-hidden="true" />
        <input type="search" className={ui.field} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search syntax: lookahead, lazy, digit…" aria-label="Search the cheat sheet" data-search-field="" />
      </label>
      <p className={page.sum} role="status" translate="no">
        {plural(count, "{count} entry", "{count} entries")}
      </p>
      {count ? null : (
        <p className={page.none} translate="no">
          {t("Nothing matches “{query}”.", { query: `\u2068${query}\u2069` })}
        </p>
      )}
      {sections.map((section) => (
        <section key={section.id} id={id + section.id} className={page.part} aria-labelledby={`${id}${section.id}-title`}>
          <h2 id={`${id}${section.id}-title`}>{section.title}</h2>
          <dl className={s.rows}>
            {section.entries.map((entry) => (
              <div key={entry.syntax}>
                <dt>
                  <code className={s.plate} dir="ltr">
                    {entry.syntax}
                  </code>
                  {onInsert && fits(section.id, entry.syntax) ? (
                    <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => onInsert(entry.syntax)} aria-label={t("Insert {syntax}", { syntax: entry.syntax })}>
                      Insert
                    </button>
                  ) : null}
                </dt>
                <dd>
                  <strong>{entry.name}</strong>
                  <p>{entry.description}</p>
                </dd>
                {entry.example ? (
                  <dd className={s.example}>
                    <PatternText pattern={entry.example.pattern} />
                    <Found example={entry.example} />
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
  if (onInsert) return list;
  return (
    <div className={`${page.guide} wrap`}>
      <nav className={page.strip} aria-label={t("Sections")}>
        <ol>
          {CHEATSHEET.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} onClick={() => setQuery("")}>
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {list}
    </div>
  );
}
