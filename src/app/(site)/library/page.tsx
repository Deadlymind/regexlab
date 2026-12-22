import type { Metadata } from "next";
import { LibraryList } from "@/components/library/library-list";
import page from "@/components/pages/page.module.css";
import { LIBRARY } from "@/lib/regex/library";

export const metadata: Metadata = {
  title: "Regex library",
  description:
    "A library of common regular expressions, each explained: email, URL, IPv4, ISO date, hex colour, slug, semantic version, UUID, whitespace clean-up and more. Open any of them in the tester with sample text and tests.",
  alternates: { canonical: "/library/" },
};

export default function LibraryPage() {
  return (
    <>
      <div className={`${page.head} wrap`}>
        <h1>Common regular expressions, explained</h1>
        <p>{`${LIBRARY.length} patterns for everyday jobs. Each one says what it accepts and what it leaves out, and opens in the tester with sample text and unit tests so you can adapt it safely. All of them use the JavaScript flavour.`}</p>
      </div>
      <LibraryList />
    </>
  );
}
