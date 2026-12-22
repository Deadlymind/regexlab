// Only for the time until the new texts are translated: is any text forgotten, and does the page hold longer words?
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { covered, overflow, report, settle, shoot } from "./site";

const { fresh, gone } = JSON.parse(readFileSync("e2e/words.json", "utf8")) as { fresh: string[]; gone: string[] };
const old = (lang: string): Record<string, string> => {
  const words = JSON.parse(readFileSync(`public/locales/${lang}.json`, "utf8")) as Record<string, string>;
  for (const key of gone) delete words[key];
  return words;
};
async function speak(page: Page, lang: string, words: Record<string, string>): Promise<void> {
  await page.route(`**/locales/${lang}.json*`, (route) => (route.request().url().includes("/kit/") ? route.continue() : route.fulfill({ json: words })));
  await page.addInitScript((wanted) => localStorage.setItem("loadout.language", wanted), lang);
}
async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready" && document.documentElement.lang !== "en");
  await settle(page, 300);
}

test("every text has a translation or is on the list", async ({ page }) => {
  test.setTimeout(600_000);
  page.setDefaultTimeout(5000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await speak(page, "fr", Object.fromEntries([...Object.keys(old("fr")), ...fresh].map((key) => [key, `⟦${key}⟧`])));
  const found = new Map<string, string>();
  const look = async (where: string) => {
    await page.waitForTimeout(120);
    const texts = await page.evaluate(() => {
      const left: string[] = [];
      const consider = (value: string | null, mine: boolean) => {
        let depth = 0;
        let rest = "";
        for (const char of value ?? "") {
          if (char === "⟦") depth += 1;
          else if (char === "⟧") depth -= 1;
          else if (depth <= 0) rest += char;
        }
        if (/\p{L}{2,}/u.test(rest)) left.push(`${mine ? "(set apart) " : ""}${rest.replace(/\s+/g, " ").trim().slice(0, 160)}`);
      };
      const skip = "script, noscript, style, code, kbd, textarea, [translate=no]:not(html), [data-language], pre";
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node instanceof Element && node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node instanceof Element ? node : node.parentElement;
        const mine = Boolean(element?.closest("[data-user-content], [data-kit]"));
        if (node instanceof Element) for (const name of ["aria-label", "title", "placeholder", "alt", "aria-valuetext"]) consider(node.getAttribute(name), mine);
        else consider(node.nodeValue, mine);
      }
      consider(document.title, false);
      consider(document.querySelector("meta[name=description]")?.getAttribute("content") ?? null, false);
      return left;
    });
    for (const text of texts) if (!found.has(text)) found.set(text, where);
  };
  const field = page.locator("#pattern");
  const tab = (name: string) => page.getByRole("button", { name: new RegExp(`^⟦${name}⟧`) }).last();
  const step = async (where: string, act: () => Promise<unknown>) => {
    try {
      await act();
      await look(where);
    } catch (problem) {
      found.set(`NOT REACHED ${where}: ${String(problem).split("\n")[0].slice(0, 200)}`, where);
    }
  };
  for (const route of ["/", "/library/", "/cheatsheet/", "/faq/", "/privacy/", "/no-such-page/"]) {
    await step(route, async () => {
      await open(page, route);
      await page.evaluate(() => document.querySelectorAll("details").forEach((one) => (one.open = true)));
      for (let nth = 0; nth < 8; nth++) await page.mouse.wheel(0, 900).then(() => page.waitForTimeout(150));
    });
  }
  await step("home with an error", async () => { await open(page, "/"); await page.locator("#line-pattern").fill("(a"); });
  await step("home with a gap", async () => { await page.locator("#line-pattern").fill("a".repeat(1500)); });
  await step("home, no text taken", async () => { await page.getByRole("textbox", { name: "Your text" }).fill("€€€"); });
  await step("home, one", async () => { await page.getByRole("textbox", { name: "Your text" }).fill("ab-12-cd"); });
  const ids = "letters dot escape class range digits plus not perhaps star count anchors words points group lazy again look unless runaway".split(" ");
  for (const [nth, id] of ids.entries()) {
    await step(`lesson ${id}`, async () => {
      if (nth === 0) await open(page, `/lessons/#${id}`);
      else await page.goto(`/lessons/#${id}`);
      await page.waitForTimeout(250);
      await page.getByRole("button", { name: /Hint/ }).click();
    });
    await step(`lesson ${id}, wrong`, () => page.locator("#lesson-pattern").fill("a|b|c| "));
    await step(`lesson ${id}, solved`, () => page.getByRole("button", { name: /Show a solution/ }).click());
  }
  await step("lessons again", () => page.getByRole("button", { name: /Start again/ }).click());
  await step("tester", () => open(page, "/tester/"));
  await step("tester, a step on the way", () => page.getByRole("button", { name: /One step back/ }).click());
  await step("tester running", () => page.getByRole("button", { name: /^⟦Go⟧/ }).first().click());
  for (const name of ["Explanation", "Checks", "Tests", "Code", "Matches"]) {
    await step(`tab ${name}`, () => tab(name).click());
    if (name === "Code") for (const language of ["TypeScript", "Python", "PHP", "Java", "C#", "Go", "Rust"]) await step(`code ${language}`, () => page.getByRole("radio", { name: new RegExp(language.replace("+", "\\+")) }).or(page.getByRole("button", { name: new RegExp(`^${language.replace("#", "\\#")}`) })).last().click());
    if (name === "Tests") {
      await step("a test sent off", () => page.getByRole("button", { name: /Send the train along/ }).last().click());
      await step("back", () => page.getByRole("button", { name: /Back to your text/ }).click());
    }
  }
  for (const flag of ["g", "i", "m", "s", "u", "v", "y", "d"]) await step(`flag ${flag}`, () => page.getByRole("button", { name: new RegExp(`^${flag}, `) }).hover());
  for (const mode of ["Replace", "Split", "List", "Match"]) await step(`mode ${mode}`, () => page.getByRole("button", { name: `⟦${mode}⟧`, exact: true }).click());
  await step("replace with nothing", async () => { await page.getByRole("button", { name: "⟦Replace⟧", exact: true }).click(); await page.locator("#replacement").fill(""); await page.locator("#test-text").fill("2024-03-15"); });
  await step("undone", async () => { await page.getByRole("button", { name: /^⟦Undo⟧/ }).first().click(); await page.getByRole("button", { name: "⟦Match⟧", exact: true }).click(); });
  for (const [name, value] of Object.entries({ error: "(a", "class of strings": "[\\q{ab}]", loop: "(\\w+\\s?)+$", "look around": "(?<=a)b(?!c)|(?i:x)\\1()", nothing: "", "never fits": "a^b", empty: "x*", again: "(a|b)\\1?" })) {
    await step(`pattern: ${name}`, async () => {
      if (name === "class of strings") await page.getByRole("button", { name: /^v, / }).click();
      await field.fill(value);
      await page.waitForTimeout(500);
    });
    for (const one of ["Explanation", "Checks", "Tests", "Matches"]) await step(`${name}, ${one}`, async () => { await tab(one).click(); await page.waitForTimeout(one === "Tests" || one === "Checks" ? 1200 : 100); });
  }
  await step("load test sent off", async () => { await field.fill("(a+)+b"); await tab("Checks").click(); await page.getByRole("button", { name: /Try it in this browser/ }).click(); await page.waitForTimeout(3000); });
  await step("run away", async () => { await page.getByRole("button", { name: /Send the train along a short one/ }).click(); });
  for (const name of ["Library", "Cheat sheet", "From examples", "Saved", "Save", "Share", "Export"]) {
    await step(`window ${name}`, async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(150); await page.getByRole("button", { name: new RegExp(`^⟦${name}⟧`) }).first().click(); });
  }
  await step("saving", async () => { await page.keyboard.press("Escape"); await page.getByRole("button", { name: "⟦Save⟧", exact: true }).first().click(); await page.getByRole("dialog").getByRole("combobox").fill("€"); await page.getByRole("dialog").getByRole("button", { name: "⟦Save⟧", exact: true }).click(); });
  await step("saving again", async () => { await page.getByRole("button", { name: "⟦Save⟧", exact: true }).first().click(); await page.getByRole("dialog").getByRole("combobox").fill("€"); });
  await step("saved list", async () => { await page.keyboard.press("Escape"); await page.getByRole("button", { name: /^⟦Saved⟧/ }).first().click(); });
  await step("saved list, one deleted", () => page.getByRole("dialog").getByRole("button", { name: /Delete/ }).first().click());
  await step("examples window with marks", async () => {
    await page.keyboard.press("Escape");
    await page.locator("#test-text").fill("AB-12 and XY-7 or ab-1");
    await page.getByRole("button", { name: /^⟦From examples⟧/ }).first().click();
    const window_ = page.getByRole("dialog");
    for (const piece of ["AB-12", "XY-7"]) {
      await window_.locator("textarea").evaluate((element: HTMLTextAreaElement, wanted) => { element.focus(); element.setSelectionRange(element.value.indexOf(wanted), element.value.indexOf(wanted) + wanted.length); }, piece);
      await window_.locator("textarea").press("Enter");
    }
    await page.waitForTimeout(500);
  });
  for (let nth = 0; nth < 5; nth++) await step(`suggestion ${nth + 1}`, () => page.getByRole("dialog").getByRole("radio").nth(nth).check({ force: true }));
  await step("cleared", async () => { await page.keyboard.press("Escape"); await page.getByRole("button", { name: /^⟦Clear⟧/ }).first().click(); });
  await step("commands", () => page.keyboard.press("Control+k"));
  await step("shortcuts", async () => { await page.keyboard.press("Escape"); await page.keyboard.press("?"); });
  await step("line hidden", async () => { await page.keyboard.press("Escape"); await field.fill("a+"); await page.getByRole("button", { name: /Hide the line/ }).click(); });
  await step("privacy after work", () => open(page, "/privacy/"));
  await step("clearing", () => page.getByRole("button", { name: /Clear saved work/ }).first().click());
  await step("cleared all", () => page.getByRole("dialog").getByRole("button", { name: /Clear/ }).last().click());
  report("words-left", Object.fromEntries(found));
});

