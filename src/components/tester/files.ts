import { t } from "@/i18n";
import { picture } from "@/kit";
import type { Line } from "@/lib/rail/line";
import { MARGIN, paint, toSvg } from "@/lib/rail/drawing";
import { survey } from "@/lib/rail/network";
import type { RunSuccess } from "@/lib/regex/engine";
import { RegexRunner } from "@/lib/regex/runner";
import type { LabState } from "@/lib/regex/state";

/** Everything the tester can hand out as a file. */

/**
 * All matches of the work as it is now. `result` is what the page shows, or null when that belongs to
 * an earlier moment. Of very many matches the page only holds the first ones, so all are looked for again.
 */
export async function everyMatch(work: LabState, result: RunSuccess | null): Promise<RunSuccess> {
  return result && !result.truncated ? result : again({ ...work, mode: "match", tests: [] });
}

/** What replacing, splitting or listing makes of the text as it is now. */
export async function wholeOutput(work: LabState, result: RunSuccess | null): Promise<string> {
  const { output } = result ?? (await again({ ...work, tests: [] }));
  if (output === undefined) throw new Error(t("The result is too long for a browser to hold."));
  return output;
}

async function again(work: LabState): Promise<RunSuccess> {
  const runner = new RegexRunner(20_000);
  const outcome = await runner.run({ ...work, maxMatches: Number.POSITIVE_INFINITY });
  runner.dispose();
  if (outcome?.ok) return outcome;
  if (outcome && "error" in outcome) throw new Error(t("Fix the error in the pattern first."));
  throw new Error(outcome && "timeout" in outcome ? t("The search took longer than 20 seconds and was stopped.") : t("The search did not work. Reload the page to try again."));
}

/** The line as it stands on a sheet: broken into rows that are still easy to read. */
const sheet = (line: Line) => survey(line, { width: 1120 });

const fontOf = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const first = (family: string) => family.split(",")[0].trim().replace(/^["']|["']$/g, "");

/** The rules that load a font of this page, with the font itself inside. */
async function fontRules(family: string, as: string, weight: string): Promise<string> {
  for (const css of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = css.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const face = rule.style;
      const range = face.getPropertyValue("unicode-range");
      if (first(face.getPropertyValue("font-family")) !== family || face.getPropertyValue("font-weight") !== weight) continue;
      // The part with the Latin letters is enough for nearly every pattern.
      if (range && !/U\+0+-0*FF\b/i.test(range)) continue;
      const address = /url\(["']?([^"')]+)/.exec(face.getPropertyValue("src"))?.[1];
      if (!address) continue;
      const bytes = new Uint8Array(await (await fetch(new URL(address, css.href ?? document.baseURI))).arrayBuffer());
      let binary = "";
      for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
      return `@font-face{font-family:"${as}";font-weight:${weight};src:url(data:font/woff2;base64,${btoa(binary)}) format("woff2")}`;
    }
  }
  return "";
}

export async function lineAsSvg(line: Line): Promise<Blob> {
  const fonts = await Promise.all([fontRules(first(fontOf("--font-sign")), "Barlow Condensed", "600"), fontRules(first(fontOf("--font-code")), "Overpass Mono", "400")]).catch(() => []);
  return new Blob([toSvg(line, sheet(line), fonts.join(""))], { type: "image/svg+xml" });
}

export async function lineAsPng(line: Line): Promise<Blob> {
  const network = sheet(line);
  const width = network.width + 2 * MARGIN;
  const height = network.height + 2 * MARGIN;
  // Twice the size of the screen, or what the largest canvas of a phone still takes.
  const scale = Math.min(2, 8000 / width, 8000 / height, Math.sqrt(16_000_000 / (width * height)));
  const fonts = { sign: fontOf("--sign"), code: fontOf("--code") };
  // Only the fonts of this page. Asked for the whole list, a browser gives up when one of the others is not installed.
  await Promise.allSettled([document.fonts.load(`600 15px "${first(fonts.sign)}"`), document.fonts.load(`400 16px "${first(fonts.code)}"`)]);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("This browser could not draw the picture."));
  paint(context, network, scale, fonts);
  return picture(canvas, "image/png");
}
