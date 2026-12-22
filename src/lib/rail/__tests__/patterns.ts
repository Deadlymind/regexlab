/** Patterns for the tests of the railway, made by chance but the same in every run. */

export function chance(seed: number) {
  let state = seed;
  const upTo = (n: number) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return (state >> 8) % n;
  };
  const pick = <T>(list: readonly T[]): T => list[upTo(list.length)];
  return { upTo, pick };
}

export function randomPattern({ upTo, pick }: ReturnType<typeof chance>): string {
  let groups = 0;
  const atom = (depth: number): string => {
    const which = upTo(depth > 0 ? 14 : 8);
    if (which < 4) return pick(["a", "b", "c", "ab"]);
    if (which === 4) return pick([".", "\\w", "\\d", "[ab]", "[^a]", "[b-d]", "\\s"]);
    if (which === 5) return pick(["^", "$", "\\b", "\\B"]);
    if (which === 6) return groups ? `\\${1 + upTo(groups)}` : "a";
    if (which === 7) return "";
    if (which < 11) {
      groups += 1;
      return `(${body(depth - 1)})`;
    }
    if (which === 11) return `(?:${body(depth - 1)})`;
    return `(${pick(["?=", "?!", "?<=", "?<!"])}${body(depth - 1)})`;
  };
  const term = (depth: number) => {
    const made = atom(depth);
    const single = made && !/^(\^|\$|\\b|\\B|\(\?<?[=!])/.test(made);
    return single && !upTo(3) ? made + pick(["*", "+", "?", "{2}", "{1,2}", "{0,2}", "{2,}", "*?", "+?", "??", "{1,3}?"]) : made;
  };
  const row = (depth: number) => Array.from({ length: 1 + upTo(4) }, () => term(depth)).join("");
  const body = (depth: number): string => Array.from({ length: upTo(4) ? 1 : 2 + upTo(2) }, () => row(depth)).join("|");
  return body(3);
}

export const randomText = ({ upTo, pick }: ReturnType<typeof chance>): string => Array.from({ length: upTo(9) }, () => pick(["a", "b", "c", "A", " ", "1", "\n", "d"])).join("");