test("no word of a heading or a button is cut in two on small phones", async ({ page }) => {
  test.setTimeout(600_000);
  const cut: string[] = [];
  for (const lang of ["en", "fr", "ar", "tr", "es", "de", "it", "pt", "nl", "pl", "ru", "uk", "hi", "bn", "id", "vi", "ur"]) {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 700 });
      for (const route of ["/", "/tester/", "/lessons/", "/library/", "/cheatsheet/", "/faq/", "/privacy/"]) {
        await page.goto(`${route}?lang=${lang}`);
        await page.waitForFunction((wanted) => document.documentElement.lang === wanted && document.documentElement.dataset.loadout === "ready", lang);
        await settle(page, 150);
        const found = await page.evaluate(() => {
          const out: string[] = [];
          for (const element of document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, button, label, legend, summary, nav a, dt")) {
            if (!element.getClientRects().length || element.closest("[translate=no], code, pre")) continue;
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (const word of (node.nodeValue ?? "").matchAll(/[\p{L}\p{M}]{2,}/gu)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                const tops = new Set([...range.getClientRects()].filter((one) => one.width > 0).map((one) => Math.round(one.top / 8)));
                if (tops.size > 1 && range.getBoundingClientRect().height > 1.5 * Number.parseFloat(getComputedStyle(element).fontSize) && range.getClientRects().length > 1) out.push(`${element.tagName.toLowerCase()} ${word[0]}`);
              }
            }
          }
          return out;
        });
        for (const one of found) cut.push(`${lang} ${width} ${route} ${one}`);
      }
    }
  }
  report("words-cut", cut);
});

