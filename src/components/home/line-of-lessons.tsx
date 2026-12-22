"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { t } from "@/i18n";
import { LESSONS } from "@/lib/lessons/lessons";
import { useProgress } from "@/lib/lessons/progress";
import { useLocale } from "@/use-locale";
import s from "./line-of-lessons.module.css";

/** The twenty lessons as the stations of a line across the page. The solved ones are ticked off. */
export function LineOfLessons() {
  useLocale();
  const progress = useProgress();
  const next = LESSONS.findIndex(({ id }) => !progress[id]?.solved);
  const begun = next !== 0;
  return (
    <section className={s.lessons} aria-labelledby="lessons">
      <div className="wrap">
        <div className={s.top}>
          <h2 id="lessons">New to this? Twenty stops to the end of the line</h2>
          <div>
            <p>Each lesson is a small puzzle. Some lines have to pass, others have to be stopped, and the train shows you where it goes wrong.</p>
            <Link href={begun && next > 0 ? `/lessons/#${LESSONS[next].id}` : "/lessons/"} className={s.start} data-user-content="">
              {next < 0 ? t("Open the lessons") : begun ? t("Go on with lesson {n}", { n: next + 1 }) : t("Start with the first lesson")}
            </Link>
          </div>
        </div>
        <ol className={s.line} data-user-content="">
          {LESSONS.map(({ id, title }) => {
            const solved = progress[id]?.solved;
            return (
              <li key={id}>
                <Link href={`/lessons/#${id}`} data-solved={solved || undefined}>
                  <i>{solved ? <Check size={14} strokeWidth={4} aria-hidden="true" /> : null}</i>
                  <span>{t(title)}</span>
                  {solved ? <span className="sr">{t("solved")}</span> : null}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
