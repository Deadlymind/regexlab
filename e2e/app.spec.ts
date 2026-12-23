import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { png } from "./samples";
import { covered, overflow, settle, shoot, sizes, watch } from "./site";

/** Opens a page and waits until it listens. */
async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready");
}
/** Presses a button and gives back the file that it saves. */
async function saved(page: Page, act: () => Promise<unknown>): Promise<{ name: string; text: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  const bytes = await readFile(await download.path());
  return { name: download.suggestedFilename(), text: bytes.toString("utf8"), bytes };
}
const pattern = (page: Page) => page.getByRole("textbox", { name: "Pattern", exact: true });
const text = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const count = (page: Page) => page.getByRole("status").filter({ hasText: /match|Timed out|error|pattern yet/ }).first();
/** A picture for the eye, once everything that glides in has arrived. */
async function picture(page: Page, name: string, whole = false): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY).map((one) => one.finished.catch(() => undefined))));
  await shoot(page, name, whole);
}
/** Long enough for the draft to be written. */
const kept = (page: Page) => page.waitForTimeout(1100);

test.describe("home page", () => {
  test("the train runs by keyboard alone and arrives", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/");
    await settle(page);
    const told = page.locator("[data-tone]").first();
    await expect(told).toContainText("does not fit");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Step 16 of 27")).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText("Step 14 of 27")).toBeVisible();
    await page.keyboard.press("End");
    await expect(told).toHaveAttribute("data-tone", "arrived");
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible();
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Go", exact: true }).first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("what somebody types is drawn, run, and goes along to the tester", async ({ page }) => {
    await open(page, "/");
    await pattern(page).fill("b(an)+a");
    await page.getByRole("textbox", { name: "Text on the platform" }).fill("a banana");
    await expect(page.locator("[data-tone]").first()).toHaveAttribute("data-tone", "arrived");
    await picture(page, "home-own-pattern");
    await page.getByRole("link", { name: "Open in the tester" }).first().click();
    await expect(pattern(page)).toHaveValue("b(an)+a");
    await expect(text(page)).toHaveValue("a banana");
    await expect(count(page)).toContainText("1 match");
    expect(new URL(page.url()).hash).toBe("");
  });
});

