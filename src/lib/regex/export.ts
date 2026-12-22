import type { MatchResult } from "./engine";

/** The matches as files. Numbers of places count from 0, as `match.index` does. */

const quote = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** What the columns and keys of the groups are called: by name, or by number. */
const labels = (names: readonly (string | undefined)[]) => {
  const count = new Map<string, number>();
  for (const name of names) if (name) count.set(name, (count.get(name) ?? 0) + 1);
  // The same name may stand in two alternatives. Then only the number tells them apart.
  return names.map((name, index) => (!name ? `group ${index + 1}` : count.get(name) === 1 ? name : `${name} (group ${index + 1})`));
};

/** A table with one row for each match. The mark at the start tells spreadsheets that this is UTF-8. */
export function matchesToCsv(matches: readonly MatchResult[], names: readonly (string | undefined)[]): string {
  const head = ["match", "start", "end", "text", ...labels(names)];
  const rows = matches.map((match, index) => [String(index + 1), String(match.index), String(match.end), match.text, ...names.map((_, group) => match.groups[group]?.text ?? "")]);
  return `\ufeff${[head, ...rows].map((row) => row.map(quote).join(",")).join("\r\n")}\r\n`;
}

export function matchesToJson(matches: readonly MatchResult[], names: readonly (string | undefined)[], about: { pattern: string; flags: string }): string {
  return `${JSON.stringify(
    {
      ...about,
      matches: matches.map((match) => ({
        start: match.index,
        end: match.end,
        text: match.text,
        groups: match.groups.map((group, index) => ({ number: index + 1, ...(names[index] ? { name: names[index] } : {}), ...(group ? { start: group.start, end: group.end, text: group.text } : { text: null }) })),
      })),
    },
    null,
    2,
  )}\n`;
}
