"use client";

import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import ui from "@/components/ui/ui.module.css";
import { t } from "@/i18n";
import { copy } from "@/kit";
import { type CodeNote, generateCode, type LanguageId, LANGUAGES, type Snippet } from "@/lib/regex/codegen";
import { useLocale } from "@/use-locale";
import { useLab } from "../lab";
import s from "./panes.module.css";

const icons = { error: CircleAlert, warning: TriangleAlert, info: Info };
type Fit = "none" | CodeNote["level"];

/** The heaviest thing that has to be said about a language. */
const fitOf = ({ notes }: Snippet): Fit => (["error", "warning", "info"] as const).find((level) => notes.some((note) => note.level === level)) ?? "none";

/** The pattern as code for eight languages, with what does not carry over to each of them. */
export function Code() {
  const lang = useLocale();
  const { work, ast, problem } = useLab();
  const { pattern, flags, mode, replacement } = work;
  const [language, setLanguage] = useState<LanguageId>("javascript");
  const snippets = useMemo(() => {
    void lang;
    return LANGUAGES.map((one) => ({ ...one, snippet: generateCode(one.id, { pattern, flags, ast, mode, replacement }) }));
  }, [pattern, flags, ast, mode, replacement, lang]);

  if (!pattern) return <p className={s.empty}>{t("Type a pattern to generate code for it.")}</p>;
  if (problem) return <p className={s.empty}>{t("Fix the error in the pattern to generate code for it.")}</p>;
  const current = snippets.find((one) => one.id === language) ?? snippets[0];
  const { snippet } = current;
  const words: Record<Fit, string> = { none: t("Works as it is"), info: t("Works, with a remark"), warning: t("Behaves differently"), error: t("Does not run") };
  return (
    <div data-user-content="">
      <ul className={s.languages} aria-label={t("Programming language")}>
        {snippets.map((one) => {
          const fit = fitOf(one.snippet);
          const Icon = fit === "none" ? CircleCheck : icons[fit];
          return (
            <li key={one.id}>
              <button type="button" aria-pressed={one.id === language} onClick={() => setLanguage(one.id)} data-fit={fit}>
                <Icon size={18} role="img" aria-label={words[fit]} />
                <span translate="no">{one.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className={s.bar}>
        <p>{t(current.engine)}</p>
        <button type="button" className={`${ui.button} ${ui.small}`} onClick={() => void copy(snippet.code, t("{language} code copied", { language: current.label }))}>
          {t("Copy")}
        </button>
      </div>
      <pre className={s.source} dir="ltr" translate="no" tabIndex={0}>
        <code>{snippet.code}</code>
      </pre>
      {snippet.notes.length ? (
        <ul className={s.remarks}>
          {snippet.notes.map((note, index) => {
            const Icon = icons[note.level];
            return (
              <li key={index} data-level={note.level}>
                <Icon size={19} aria-hidden="true" />
                <p>
                  {note.level === "error" ? <strong>{t("Not portable.")} </strong> : null}
                  {t(note.text)}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{t(`Nothing in this pattern needs translating for ${current.label}.`)}</p>
      )}
      {mode === "list" ? <p>{t("List mode returns the matched text in this snippet. The tester’s custom template does not apply here.")}</p> : null}
      <p className={s.note}>{t("The snippet uses the current mode ({mode}) and flags. Test the generated code in the target language before using it.", { mode: t(mode) })}</p>
    </div>
  );
}