for (const size of ["desktop", "phone"] as const) {
  test.describe(`tester on a ${size}`, () => {
    test.use({ viewport: sizes[size], ...(size === "phone" ? { hasTouch: true, isMobile: true } : {}) });
    const phone = size === "phone";
    const go = (page: Page, name: string) => (phone ? page.getByRole("navigation", { name: "Parts of the tester" }).getByRole("button", { name }) : page.getByRole("group", { name: "Results" }).getByRole("button", { name })).click();

    test("opens with a sample, takes a change back, and keeps the work", async ({ page }) => {
      const problems = watch(page);
      await open(page, "/tester/");
      await expect(count(page)).toContainText("3 matches");
      await picture(page, `tester-start-${size}`);
      await pattern(page).fill(String.raw`\d+`);
      await expect(count(page)).toContainText("18 matches");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(count(page)).toContainText("3 matches");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      await expect(count(page)).toContainText("18 matches");
      await text(page).fill("room 12, floor 3");
      await expect(count(page)).toContainText("2 matches");
      await kept(page);
      await page.reload();
      await expect(pattern(page)).toHaveValue(String.raw`\d+`);
      await expect(text(page)).toHaveValue("room 12, floor 3");
      await expect(count(page)).toContainText("2 matches");
      expect(await overflow(page)).toEqual([]);
      expect(problems).toEqual([]);
    });

    test("the matches leave as a table and as JSON, the line as a drawing and a picture", async ({ page }) => {
      await open(page, "/tester/");
      await expect(count(page)).toContainText("3 matches");
      const pick = async (name: string) => {
        await page.getByRole("button", { name: "Export" }).click();
        await page.getByRole("button", { name }).click();
      };
      const table = await saved(page, () => pick("Matches as a table (CSV)"));
      expect(table.name).toBe("matches.csv");
      expect(table.text).toBe("\ufeffmatch,start,end,text,year,month,day\r\n1,9,19,2024-03-15,2024,03,15\r\n2,29,39,2024-04-02,2024,04,02\r\n3,101,111,2025-01-31,2025,01,31\r\n");
      const json = await saved(page, () => pick("Matches as JSON"));
      const read = JSON.parse(json.text) as { flags: string; matches: { start: number; text: string; groups: { name: string; text: string; start: number }[] }[] };
      expect(read.flags).toBe("g");
      expect(read.matches.map((match) => match.text)).toEqual(["2024-03-15", "2024-04-02", "2025-01-31"]);
      expect(read.matches[2].groups[1]).toMatchObject({ name: "month", text: "01", start: 106 });
      const svg = await saved(page, () => pick("Line as a drawing (SVG)"));
      expect(svg.name).toBe("pattern as a line.svg");
      expect(svg.text).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(svg.text).toContain("group 1 “year”");
      expect(svg.text.match(/@font-face/g)).toHaveLength(2);
      const png = await saved(page, () => pick("Line as a picture (PNG)"));
      expect(png.bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
      expect(png.bytes.readUInt32BE(16)).toBeGreaterThan(800);
    });

    test("a pattern without an end is stopped, and the page stays awake", async ({ page }) => {
      await open(page, "/tester/");
      await pattern(page).fill("(a+)+b");
      await text(page).fill("a".repeat(40));
      await expect(page.getByRole("heading", { name: "Matching was stopped after 2 seconds" })).toBeVisible({ timeout: 8000 });
      await picture(page, `tester-stopped-${size}`);
      await pattern(page).fill("a+");
      await expect(count(page)).toContainText("1 match", { timeout: 3000 });
    });

    test("each part of the tester has its place", async ({ page }) => {
      await open(page, "/tester/");
      await expect(count(page)).toContainText("3 matches");
      if (phone) {
        await go(page, "Line");
        const depart = page.getByRole("button", { name: "Go", exact: true });
        await expect(depart).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole("button", { name: "Next match" })).toBeInViewport({ ratio: 1 });
        await expect(pattern(page)).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        // The last letter of the match is on the platform, too.
        await expect(page.locator('[data-at="18"]')).toBeInViewport({ ratio: 1 });
        await picture(page, "tester-line-phone");
        // The line is higher than its box: from the depot to the last stop the train stays in sight.
        const box = page.locator("[data-scrolls]");
        expect(await box.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(100);
        await depart.click();
        await expect(page.getByText("Arrived after 20 steps.")).toBeHidden();
        await expect(page.getByText("Arrived after 20 steps.")).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(500);
        const inside = await box.evaluate((element) => {
          const [frame, engine] = [element.getBoundingClientRect(), element.querySelector("[data-engine]")?.getBoundingClientRect()];
          return engine !== undefined && engine.top >= frame.top && engine.bottom <= frame.bottom;
        });
        expect(inside).toBe(true);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await picture(page, "tester-line-phone-end");
      }
      await go(page, "Explanation");
      await expect(page.getByText(/named .?year/).first()).toBeVisible();
      await picture(page, `tester-explanation-${size}`);
      expect(await covered(page)).toEqual([]);
      await go(page, "Tests");
      await expect(page.getByText("4 of 4 passing").last()).toBeVisible();
      await page.getByRole("textbox", { name: "Test 3 text" }).fill("on 2024-12-01");
      await expect(page.getByText("3 of 4 passing").last()).toBeVisible();
      await picture(page, `tester-tests-${size}`);
      await go(page, "Code");
      await expect(page.getByRole("button", { name: /Python/ })).toBeVisible();
      await page.getByRole("button", { name: /Python/ }).click();
      await expect(page.locator("pre code")).toContainText("import re");
      await picture(page, `tester-code-${size}`);
      expect(await overflow(page)).toEqual([]);
    });
  });
}

test("examples are made from the pattern and become tests", async ({ page }) => {
  await open(page, "/tester/");
  await page.getByRole("group", { name: "Results" }).getByRole("button", { name: "Tests" }).click();
  const examples = page.getByRole("region", { name: "Examples from the pattern" });
  await expect(examples.getByRole("heading", { name: "These nearly match" })).toBeVisible();
  const lists = examples.getByRole("list");
  await expect(lists.first().getByRole("listitem")).toHaveCount(6);
  for (const line of await lists.first().getByRole("listitem").allInnerTexts()) expect(line.trim()).toMatch(/\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/);
  const first = await lists.first().getByRole("listitem").first().innerText();
  await examples.getByRole("button", { name: "Another batch" }).click();
  await expect(lists.first().getByRole("listitem").first()).not.toHaveText(first);
  const near = await lists.last().getByRole("listitem").count();
  await examples.getByRole("button", { name: "Add all as tests" }).click();
  await expect(page.getByText(`${10 + near} of ${10 + near} passing`).last()).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(page.getByText("4 of 4 passing").last()).toBeVisible();
  await examples.getByRole("button", { name: "Send the train along this line" }).last().click();
  await expect(page.getByText("Another text is running")).toBeVisible();
});

test("a pattern takes five hundred tests, and says what it leaves out", async ({ page }) => {
  await open(page, "/tester/");
  const results = page.getByRole("group", { name: "Results" });
  await results.getByRole("button", { name: "Tests" }).click();
  const rows = page.getByRole("textbox", { name: /^Test \d+ text$/ });
  await expect(rows).toHaveCount(4);
  await page.getByRole("button", { name: "Must match", exact: true }).click();
  await expect(rows).toHaveCount(5);
  await rows.last().evaluate((field) => {
    const data = new DataTransfer();
    data.setData("text/plain", Array.from({ length: 600 }, (_, nth) => `line ${nth + 1}`).join("\n"));
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(rows).toHaveCount(500);
  await expect(rows.last()).toHaveValue("line 496");
  const message = page.locator(".k-toast").filter({ hasText: "A pattern can have up to 500 tests" });
  await expect(message).toContainText("104 lines were left out.");
  await picture(page, "tests-full");
  // A row of its own has no room either, and nothing got lost with it.
  await page.getByRole("button", { name: "Must not match", exact: true }).click();
  await expect(message).toBeVisible();
  await expect(message).not.toContainText("left out");
  await expect(rows).toHaveCount(500);

  // What was saved comes back whole, also when it is read from the storage again.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("combobox", { name: "Name" }).fill("Many");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Load" }).click();
  await results.getByRole("button", { name: "Tests" }).click();
  await expect(rows).toHaveCount(500);
  await expect(rows.last()).toHaveValue("line 496");
});

test("the load test tells a runaway from a pattern that holds", async ({ page }) => {
  await open(page, "/tester/");
  await page.getByRole("group", { name: "Results" }).getByRole("button", { name: "Checks" }).click();
  const load = page.getByRole("region", { name: "Load test" });
  await expect(load.getByText("Nothing in this pattern repeats more or less often")).toBeVisible();
  await pattern(page).fill("^\\w+$");
  await expect(load.getByRole("heading", { name: "Holds under load" })).toBeVisible();
  await pattern(page).fill("^(\\w+\\s?)*$");
  await expect(load.getByRole("heading", { name: "Runs away" })).toBeVisible();
  await expect(load.getByText(/takes about 2 times the steps/)).toBeVisible();
  await picture(page, "tester-load-test");
  await load.getByRole("button", { name: "Try it in this browser" }).click();
  await expect(page.getByRole("heading", { name: "Matching was stopped after 2 seconds" })).toBeVisible({ timeout: 8000 });
});

test("the windows of the tester", async ({ page }) => {
  await open(page, "/tester/");
  await page.getByRole("button", { name: "Library" }).click();
  await expect(page.getByRole("dialog", { name: "Pattern library" })).toBeVisible();
  await picture(page, "tester-library");
  await page.getByRole("dialog").getByRole("searchbox").fill("semver");
  await page.getByRole("dialog").getByRole("button", { name: /^Load/ }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pattern(page)).not.toHaveValue(/year/);
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(pattern(page)).toHaveValue(/year/);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("combobox", { name: "Name" }).fill("My dates");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Name" })).toHaveValue("My dates");
  // A stray key must not rename the first pattern.
  await expect(page.getByRole("dialog").getByRole("button", { name: "Load" })).toBeFocused();
  await picture(page, "tester-saved");
  await page.getByRole("dialog").getByRole("button", { name: "Delete My dates" }).click();
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Name" })).toHaveValue("My dates");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Export" }).click();
  await picture(page, "tester-export");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "Share link" }).inputValue();
  expect(link).toMatch(/\/tester\/\?look=new#s=1\.[\w-]+$/);
  await picture(page, "tester-share");
  const other = await page.context().browser()!.newContext();
  const second = await other.newPage();
  await open(second, link);
  await expect(pattern(second)).toHaveValue(/year/);
  await expect(count(second)).toContainText("3 matches");
  await other.close();
});

