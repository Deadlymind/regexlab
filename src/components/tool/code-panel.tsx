"use client";

import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useMemo, useState } from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { PatternNode } from "@/lib/regex/ast";
import { generateCode, LANGUAGES, type LanguageId } from "@/lib/regex/codegen";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";
import { useLab } from "./store";

const ICONS = { error: CircleAlert, warning: TriangleAlert, info: Info };
const TONE = { error: "text-fail", warning: "text-warn", info: "text-muted-foreground" };

/** The pattern as a snippet for another language, with notes on what does not carry over. */
export function CodePanel({ ast }: { ast: PatternNode | null }) {
  const lang = useLocale();
  const pattern = useLab((s) => s.history.present.pattern);
  const flags = useLab((s) => s.history.present.flags);
  const mode = useLab((s) => s.history.present.mode);
  const replacement = useLab((s) => s.history.present.replacement);
  const [language, setLanguage] = useState<LanguageId>("javascript");

  const snippet = useMemo(() => generateCode(language, { pattern, flags, ast, mode, replacement }), [language, pattern, flags, ast, mode, replacement, lang]);
  const info = LANGUAGES.find((l) => l.id === language)!;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={language} onValueChange={(v) => setLanguage(v as LanguageId)}>
          <SelectTrigger className="w-40" aria-label="Programming language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="mr-auto text-xs text-muted-foreground">{t(info.engine)}</span>
        <CopyButton text={snippet.code} what={`${info.label} code copied`} />
      </div>
      <pre dir="ltr" className="mt-3 max-h-96 overflow-auto rounded-lg border bg-background p-3 font-mono text-[12.5px] leading-relaxed" tabIndex={0}>
        <code>{snippet.code}</code>
      </pre>
      {snippet.notes.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {snippet.notes.map((note, i) => {
            const Icon = ICONS[note.level];
            return (
              <li key={i} className="flex gap-2 text-[13px] leading-snug">
                <Icon className={cn("mt-0.5 size-4 shrink-0", TONE[note.level])} aria-hidden="true" />
                <span>
                  {note.level === "error" && <strong className="font-semibold text-fail">Not portable. </strong>}
                  <span translate="no">{t(note.text)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-[13px] text-muted-foreground"><span translate="no">{t(`Nothing in this pattern needs translating for ${info.label}.`)}</span></p>
      )}
      {mode === "list" && (
        <p translate="no" className="mt-3 text-[13px] leading-snug">
          {t("List mode returns the matched text in this snippet. The tester’s custom template does not apply here.")}
        </p>
      )}
      <p translate="no" className="mt-3 text-xs text-muted-foreground">
        {t("The snippet uses the current mode ({mode}) and flags. Test the generated code in the target language before using it.", { mode: t(mode) })}
      </p>
    </div>
  );
}