/** Words of about 40 % more letters, as another language may need. */
const longer = (text: string): string => text.replace(/\{\w+\}|\p{L}{2,}/gu, (word) => (word.startsWith("{") ? word : word + word.slice(-Math.max(1, Math.round(word.length * 0.4))).toLowerCase()));
const letters: Record<string, string> = { a: "а", b: "б", c: "с", d: "д", e: "е", f: "ф", g: "г", h: "х", i: "и", j: "й", k: "к", l: "л", m: "м", n: "н", o: "о", p: "п", q: "к", r: "р", s: "с", t: "т", u: "у", v: "в", w: "ш", x: "ж", y: "ы", z: "з" };
const cyrillic = (text: string): string => text.replace(/\{\w+\}|[a-z]/gi, (one) => (one.length > 1 ? one : one === one.toLowerCase() ? letters[one] : letters[one.toLowerCase()].toUpperCase()));

for (const [lang, sizes] of [["de", [[320, 640], [390, 844], [820, 1100], [1024, 700], [1366, 650], [1440, 900]]], ["uk", [[320, 640], [1440, 900]]]] as [string, number[][]][]) {
  for (const [width, height] of sizes) {
    test(`longer words in ${lang} at ${width}`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width, height });
      const words = old(lang);
      for (const key of fresh) words[key] ??= lang === "uk" ? cyrillic(longer(key)) : longer(key);
      await speak(page, lang, words);
      const wide: string[] = [];
      const look = async (name: string) => {
        await page.waitForTimeout(200);
        for (const one of [...(await overflow(page)), ...(await covered(page))]) wide.push(`${name}: ${one}`);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shoot(page, `long-${lang}-${width}-${name}`);
      };
      for (const [name, route] of [["home", "/"], ["lessons", "/lessons/#look"], ["library", "/library/"], ["privacy", "/privacy/"]]) {
        await open(page, route);
        await look(name);
      }
      await open(page, "/tester/");
      await look("tester");
      const phone = width < 700;
      if (phone) {
        const bar = page.locator("nav:has(button:nth-of-type(5)) > button");
        for (let nth = 1; nth < 5; nth++) {
          await bar.nth(nth).click();
          await look(`part-${nth + 1}`);
        }
        await bar.nth(0).click();
      } else {
        const tabs = page.locator("section [role=group] > button:has(> span)");
        for (const nth of [2, 3, 4]) {
          await tabs.nth(nth).click();
          await page.waitForTimeout(700);
          await look(`tab-${nth + 1}`);
        }
      }
      await page.locator("#pattern").fill("(\\w+\\s?)+$");
      await page.waitForTimeout(600);
      await look("warned");
      expect(wide).toEqual([]);
    });
  }
}