test("a pattern is made from two marked pieces of the text", async ({ page }) => {
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  await text(page).fill("Order AB-1234 and order XY-77 but not ab-12, see page 1234.");
  await page.getByRole("button", { name: "From examples" }).click();
  const window_ = page.getByRole("dialog", { name: "A pattern from examples" });
  const field = window_.getByRole("textbox", { name: "Your text, to mark pieces in" });
  await expect(field).toBeFocused();
  const select = async (piece: string) => {
    await field.evaluate((element: HTMLTextAreaElement, wanted) => {
      const start = element.value.indexOf(wanted);
      element.focus();
      element.setSelectionRange(start, start + wanted.length);
    }, piece);
    await field.press("Enter");
    await expect(window_.getByRole("button", { name: `Remove the mark from “${piece}”` })).toBeVisible();
  };
  await select("AB-1234");
  await expect(window_.getByRole("radio")).not.toHaveCount(0);
  await select("XY-77");
  await expect(window_.getByRole("status")).toHaveText("It finds your 2 pieces and nothing else.");
  await expect(window_.getByRole("button", { name: "Use this pattern" })).toBeEnabled();
  await picture(page, "tester-from-examples");
  await window_.getByRole("button", { name: "Use this pattern" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pattern(page)).toHaveValue(String.raw`[A-Z]{2}-\d{2,4}`);
  await expect(count(page)).toContainText("2 matches");
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(pattern(page)).toHaveValue(/year/);
});

for (const size of ["desktop", "phone"] as const) {
  test.describe(`lessons on a ${size}`, () => {
    test.use({ viewport: sizes[size], ...(size === "phone" ? { hasTouch: true, isMobile: true } : {}) });

    test("a puzzle is solved, kept, and put back", async ({ page }) => {
      const problems = watch(page);
      await open(page, "/lessons/");
      await settle(page);
      await picture(page, `lessons-start-${size}`);
      const status = page.locator("#lesson-status");
      await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("Plain letters");
      const field = page.getByRole("textbox", { name: "Pattern", exact: true });
      await field.fill("ca");
      await expect(status).toHaveText("6 of 7 are right.");
      // All lines that are shown are right. Another one turns up that is not.
      await field.fill("c.t");
      await expect(status).toHaveText("7 of 8 are right.");
      await expect(page.getByRole("button", { name: /cut.*passes/ })).toBeVisible();
      await picture(page, `lessons-late-${size}`);
      await field.fill("cat");
      await expect(status).toHaveText("Solved.");
      await expect(page.getByRole("button", { name: /^Right ?cut/ })).toBeVisible();
      await picture(page, `lessons-solved-${size}`);
      await page.getByRole("link", { name: "Next: Any character" }).click();
      await expect(page).toHaveURL(/\/lessons\/#dot$/);
      await expect(field).toHaveValue("bag");
      await page.getByRole("button", { name: "Hint" }).click();
      await expect(page.getByText("Put the dot where the letters differ.")).toBeVisible();
      await field.fill("b.g");
      await expect(status).toHaveText("Solved.");
      await kept(page);
      await page.goto("/lessons/");
      await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready");
      // Without an address, the first lesson that is not solved yet.
      await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("A real dot");
      await expect(page.getByText("2 of 20 solved")).toBeVisible();
      await page.goto("/lessons/#runaway");
      await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("runaway", { ignoreCase: true });
      await expect(status).toHaveText("4 of 5 are right.");
      await picture(page, `lessons-runaway-${size}`, true);
      if (size === "desktop") {
        await page.getByRole("button", { name: "Start again" }).click();
        await expect(page.getByText("0 of 20 solved")).toBeVisible();
        await page.getByRole("button", { name: "Undo", exact: true }).last().click();
        await expect(page.getByText("2 of 20 solved")).toBeVisible();
        // As many cats as wanted, but not the right ones.
        await page.goto("/lessons/#words");
        await field.fill("cat(?=a|, and)");
        await expect(status).toHaveText("0 of 2 are right.");
        await expect(page.locator('mark[data-right="false"]')).toHaveText(["cat", "cat"]);
        await field.fill("\\bcat\\b");
        await expect(status).toHaveText("Solved.");
      }
      expect(await covered(page)).toEqual([]);
      expect(await overflow(page)).toEqual([]);
      expect(problems).toEqual([]);
    });
  });
}

test("a text file is opened, whatever wrote it, and a picture is turned away", async ({ page }) => {
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  const choose = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open a file" }).click()]);
    await chooser.setFiles(file);
  };
  await choose({ name: "termine.txt", mimeType: "text/plain", buffer: Buffer.from("\ufeffGrüße vom 2026-12-24\r\nund 2027-01-01", "utf16le") });
  await expect(text(page)).toHaveValue("Grüße vom 2026-12-24\nund 2027-01-01");
  await expect(count(page)).toContainText("2 matches");
  await choose(png());
  await expect(page.getByText("picture.png is not a file this app can open.")).toBeVisible();
  // A name alone proves nothing: this one says that it is text.
  await choose({ ...png(), name: "notes.txt", mimeType: "text/plain" });
  await expect(page.getByText("“notes.txt” is not a text file")).toBeVisible();
  await expect(text(page)).toHaveValue("Grüße vom 2026-12-24\nund 2027-01-01");
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(count(page)).toContainText("3 matches");
});

test("a slow line is not taken for a slow pattern", async ({ page }) => {
  // The program of the worker needs longer to load than a search may take.
  let held = 0;
  await page.route("**/turbopack-worker-*", async (route) => {
    held += 1;
    await new Promise((resolve) => setTimeout(resolve, 3500));
    await route.continue().catch(() => undefined);
  });
  const said: string[] = [];
  await open(page, "/tester/");
  const status = page.getByRole("status").filter({ hasText: /match|Timed|error/i }).first();
  const until = Date.now() + 3200;
  while (Date.now() < until) {
    said.push((await status.textContent()) ?? "");
    await page.waitForTimeout(150);
  }
  expect(said).toContain("Matching…");
  await expect(count(page)).toContainText("3 matches");
  expect(held).toBeGreaterThan(0);
  expect(said.filter((words) => /Timed out|error/.test(words))).toEqual([]);
  // Next.js has an empty one of its own on every page.
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
});

test("where no worker starts, the page says so and goes on", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException("Workers are not allowed here.", "SecurityError");
      }
    } as unknown as typeof Worker;
  });
  const problems = watch(page);
  await open(page, "/tester/");
  await expect(page.getByRole("alert").filter({ hasText: "The search did not work" })).toBeVisible();
  // A pattern that would run for ever on the page itself: everything but the search still answers.
  await pattern(page).fill("(a+)+b");
  await text(page).fill("a".repeat(40));
  await expect(page.locator("#pattern-hint")).toBeVisible();
  await picture(page, "no-worker");
  await page.getByRole("group", { name: "Results" }).getByRole("button", { name: /Checks/ }).click();
  await expect(page.getByText("This did not work. Reload the page to try again.").first()).toBeVisible();
  await open(page, "/lessons/");
  await page.getByRole("textbox", { name: "Pattern", exact: true }).fill("cat");
  await expect(page.locator("#lesson-status")).toHaveText("The search did not work. Reload the page to try again.");
  await open(page, "/");
  await pattern(page).fill("b(an)+a");
  await expect(page.locator("[data-tone]").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a result that no browser can hold is no error of the pattern", async ({ page }) => {
  await open(page, "/tester/");
  await pattern(page).fill("a");
  await text(page).fill("a".repeat(40_000));
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await page.getByRole("textbox", { name: "Replace with" }).fill("$`");
  await expect(page.getByText("The result is too long for a browser to hold.")).toBeVisible({ timeout: 15_000 });
  await expect(count(page)).toContainText("40,000 matches");
});

