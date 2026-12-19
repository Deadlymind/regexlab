import type { Metadata } from "next";
import { LibraryBrowser } from "@/components/tool/library-browser";
import { LIBRARY } from "@/lib/regex/library";

export const metadata: Metadata = {
  title: "Regex library",
  description:
    "A library of common regular expressions, each explained: email, URL, IPv4, ISO date, hex colour, slug, semantic version, UUID, whitespace clean-up and more. Open any of them in the tester with sample text and tests.",
  alternates: { canonical: "/library/" },
};

export default function LibraryPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-sm font-semibold text-brand-ink">Library</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Common regular expressions, explained</h1>
      <p className="mt-4 max-w-3xl text-lg text-muted-foreground">
        {LIBRARY.length} patterns for everyday jobs. Each one says what it accepts and what it leaves out, and opens in the tester with sample text and unit tests
        so you can adapt it safely. All of them use the JavaScript flavour.
      </p>
      <div className="mt-8">
        <LibraryBrowser wide />
      </div>
    </div>
  );
}
