import type { MatchResult } from "./engine";

/** A stretch of the test text that is drawn in one style. */
export interface Segment {
  start: number;
  end: number;
  /** Index of the match the stretch belongs to, or -1 for text outside every match. */
  match: number;
  /** 0 for the match itself, otherwise the number of the innermost capture group covering the stretch. */
  group: number;
}

/**
 * Cuts the text into stretches for highlighting: plain text, matches, and the capture groups inside each match.
 * Where groups nest, the innermost one wins. An empty match becomes a zero-length segment.
 */
export function buildSegments(length: number, matches: MatchResult[]): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  matches.forEach((m, index) => {
    if (m.index < cursor || m.end > length) return; // overlapping or out of range: skip rather than corrupt the text
    if (m.index > cursor) segments.push({ start: cursor, end: m.index, match: -1, group: 0 });
    cursor = m.end;
    if (m.end === m.index) {
      segments.push({ start: m.index, end: m.index, match: index, group: 0 });
      return;
    }
    const cuts = new Set<number>([m.index, m.end]);
    for (const g of m.groups) {
      if (!g || g.start < 0 || g.end <= g.start) continue;
      if (g.start > m.index && g.start < m.end) cuts.add(g.start);
      if (g.end > m.index && g.end < m.end) cuts.add(g.end);
    }
    const points = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < points.length - 1; i++) {
      const start = points[i];
      const end = points[i + 1];
      let group = 0;
      m.groups.forEach((g, gi) => {
        if (g && g.start >= 0 && g.end > g.start && g.start <= start && g.end >= end) group = gi + 1;
      });
      segments.push({ start, end, match: index, group });
    }
  });
  if (cursor < length) segments.push({ start: cursor, end: length, match: -1, group: 0 });
  return segments;
}
