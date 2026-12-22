"use client";

import { TramFront } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lineOf } from "@/components/rail/network-map";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import type { MatchResult } from "@/lib/regex/engine";
import { useLocale } from "@/use-locale";
import { useLab, useNear } from "../lab";
import s from "./panes.module.css";

const PAGE = 100;
const CLIP = 300;

function Value({ text }: { text: string }) {
  if (!text) return <i>{t("empty")}</i>;
  return (
    <code dir="ltr" translate="no">
      {text.length > CLIP ? `${text.slice(0, CLIP)}…` : text}
    </code>
  );
}

function Match({ match, nth, names, chosen, onChoose, onWatch }: { match: MatchResult; nth: number; names: readonly (string | undefined)[]; chosen: boolean; onChoose: () => void; onWatch: () => void }) {
  const { point } = useNear();
  const { index, end, text, groups } = match;
  return (
    <li data-match={nth} data-chosen={chosen || undefined} onPointerEnter={(event) => (event.pointerType === "touch" ? undefined : point(nth, "list"))} onPointerLeave={() => point(null)}>
      <button type="button" className={s.pick} onClick={onChoose} onFocus={() => point(nth, "list")} onBlur={() => point(null)} aria-pressed={chosen} title={t("Send the train along this match")}>
        <strong>{t("Match {n}", { n: nth + 1 })}</strong>
        <span className={s.where}>
          <bdi dir="ltr">
            {index}–{end}
          </bdi>
          <span>{plural(end - index, "{count} char", "{count} chars")}</span>
        </span>
        <span className={s.value} data-line="0">
          <Value text={text} />
        </span>
      </button>
      <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare} ${s.ride}`} onClick={onWatch} aria-label={t("Send the train along match {n}", { n: nth + 1 })}>
        <TramFront size={20} aria-hidden="true" />
      </button>
      {groups.length ? (
        <dl className={s.groups}>
          {groups.map((group, at) => (
            <div key={at} data-line={lineOf(at + 1)}>
              <dt translate="no">
                <b>{at + 1}</b> {names[at] ?? ""}
              </dt>
              <dd>
                {group ? (
                  <>
                    <Value text={group.text} />
                    {group.start >= 0 ? (
                      <bdi dir="ltr" className={s.range}>
                        {group.start}–{group.end}
                      </bdi>
                    ) : null}
                  </>
                ) : (
                  <i>{t("did not take part")}</i>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}

/** Every match with its place, its text and its groups. Pointing at one marks it in the text, and the other way round. */
export function Matches({ onWatch }: { onWatch: () => void }) {
  useLocale();
  const { work, result, outcome, problem, chosen, choose } = useLab();
  const { match } = useNear();
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!match) return;
    const item = list.current?.querySelector<HTMLElement>(`[data-match="${match.index}"]`);
    if (!item) return;
    item.dataset.near = "";
    if (match.from === "text") item.scrollIntoView({ block: "nearest" });
    return () => {
      delete item.dataset.near;
    };
  }, [match, limit, result]);

  if (!work.pattern) return <p className={s.empty}>{t("Type a pattern above, or pick one from the library.")}</p>;
  if (!result) {
    return <p className={s.empty}>{problem || (outcome && "error" in outcome) ? t("Fix the error in the pattern to see its matches.") : outcome && "timeout" in outcome ? t("No matches to show: the search was stopped.") : outcome ? t("Matches cannot be looked for in this browser.") : t("Matching…")}</p>;
  }
  const { matches, total, groupNames } = result;
  if (!total) return <p className={s.empty}>{t("Nothing in the text matches.")}</p>;
  return (
    <div data-user-content="">
      <ol ref={list} className={s.matches}>
        {matches.slice(0, limit).map((one, nth) => (
          <Match
            key={nth}
            match={one}
            nth={nth}
            names={groupNames}
            chosen={nth === chosen}
            onChoose={() => choose(nth, true)}
            onWatch={() => {
              choose(nth, true);
              onWatch();
            }}
          />
        ))}
      </ol>
      {matches.length > limit ? (
        <button type="button" className={ui.button} onClick={() => setLimit((now) => now + 4 * PAGE)}>
          {t("Show more ({count} hidden)", { count: (matches.length - limit).toLocaleString(locale()) })}
        </button>
      ) : null}
      {total > matches.length ? <p className={s.note}>{t("The first {shown} of {count} matches are listed. Replace, split and list work on all of them.", { shown: matches.length.toLocaleString(locale()), count: total.toLocaleString(locale()) })}</p> : null}
    </div>
  );
}
