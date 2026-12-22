import type { Metadata } from "next";
import { Tester } from "@/components/tester/tester";

export const metadata: Metadata = {
  title: "Regex tester",
  description: "Test a JavaScript regular expression in your browser: live matches and capture groups, a step-by-step run on a railway diagram, replace, split and list modes, tests, a plain explanation and code for eight languages.",
  alternates: { canonical: "/tester/" },
};

export default function TesterPage() {
  return <Tester />;
}