test("everything that was kept can be cleared", async ({ page }) => {
  // The classic design keeps its work at the same address, under names of its own.
  await open(page, "/faq/");
  await page.evaluate(() => {
    const state = { pattern: "classic secret", flags: "g", text: "its text", mode: "match", replacement: "", template: "", tests: [] };
    localStorage.setItem("regexlab:draft", JSON.stringify(state));
    localStorage.setItem("regexlab:saved", JSON.stringify([{ id: "c1", name: "Their secret", savedAt: 1.76e12, state }]));
  });
  await open(page, "/lessons/#dot");
  await page.getByRole("textbox", { name: "Pattern", exact: true }).fill("b.g");
  await expect(page.locator("#lesson-status")).toHaveText("Solved.");
  await open(page, "/tester/");
  await pattern(page).fill("secret\\d+");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("combobox", { name: "Name" }).fill("My secret");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await kept(page);
  await open(page, "/privacy/");
  const stored = page.getByRole("region", { name: "What is kept in this browser right now" });
  await expect(stored).toContainText("secret\\d+");
  await expect(stored).toContainText("My secret");
  await expect(stored).toContainText("Open in the classic design");
  await expect(stored).toContainText("classic secret");
  await expect(stored).toContainText("Saved in the classic design");
  await picture(page, "privacy-kept");
  await expect(stored).toContainText("1 solved");
  await stored.getByRole("button", { name: "Clear saved work" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear saved work" }).dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(stored.getByRole("button", { name: "Clear saved work" })).toBeDisabled();
  // Nothing of it is left, wherever it may have been.
  const left = await page.evaluate(async () => {
    const found = Object.entries(localStorage).map((entry) => entry.join(" "));
    for (const { name } of await indexedDB.databases()) {
      const base = await new Promise<IDBDatabase>((done, failed) => {
        const request = indexedDB.open(name ?? "");
        request.onsuccess = () => done(request.result);
        request.onerror = () => failed(request.error);
      });
      for (const store of base.objectStoreNames) {
        const all = await new Promise<unknown[]>((done) => {
          const request = base.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => done(request.result);
        });
        found.push(...all.map((one) => JSON.stringify(one)));
      }
      base.close();
    }
    return found.filter((one) => /secret|b\.g/i.test(one));
  });
  expect(left).toEqual([]);
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
});

test("work in two tabs is not lost", async ({ page, context }) => {
  await open(page, "/tester/");
  const other = await context.newPage();
  await open(other, "/tester/");
  // What changes in the first second after opening counts as the page's own doing.
  await page.waitForTimeout(1200);
  await pattern(page).fill("first");
  await kept(page);
  await pattern(other).fill("second");
  await kept(other);
  await page.reload();
  await expect(pattern(page)).toHaveValue("second");
  // The other one was set aside, and a message offers it.
  await page.getByRole("button", { name: "Show the other one" }).first().click();
  await expect(pattern(page)).toHaveValue("first");
});

for (const lang of ["de", "uk", "ar"]) {
  test(`the smallest phone holds everything in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const wide: string[] = [];
    for (const route of ["/", "/tester/", "/lessons/#look", "/library/"]) {
      await page.goto(route.replace("#", `?lang=${lang}#`) + (route.includes("#") ? "" : `?lang=${lang}`));
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted && document.documentElement.dataset.loadout === "ready", lang);
      await settle(page);
      for (const one of [...(await overflow(page)), ...(await covered(page))]) wide.push(`${route} ${one}`);
      await picture(page, `small-${lang}-${route.replace(/\W+/g, "") || "home"}`);
    }
    await page.goto(`/tester/?lang=${lang}`);
    const bar = page.locator("nav:has(button:nth-of-type(5)) > button");
    for (let nth = 0; nth < 5; nth++) {
      await bar.nth(nth).click();
      for (const one of await overflow(page)) wide.push(`part ${nth + 1}: ${one}`);
      await picture(page, `small-${lang}-part-${nth + 1}`);
    }
    // The curve ends on the right in every language, and so does its hand.
    await bar.nth(1).click();
    const range = page.locator("svg ~ input[type=range]");
    await expect(range).toHaveValue((await range.getAttribute("max")) ?? "");
    expect(await range.evaluate((element) => element.getBoundingClientRect().right - (element.parentElement?.querySelector("svg + span")?.getBoundingClientRect().right ?? 0))).toBeLessThan(8);
    // An error takes room from the line, and pushes nothing over the foot of the page.
    await page.locator("#pattern").fill("(?<year>\\d{4})-(?<month");
    await page.waitForTimeout(400);
    const [board, foot] = await page.evaluate(() => [[...document.querySelectorAll("main section")].filter((one) => one.getClientRects().length).at(-1)?.getBoundingClientRect().bottom ?? 0, document.querySelector("body footer")?.getBoundingClientRect().top ?? 0]);
    expect(board).toBeLessThanOrEqual(foot + 1);
    await picture(page, `small-${lang}-line-error`);
    expect(wide).toEqual([]);
  });
}

