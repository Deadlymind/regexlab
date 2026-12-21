"use client";

import { Info, TriangleAlert } from "lucide-react";
import type { LintWarning } from "@/lib/regex/lint";
import { cn } from "@/lib/utils";
import { lab } from "./store";

/** Things in a valid pattern that often do not do what was meant. Pointing at one marks the place in the pattern. */
export function Warnings({ warnings }: { warnings: LintWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="space-y-1.5" aria-label="Warnings about the pattern">
      {warnings.map((w) => {
        const Icon = w.severity === "warning" ? TriangleAlert : Info;
        return (
          <li
            key={`${w.id}-${w.start}`}
            tabIndex={0}
            onMouseEnter={() => lab.setHover(w.end > w.start ? w : null)}
            onMouseLeave={() => lab.setHover(null)}
            onFocus={() => lab.setHover(w.end > w.start ? w : null)}
            onBlur={() => lab.setHover(null)}
            className={cn(
              "flex gap-2.5 rounded-lg border px-3 py-2 text-[13px] leading-snug outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              w.severity === "warning" ? "border-warn/40 bg-warn/8" : "bg-muted/50",
            )}
          >
            <Icon className={cn("mt-0.5 size-4 shrink-0", w.severity === "warning" ? "text-warn" : "text-muted-foreground")} aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-medium">{w.title}.</span> <span translate="no" className="text-muted-foreground">{w.detail}</span>
              {w.suggestion && <span translate="no" className="mt-0.5 block break-words">{w.suggestion}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
