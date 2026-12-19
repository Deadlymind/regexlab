"use client";

import { useState } from "react";
import { FLAGS, toggleFlag } from "@/lib/regex/flags";
import { cn } from "@/lib/utils";
import { lab, useLab } from "./store";

/** The eight flags as toggle buttons, with a line that explains the one in focus (or the ones switched on). */
export function FlagBar() {
  const flags = useLab((s) => s.history.present.flags);
  const [focus, setFocus] = useState<string | null>(null);
  const shown = focus ? FLAGS.filter((f) => f.flag === focus) : FLAGS.filter((f) => flags.includes(f.flag));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Flags">
        <span className="mr-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Flags</span>
        {FLAGS.map((f) => {
          const on = flags.includes(f.flag);
          return (
            <button
              key={f.flag}
              type="button"
              aria-pressed={on}
              aria-label={`${f.flag}: ${f.name}. ${f.summary}`}
              title={f.summary}
              onClick={() => lab.edit({ flags: toggleFlag(flags, f.flag) })}
              onMouseEnter={() => setFocus(f.flag)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(f.flag)}
              onBlur={() => setFocus(null)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                on ? "border-brand-ink/50 bg-brand-soft text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span className={cn("font-mono text-[13px] font-bold", on && "text-brand-ink")}>{f.flag}</span>
              <span className="hidden sm:inline">{f.name}</span>
            </button>
          );
        })}
      </div>
      <ul className="mt-2 min-h-5 space-y-0.5 text-[13px] text-muted-foreground" aria-live="polite">
        {shown.length === 0 ? (
          <li>No flags: the search stops at the first match and is case-sensitive.</li>
        ) : (
          shown.map((f) => (
            <li key={f.flag}>
              <span className="font-mono font-bold text-foreground">{f.flag}</span> <span className="text-foreground">{f.name}</span>: {f.summary}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
