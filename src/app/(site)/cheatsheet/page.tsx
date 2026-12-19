import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CheatsheetBrowser } from "@/components/tool/cheatsheet-browser";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Regex cheat sheet",
  description:
    "A searchable JavaScript regex cheat sheet: character classes, anchors, quantifiers, groups, lookahead and lookbehind, flags and replacement tokens, each with a short description and an example.",
  alternates: { canonical: "/cheatsheet/" },
};

export default function CheatsheetPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-sm font-semibold text-brand-ink">Cheat sheet</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Regex syntax at a glance</h1>
      <p className="mt-4 max-w-3xl text-lg text-muted-foreground">
        Every piece of JavaScript regular expression syntax with a one-line description and an example. Search by symbol or by what you want to do.
      </p>
      <div className="mt-8">
        <CheatsheetBrowser wide />
      </div>
      <div className="mt-8 flex flex-col items-start gap-3 rounded-2xl border bg-muted/30 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-heading font-semibold">Try it on your own text</div>
          <div className="text-sm text-muted-foreground">The same cheat sheet is one click away inside the tester, with an Insert button on every entry.</div>
        </div>
        <Button asChild className="bg-brand text-brand-foreground hover:bg-brand/85">
          <Link href="/tester/">
            Open the tester <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
