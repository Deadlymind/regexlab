"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { asideOf, readKey, toast, useDraft } from "@/kit";
import { forgetProgress, useProgress } from "@/lib/lessons/progress";
import { removeAll, useSaved } from "@/lib/regex/saved";
import { classicDraft, classicSaved } from "@/lib/regex/storage";
import { inWords, type Work } from "@/lib/regex/work";
import { useLocale } from "@/use-locale";
import s from "./page.module.css";

/** A pattern and the size of its text, in a few words. */
function contents(work: Work): string {
  const { pattern, text } = inWords(work);
  const shown = pattern.length > 60 ? `${pattern.slice(0, 59)}…` : pattern;
  const size = plural(text.length, "{number} character of text", "{number} characters of text", { number: text.length.toLocaleString(locale()) });
  return `\u2066${shown || t("no pattern")}\u2069, ${size}`;
}

/** What RegexLab keeps in this browser, looked up right now, and the button that removes it. */
export function StoredWork() {
  useLocale();
  const [work, setWork] = useState<Work | null>(null);
  const draft = useDraft<Work>("tester", null, setWork);
  const [aside, setAside] = useState<Work | null>(null);
  const saved = useSaved();
  const lessons = Object.values(useProgress());
  const [asking, setAsking] = useState(false);
  // Looked up again when the list changes: that may have come from over there, or from the button below.
  const classic = useMemo(() => (draft.ready && saved ? { open: classicDraft(), saved: classicSaved() } : null), [draft.ready, saved]);

  // With different work in two tabs one of them is set aside.
  useEffect(() => {
    let wanted = true;
    readKey<{ value: Work }>(asideOf("tester")).then(
      (found) => {
        if (wanted) setAside(found?.value ?? null);
      },
      () => undefined,
    );
    return () => {
      wanted = false;
    };
  }, [draft.savedAt]);

  const kept: [what: string, how: string][] = [];
  if (work && draft.savedAt !== null) kept.push([t("The pattern in the tester"), contents(work)]);
  if (aside) kept.push([t("A version from another tab"), contents(aside)]);
  if (saved.length) kept.push([t("Saved patterns"), saved.map((one) => one.name).join(", ")]);
  if (classic?.open) kept.push([t("Open in the classic design"), contents(classic.open)]);
  if (classic?.saved.length) kept.push([t("Saved in the classic design"), classic.saved.map((one) => one.name).join(", ")]);
  if (lessons.length) kept.push([t("Lessons"), t("{solved} solved", { solved: lessons.filter((lesson) => lesson.solved).length })]);

  const clear = async () => {
    setAsking(false);
    await draft.forget();
    removeAll();
    forgetProgress();
    setWork(null);
    setAside(null);
    toast.success(t("Your saved work is gone from this browser."));
  };
  return (
    <section className={s.stored} aria-labelledby="stored-title" data-user-content="">
      <div>
        <h2 id="stored-title">{t("What is kept in this browser right now")}</h2>
        {!draft.ready ? (
          <p>{t("Looking…")}</p>
        ) : kept.length ? (
          <dl>
            {kept.map(([what, how]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>{t("Nothing yet. As soon as you change something in the tester, it is listed here.")}</p>
        )}
      </div>
      <button type="button" className={ui.button} onClick={() => setAsking(true)} disabled={!kept.length} title={kept.length ? undefined : t("There is nothing to clear")}>
        <Trash2 size={19} aria-hidden="true" />
        {t("Clear saved work")}
      </button>
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("Clear saved work?")}>
        <p>{t("This removes everything in the list from this browser. It cannot be undone.")}</p>
        <div className={s.choice}>
          <button type="button" className={`${ui.button} ${ui.main}`} onClick={() => void clear()}>
            {t("Clear saved work")}
          </button>
          <button type="button" className={ui.button} onClick={() => setAsking(false)}>
            {t("Cancel")}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
