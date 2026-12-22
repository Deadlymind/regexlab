import type { CSSProperties } from "react";
import { tokenize, type Token } from "@/lib/regex/tokenize";
import { cn } from "@/lib/utils";

/** The CSS variable that carries a capture group's colour. Colours repeat every eight groups. */
export function groupColor(group: number): CSSProperties {
  return { "--gc": `var(--g${((group - 1) % 8) + 1})` } as CSSProperties;
}

export function tokenClass(token: Token): string {
  if (token.unmatched) return "tok-unmatched";
  return token.type === "literal" ? "" : `tok-${token.type}`;
}

/** A pattern with syntax colouring, for display only. */
export function PatternCode({ pattern, flags = "", className }: { pattern: string; flags?: string; className?: string }) {
  const tokens = tokenize(pattern, flags);
  return (
    <code dir="ltr" className={cn("font-mono break-all whitespace-pre-wrap", className)}>
      {tokens.map((t) => (
        <span key={t.start} className={tokenClass(t)} data-g={t.group} style={t.group !== undefined ? groupColor(t.group) : undefined}>
          {pattern.slice(t.start, t.end)}
        </span>
      ))}
    </code>
  );
}
