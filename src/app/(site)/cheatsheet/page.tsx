import type { Metadata } from "next";
import { CheatList } from "@/components/library/cheat-list";
import page from "@/components/pages/page.module.css";

export const metadata: Metadata = {
  title: "Regex cheat sheet",
  description:
    "A searchable JavaScript regex cheat sheet: character classes, anchors, quantifiers, groups, lookahead and lookbehind, flags and replacement tokens, each with a short description and an example.",
  alternates: { canonical: "/cheatsheet/" },
};

export default function CheatsheetPage() {
  return (
    <>
      <div className={`${page.head} wrap`}>
        <h1>Regex syntax at a glance</h1>
        <p>Every piece of JavaScript regular expression syntax with a one-line description and an example. Search by symbol or by what you want to do.</p>
      </div>
      <CheatList />
    </>
  );
}
