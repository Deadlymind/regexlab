import type { Metadata } from "next";
import { Workspace } from "@/components/tool/workspace";

export const metadata: Metadata = {
  title: "Regex tester",
  description:
    "Test a JavaScript regular expression online: live match highlighting, capture groups, replace, split and list modes, unit tests, an explanation, a railroad diagram and code for eight languages. Runs in your browser.",
  alternates: { canonical: "/tester/" },
};

export default function TesterPage() {
  return (
    <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Regex tester</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Write a regular expression, paste some text and see every match as you type. Patterns use the JavaScript (ECMAScript) flavour and are run by your own
          browser, so nothing you type leaves this device.
        </p>
      </div>
      <Workspace />
    </div>
  );
}
