export interface FlagInfo {
  flag: string;
  name: string;
  /** One line on what the flag changes. */
  summary: string;
}

/** The eight flags of JavaScript regular expressions, in the order they are shown. */
export const FLAGS: FlagInfo[] = [
  { flag: "g", name: "global", summary: "Find every match instead of stopping after the first one." },
  { flag: "i", name: "ignore case", summary: "Letters match both upper and lower case." },
  { flag: "m", name: "multiline", summary: "^ and $ also match at the start and end of each line, not only of the whole text." },
  { flag: "s", name: "dot all", summary: "The dot (.) also matches line breaks." },
  { flag: "u", name: "unicode", summary: "Treat the pattern as Unicode code points: enables \\u{…} and \\p{…}, and makes invalid escapes an error." },
  { flag: "v", name: "unicode sets", summary: "Everything u does, plus set operations in classes ([[a-z]--[aeiou]]) and string properties. Cannot be combined with u." },
  { flag: "y", name: "sticky", summary: "A match must start exactly where the previous one ended (at lastIndex), with no skipping ahead." },
  { flag: "d", name: "indices", summary: "Record the start and end position of every capture group (match.indices). Does not change what matches." },
];

const ORDER = "dgimsuvy";

/** Keeps only known flags, removes duplicates, sorts them the way `RegExp.prototype.flags` does, and drops `u` when `v` is set. */
export function normalizeFlags(flags: string): string {
  const set = new Set([...flags].filter((f) => ORDER.includes(f)));
  if (set.has("v")) set.delete("u");
  return [...ORDER].filter((f) => set.has(f)).join("");
}

/** Turns one flag on or off. `u` and `v` are mutually exclusive, so switching one on switches the other off. */
export function toggleFlag(flags: string, flag: string): string {
  const set = new Set(flags);
  if (set.has(flag)) set.delete(flag);
  else {
    set.add(flag);
    if (flag === "u") set.delete("v");
    if (flag === "v") set.delete("u");
  }
  return normalizeFlags([...set].join(""));
}
