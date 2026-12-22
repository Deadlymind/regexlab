"use client";

import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useLab, useLit } from "../lab";
import { LoadTest } from "./load-test";
import s from "./panes.module.css";

/** Things in a valid pattern that often do not do what was meant, and how it copes with long texts. */
export function Checks({ onWatch, onText }: { onWatch: (text: string) => void; onText: () => void }) {
  useLocale();
  const { work, warnings, problem } = useLab();
  const { light, pin } = useLit();
  if (!work.pattern) return <p className={s.empty}>{t("Type a pattern to have it checked.")}</p>;
  if (problem) return <p className={s.empty}>{t("Fix the error in the pattern first.")}</p>;
  return (
    <div data-user-content="">
      {warnings.length ? (
        <ul className={s.warnings}>
          {warnings.map((warning) => {
            const Icon = warning.severity === "warning" ? TriangleAlert : Info;
            const span = warning.end > warning.start ? warning : null;
            return (
              <li key={`${warning.id}-${warning.start}`} data-severity={warning.severity}>
                <Icon size={21} aria-hidden="true" />
                <button type="button" onPointerEnter={(event) => (event.pointerType === "touch" ? undefined : light(span))} onPointerLeave={() => light(null)} onFocus={() => light(span)} onBlur={() => light(null)} onClick={() => pin(span)}>
                  <strong>{t(warning.title)}</strong>
                  <span>{warning.detail}</span>
                  {warning.suggestion ? <span className={s.advice}>{warning.suggestion}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={s.fine}>
          <CircleCheck size={21} aria-hidden="true" />
          {t("None of the common mistakes is in this pattern.")}
        </p>
      )}
      <LoadTest onWatch={onWatch} onText={onText} />
    </div>
  );
}