test("no word of a heading or a button is cut in two on phones", async ({ page }) => {
  test.setTimeout(120_000);
  const cut: string[] = [];
  for (const lang of ["de", "ru", "uk", "pl", "fr"]) {
    for (const route of ["/tester/", "/library/", "/cheatsheet/", "/faq/", "/privacy/"]) {
      await page.goto(`${route}?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted && document.documentElement.dataset.loadout === "ready", lang);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 700 });
        await page.waitForTimeout(120);
        const words = await page.evaluate(() => {
          const found: string[] = [];
          for (const element of document.querySelectorAll("h1, h2, h3, main button, main label")) {
            // Names that are only read out have no width.
            if (element.getBoundingClientRect().width < 4 || element.closest("[translate=no]:not(html)")) continue;
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (node.parentElement?.closest("code, [translate=no]:not(html)")) continue;
              for (const word of (node.nodeValue ?? "").matchAll(/\p{L}{2,}/gu)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                if (new Set([...range.getClientRects()].filter((one) => one.width > 0).map((one) => Math.round(one.top))).size > 1) found.push(word[0]);
              }
            }
          }
          return found;
        });
        for (const word of words) cut.push(`${lang} ${width} ${route} ${word}`);
      }
    }
  }
  expect(cut).toEqual([]);
});

test("a phone held sideways, for the eye", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const wide: string[] = [];
  for (const [name, route] of [["home", "/"], ["tester", "/tester/"], ["lessons", "/lessons/"], ["library", "/library/"]]) {
    await open(page, route);
    await settle(page);
    for (const one of [...(await overflow(page)), ...(await covered(page))]) wide.push(`${route} ${one}`);
    await picture(page, `sideways-${name}`);
    if (name !== "tester") continue;
    // The buttons of the line stand above the drawing, never on it.
    const [buttons, drawing] = await page.evaluate(() => [document.querySelector("[aria-label='Open full size']")?.getBoundingClientRect().bottom ?? 0, document.querySelector("[data-scrolls]")?.getBoundingClientRect().top ?? 0]);
    expect(buttons).toBeGreaterThan(100);
    expect(buttons).toBeLessThanOrEqual(drawing + 1);
  }
  expect(wide).toEqual([]);
});

test("a small laptop shows the whole railway at once", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await open(page, "/");
  await settle(page);
  await expect(page.getByRole("button", { name: "Go", exact: true }).first()).toBeInViewport({ ratio: 1 });
  await picture(page, "laptop-home");
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  await expect(page.getByRole("button", { name: "Go", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Arrived after 20 steps.")).toBeInViewport({ ratio: 1 });
  await picture(page, "laptop-tester");
  await open(page, "/lessons/#again");
  await picture(page, "laptop-lessons");
});

test("the long panes, for the eye", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  const part = (name: string) => page.getByRole("group", { name: "Results" }).getByRole("button", { name }).click();
  await part("Tests");
  await expect(page.getByRole("heading", { name: "These nearly match" })).toBeVisible();
  await picture(page, "whole-tests", true);
  await pattern(page).fill("^(\\w+\\s?)*$");
  await part("Checks");
  await expect(page.getByRole("heading", { name: "Runs away" })).toBeVisible();
  await picture(page, "whole-checks", true);
});

test("pointing at a part lights it up in the pattern, on the line and in the explanation", async ({ page }) => {
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  await page.getByRole("group", { name: "Results" }).getByRole("button", { name: "Explanation" }).click();
  const lit = page.locator("svg [data-lit]");
  await expect(lit).toHaveCount(0);
  // Whatever is pointed at below has to be in the window already, or the test scrolls there by itself.
  await page.getByRole("button", { name: /named .month/ }).scrollIntoViewIfNeeded();
  const top = await page.evaluate(() => window.scrollY);

  // In the pattern: the {4} after \d.
  const spot = await page.locator("pre [data-at]").filter({ hasText: "{4}" }).first().boundingBox();
  if (!spot) throw new Error("no {4}");
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(page.locator("#pattern-hint")).toContainText("exactly 4 times");
  await expect(lit).not.toHaveCount(0);
  await expect(page.getByRole("region", { name: "Results" }).getByRole("button", { pressed: true, name: /exactly 4 times/ })).toBeVisible();
  await picture(page, "tester-pointing");

  // In the explanation: the month.
  await page.getByRole("button", { name: /named .month/ }).hover();
  await expect(page.locator("pre [data-lit]").first()).toBeVisible();
  await expect(page.locator("#pattern-hint")).toContainText("month");
  expect(await page.evaluate(() => window.scrollY)).toBe(top);

  // Nothing stays lit once the pointer has left.
  await page.mouse.move(2, 2);
  await expect(lit).toHaveCount(0);
});

test("Undo in a message takes back what the message names, and nothing else", async ({ page }) => {
  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(pattern(page)).toHaveValue("");
  const message = (what: string) => page.locator(".k-toast").filter({ hasText: what });
  await message("Cleared the pattern").getByRole("button", { name: "Undo" }).click();
  await expect(pattern(page)).toHaveValue(/year/);
  await expect(count(page)).toContainText("3 matches");
  // After the next change the button would take back something else, so the message is gone by then.
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(message("Cleared the pattern")).toHaveCount(1);
  await pattern(page).pressSequentially("ab");
  await expect(message("Cleared the pattern")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(pattern(page)).toHaveValue("");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(pattern(page)).toHaveValue(/year/);

  // A saved pattern that gets replaced comes back, too.
  const save = async (value: string) => {
    await pattern(page).fill(value);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("combobox", { name: "Name" }).fill("Order");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await save("one");
  await save("two");
  await message("Replaced “Order”").getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("dialog").getByRole("listitem")).toContainText("one");
});

test("a double click does what one click does", async ({ page }) => {
  await open(page, "/");
  await settle(page);
  await page.getByRole("button", { name: "Go", exact: true }).first().dblclick();
  await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible();

  await open(page, "/tester/");
  await expect(count(page)).toContainText("3 matches");
  const flags = page.getByRole("group", { name: "Flags" }).getByRole("button", { pressed: true });
  await expect(flags).toHaveCount(1);
  await page.getByRole("button", { name: "Export" }).click();
  // Where an entry lies over one of the flags, the second click would switch that flag.
  const entry = await page.getByRole("button", { name: "Matches as JSON" }).boundingBox();
  const flag = await page.getByRole("group", { name: "Flags" }).getByRole("button").last().boundingBox();
  if (!entry || !flag) throw new Error("nothing to click on");
  const [top, bottom] = [Math.max(entry.y, flag.y), Math.min(entry.y + entry.height, flag.y + flag.height)];
  expect(bottom - top).toBeGreaterThan(4);
  const spot = [flag.x + flag.width / 2, (top + bottom) / 2] as const;
  let files = 0;
  page.on("download", () => (files += 1));
  await page.mouse.dblclick(...spot);
  await page.waitForTimeout(800);
  expect(files).toBe(1);
  await expect(flags).toHaveCount(1);
  // A moment later the same place can be clicked.
  await page.mouse.click(...spot);
  await expect(flags).toHaveCount(2);
});

test("a file holds what the pattern finds now, not what the page still shows", async ({ page }) => {
  await open(page, "/tester/");
  const [slow, line] = ["(a+)+b|c", `${"a".repeat(25)}c`];
  await pattern(page).fill("a");
  await text(page).fill(line);
  await expect(count(page)).toContainText("25 matches");
  await page.getByRole("button", { name: "Export" }).click();
  // The menu stays open while the pattern changes under it.
  await pattern(page).evaluate((field: HTMLTextAreaElement, value) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, slow);
  const table = await saved(page, () => page.getByRole("button", { name: "Matches as a table (CSV)" }).click());
  expect(table.text).toBe("\ufeffmatch,start,end,text,group 1\r\n1,25,26,c,\r\n");
});

test("a reload right after typing loses nothing", async ({ page }) => {
  await open(page, "/tester/");
  await page.waitForTimeout(1200);
  await text(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("typed just now");
  await page.reload();
  await expect(text(page)).toHaveValue("typed just now");
});

test("very much and very long things have room", async ({ page }) => {
  const long = "Bestellnummern_aus_dem_Warenlager_in_Niederoesterreich_seit_2019";
  await page.addInitScript((name) => {
    const state = { pattern: `(?<${name}>\\w+)-\\d{4}`, flags: "g", text: "ab-1234", mode: "match", replacement: "", template: "", tests: [] };
    localStorage.setItem("regexlab:saved", JSON.stringify(Array.from({ length: 200 }, (_, index) => ({ id: `t${index}`, name: `${index + 1} ${name}`, savedAt: 1.76e12 + index * 6e7, state }))));
  }, long);
  const wide: string[] = [];
  for (const size of ["phone", "desktop"] as const) {
    await page.setViewportSize(sizes[size]);
    await open(page, "/tester/");
    if (size === "phone") await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Saved", exact: true }).click();
    const list = page.getByRole("dialog", { name: "Saved patterns" });
    await expect(list.getByRole("listitem")).toHaveCount(200);
    for (const one of await overflow(page)) wide.push(`${size} saved: ${one}`);
    await picture(page, `many-saved-${size}`);
    await list.getByRole("button", { name: "Load" }).first().click();
    await expect(count(page)).toContainText("1 match");
    for (const one of await overflow(page)) wide.push(`${size} tester: ${one}`);
    await picture(page, `long-name-${size}`);
    // A pattern of two thousand characters stays in its field.
    await pattern(page).fill(Array.from({ length: 180 }, (_, index) => `word${index}|`).join("") + "end");
    await expect(count(page)).toContainText("0 matches");
    const height = await pattern(page).evaluate((field) => field.parentElement?.clientHeight ?? 0);
    expect(height).toBeLessThan(200);
    for (const one of await overflow(page)) wide.push(`${size} long pattern: ${one}`);
    await picture(page, `long-pattern-${size}`);
  }
  expect(wide).toEqual([]);
});
