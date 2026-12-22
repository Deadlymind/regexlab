"use client";

import { useEffect, useMemo, useRef } from "react";
import { lineOf } from "@/components/rail/network-map";
import { t } from "@/i18n";
import { flattenExplain, type ExplainItem } from "@/lib/regex/explain";
import { FLAGS } from "@/lib/regex/flags";
import { useLocale } from "@/use-locale";
import { useLab, useLit } from "../lab";
import s from "./panes.module.css";

const clip = (text: string) => (text.length > 48 ? `${text.slice(0, 47)}…` : text);

/** The pattern in words, part by part. Pointing at a line lights up its part of the pattern and of the drawing. */
export function Explanation() {
  useLocale();
  const { work, items, problem } = useLab();
  const { span, light, pin } = useLit();
  const rows = useMemo(() => flattenExplain(items), [items]);
  const list = useRef<HTMLUListElement>(null);
  const inside = useRef(false);
  const lit = span ? (rows.find(({ item }) => item.start === span.start && item.end === span.end)?.item.key ?? null) : null;

  // When something else lights a part up, its line comes into view.
  useEffect(() => {
    if (lit === null || inside.current) return;
    list.current?.querySelector(`[data-key="${CSS.escape(lit)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [lit]);
  const enter = (item: ExplainItem) => {
    inside.current = true;
    light(item.source ? item : null);
  };
  const leave = () => {
    inside.current = false;
    light(null);
  };

  if (!work.pattern) return <p className={s.empty}>{t("Type a pattern to see what each part of it does.")}</p>;
  if (problem) return <p className={s.empty}>{t("Fix the error in the pattern to see its explanation.")}</p>;
  const flags = FLAGS.filter((one) => work.flags.includes(one.flag));
  return (
    <div data-user-content="">
      <ul ref={list} className={s.lines}>
        {rows.map(({ item, depth }) => (
          <li key={item.key} data-key={item.key} data-depth={Math.min(depth, 8) || undefined} style={{ marginInlineStart: `${Math.min(depth, 8) * 1.1}rem` }}>
            <button type="button" aria-pressed={lit === item.key} onPointerEnter={(event) => (event.pointerType === "touch" ? undefined : enter(item))} onPointerLeave={leave} onFocus={() => enter(item)} onBlur={leave} onClick={() => pin(item.source ? item : null)}>
              {item.source ? (
                <code dir="ltr" translate="no" data-line={item.group === undefined ? undefined : lineOf(item.group)}>
                  {clip(item.source)}
                </code>
              ) : null}
              <span>
                {item.text}
                {item.note ? <small>{t(item.note)}</small> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <h3 className={s.sub}>{t("Flags")}</h3>
      {flags.length ? (
        <dl className={s.flags}>
          {flags.map((one) => (
            <div key={one.flag}>
              <dt translate="no">{one.flag}</dt>
              <dd>{t(one.summary)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{t("None: the search stops at the first match and is case-sensitive.")}</p>
      )}
    </div>
  );
}
