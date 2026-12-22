import type { Metadata } from "next";
import { Lessons } from "@/components/lessons/lessons";

export const metadata: Metadata = {
  title: "Regex lessons",
  description:
    "Learn regular expressions in twenty short puzzles, from plain letters to lookahead and runaway patterns. Each one is checked while you type, and a train shows what your pattern does with every line. Your progress stays on your device.",
  alternates: { canonical: "/lessons/" },
};

export default function LessonsPage() {
  return <Lessons />;
}
