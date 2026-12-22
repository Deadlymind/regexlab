"use client";

import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { RunSuccess } from "@/lib/regex/engine";
import type { Mode } from "@/lib/regex/state";
import { CopyButton } from "./copy-button";
import { lab, useLab } from "./store";

const SHOW_PARTS = 500;
const SHOW_CHARS = 200_000;

/** Line breaks and tabs inside a piece would be invisible, so they are drawn as symbols. */
function visible(part: string): string {
  return part.replace(/\r\n|\n|\r/g, "↵").replace(/\t/g, "⇥");
}

const FIELD =
  "h-9 w-full rounded-md border bg-background px-2.5 font-mono text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

/** The second half of replace, split and list mode: the replacement or template field and the live result. */
export function OutputPanel({ mode, result }: { mode: Exclude<Mode, "match">; result: RunSuccess | null }) {
  const lang = useLocale();
  const replacement = useLab((s) => s.history.present.replacement);
  const template = useLab((s) => s.history.present.template);

  const output = result?.output ?? "";
  const parts = result?.parts ?? [];

  return (
    <div className="mt-4 space-y-3">
      {mode === "replace" && (
        <div>
          <label htmlFor="replacement" className="text-sm font-medium">
            Replace with
          </label>
          <input dir="ltr"
            id="replacement"
            className={`${FIELD} mt-1.5`}
            value={replacement}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="Replacement (empty removes the matches)"
            onChange={(e) => lab.edit({ replacement: e.target.value }, "replacement")}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            <code className="font-mono">$1</code> group by number, <code className="font-mono">$&lt;name&gt;</code> group by name, <code className="font-mono">$&amp;</code>{" "}
            whole match, <code className="font-mono">$$</code> a dollar sign. <code className="font-mono">\n</code> and <code className="font-mono">\t</code> insert a line
            break and a tab.
          </p>
        </div>
      )}
      {mode === "list" && (
        <div>
          <label htmlFor="template" className="text-sm font-medium">
            Template for each match
          </label>
          <input dir="ltr"
            id="template"
            className={`${FIELD} mt-1.5`}
            value={template}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="$&\n"
            onChange={(e) => lab.edit({ template: e.target.value }, "template")}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Written once per match and joined together. Uses the same tokens as a replacement: <code className="font-mono">$&amp;</code>, <code className="font-mono">$1</code>,{" "}
            <code className="font-mono">$&lt;name&gt;</code>, with <code className="font-mono">\n</code> for a line break.
          </p>
        </div>
      )}
      {mode === "split" && (
        <p className="text-xs text-muted-foreground">
          The text is cut at every match, as <code className="font-mono">text.split(regex)</code> does. Text captured by groups is kept in the result.
        </p>
      )}

      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans text-sm font-medium">
            {mode === "replace" ? "Result" : mode === "split" ? result ? t("Pieces ({count})", { count: parts.length.toLocaleString(lang) }) : t("Pieces") : "Extracted list"}
          </h3>
          {result && <CopyButton text={mode === "split" ? parts.map((p) => p ?? "").join("\n") : output} />}
        </div>
        {result === null ? (
          <p className="mt-2 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Fix the pattern to see the result.</p>
        ) : mode === "split" ? (
          <ol className="mt-2 max-h-80 space-y-1 overflow-auto rounded-lg border bg-background p-2">
            {parts.slice(0, SHOW_PARTS).map((part, i) => (
              <li key={i} className="flex items-baseline gap-2 text-[13px]">
                <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular">{i}</span>
                {part === undefined ? (
                  <span className="text-muted-foreground italic">group did not take part</span>
                ) : part === "" ? (
                  <span className="text-muted-foreground italic">empty string</span>
                ) : (
                  <code className="rounded bg-muted px-1 font-mono break-all whitespace-pre-wrap">{visible(part)}</code>
                )}
              </li>
            ))}
            {parts.length > SHOW_PARTS && <li className="pl-10 text-xs text-muted-foreground"><span translate="no">{t("…and {count} more. Copy to get them all.", { count: parts.length - SHOW_PARTS })}</span></li>}
          </ol>
        ) : (
          <pre
            aria-live="off"
            tabIndex={0}
            className="editor-layer mt-2 max-h-80 min-h-16 overflow-auto rounded-lg !border bg-background p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            {output === "" ? (
              <span dir="auto" className="font-sans text-sm text-muted-foreground italic">{t(mode === "list" ? "No matches to list." : "The result is empty.")}</span>
            ) : output.length > SHOW_CHARS ? (
              `${output.slice(0, SHOW_CHARS)}\n${t("… ({count} more characters: copy to get everything)", { count: (output.length - SHOW_CHARS).toLocaleString(lang) })}`
            ) : (
              output
            )}
          </pre>
        )}
      </div>
    </div>
  );
}
