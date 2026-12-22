"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { MiniLine } from "@/components/rail/mini-line";
import ui from "@/components/ui/ui.module.css";
import { plural, t } from "@/i18n";
import { type Departure, departures, type Panel, tryAll } from "@/lib/rail/board";
import { useLocale } from "@/use-locale";
import s from "./signal-box.module.css";

const picks = ["ada@example.com", "2026-12-24", "#ff8800", "photo-2026.jpg", "09:45", "1.4.0-beta.2"];
/** As many lines as a phone shows before it is asked for more. */
const few = 7;

/** Common patterns on one panel. The lines that take the text light up, the others show how far it came. */
export function SignalBox({ first, text: start }: { first: Panel[]; text: string }) {
  useLocale();
  const [text, setText] = useState(start);
  const [panels, setPanels] = useState(first);
  const [all, setAll] = useState(false);
  const lines = useRef<Departure[] | null>(null);
  const change = (next: string) => {
    lines.current ??= departures(first.map((panel) => panel.id));
    setText(next);
    setPanels(tryAll(lines.current, next));
  };
  const lit = panels.filter((panel) => panel.takes === "all" || panel.takes === "part").length;
  return (
    <section className={s.box} aria-labelledby="signal-box" data-dark="">
      <div className="wrap">
        <div className={s.top}>
          <h2 id="signal-box">Which patterns take your text?</h2>
          <p>These lines come from the library. Type something: where a line lights up all the way, the pattern matches. A red stop shows how far the others got.</p>
          <div className={s.ask}>
            <label htmlFor="panel-text">Your text</label>
            <input id="panel-text" className={s.field} value={text} onChange={(event) => change(event.target.value)} maxLength={300} spellCheck={false} autoComplete="off" autoCapitalize="off" autoCorrect="off" translate="no" dir="auto" />
          </div>
          <div className={s.picks} data-user-content="">
            {picks.map((pick) => (
              <button key={pick} type="button" onClick={() => change(pick)} aria-pressed={text === pick} translate="no">
                {pick}
              </button>
            ))}
          </div>
        </div>
        <p className={s.sum} role="status" data-user-content="">
          {lit ? plural(lit, "{count} of {all} lines takes it", "{count} of {all} lines take it", { all: panels.length }) : t("None of these {all} lines takes it", { all: panels.length })}
        </p>
        <ul className={s.panel} data-all={all || undefined}>
          {panels.map((panel, index) => {
            const on = panel.takes === "all" || panel.takes === "part";
            return (
              <li key={panel.id} data-on={on || undefined} data-late={index >= few || undefined}>
                <Link href={`/tester/?example=${panel.id}`}>
                  <strong>{panel.title}</strong>
                  <span className={s.word} data-user-content="">
                    {panel.takes === "all" ? t("takes all of it") : panel.takes === "part" ? (panel.match ? t("takes “{part}”", { part: panel.match }) : t("finds a place in it")) : null}
                  </span>
                  {panel.views.map((view, nth) => (
                    <span key={nth} className={panel.views.length > 1 ? (nth ? s.short : s.long) : s.view}>
                      <MiniLine drawing={view.drawing} route={view.route} red={view.red} on={on} />
                    </span>
                  ))}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className={s.end}>
          {all ? null : (
            <button type="button" className={`${ui.button} ${s.more}`} onClick={() => setAll(true)}>
              {t("Show all {count} lines", { count: panels.length })}
            </button>
          )}
          <Link href="/library/" className={ui.button}>
            Open the library
          </Link>
        </div>
      </div>
    </section>
  );
}
