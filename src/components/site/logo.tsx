import Link from "next/link";
import { cn } from "@/lib/utils";

/** The two most famous characters in a regular expression: a dot and a star. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="#1c2b17" />
      <circle cx="9.5" cy="21.5" r="2.6" fill="#b5f23d" />
      <path d="M20 8.5v13M14.4 11.75l11.2 6.5M25.6 11.75l-11.2 6.5" stroke="#b5f23d" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link translate="no" href="/" className={cn("flex items-center gap-2 font-heading text-[17px] font-bold tracking-tight", className)}>
      <LogoMark />
      <span>
        Regex<span className="text-brand-ink">Lab</span>
      </span>
    </Link>
  );
}
