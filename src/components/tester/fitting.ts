import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import { MAX_TESTS, type TestCase } from "@/lib/regex/state";

/** Those of the new tests for which there is room beside the ones that stay. A message says how many were left out. */
export function fitting(made: TestCase[], stay: number): TestCase[] {
  const room = Math.max(0, MAX_TESTS - stay);
  const left = made.length - room;
  if (left <= 0) return made;
  // An empty row that was asked for is not a line that got lost.
  const lines = made.some((one) => one.text);
  toast.error(t("A pattern can have up to {most} tests", { most: MAX_TESTS }), { id: "fitting", description: lines ? plural(left, "{count} line was left out.", "{count} lines were left out.") : undefined });
  return made.slice(0, room);
}
