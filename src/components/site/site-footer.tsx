import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { LogoMark } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2 font-heading font-bold">
            <LogoMark className="size-6" /> RegexLab
          </div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 text-brand-ink" /> Free, private, and run entirely in your browser.
          </p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground" aria-label="Footer">
          <Link href="/tester/" className="hover:text-foreground">Tester</Link>
          <Link href="/library/" className="hover:text-foreground">Library</Link>
          <Link href="/cheatsheet/" className="hover:text-foreground">Cheat sheet</Link>
          <Link href="/faq/" className="hover:text-foreground">FAQ</Link>
          <Link href="/privacy/" className="hover:text-foreground">Privacy</Link>
          <a href="/sitemap.xml" className="hover:text-foreground">Sitemap</a>
          <a href="https://deadlymind.com/loadout" className="hover:text-foreground">More free tools</a>
          <a href="https://github.com/Deadlymind/regexlab" className="hover:text-foreground">Source on GitHub</a>
        </nav>
      </div>
    </footer>
  );
}
