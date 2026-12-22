import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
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
    await shoot(page, "home-own-pattern");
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
      await shoot(page, `tester-start-${size}`);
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
      await shoot(page, `tester-stopped-${size}`);
      await pattern(page).fill("a+");
      await expect(count(page)).toContainText("1 match", { timeout: 3000 });
    });

    test("each part of the tester has its place", async ({ page }) => {
      await open(page, "/tester/");
      await expect(count(page)).toContainText("3 matches");
      if (phone) {
        await go(page, "Line");
        await expect(page.getByRole("button", { name: "Go", exact: true })).toBeVisible();
        await shoot(page, "tester-line-phone");
      }
      await go(page, "Explanation");
      await expect(page.getByText(/named .?year/).first()).toBeVisible();
      await shoot(page, `tester-explanation-${size}`);
      expect(await covered(page)).toEqual([]);
      await go(page, "Tests");
      await expect(page.getByText("4 of 4 passing").last()).toBeVisible();
      await page.getByRole("textbox", { name: "Test 3 text" }).fill("on 2024-12-01");
      await expect(page.getByText("3 of 4 passing").last()).toBeVisible();
      await shoot(page, `tester-tests-${size}`);
      await go(page, "Code");
      await expect(page.getByRole("button", { name: /Python/ })).toBeVisible();
      await page.getByRole("button", { name: /Python/ }).click();
      await expect(page.locator("pre code")).toContainText("import re");
      await shoot(page, `tester-code-${size}`);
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
  await expect(page.getByText("One line on its own")).toBeVisible();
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
  await shoot(page, "tester-load-test");
  await load.getByRole("button", { name: "Try it in this browser" }).click();
  await expect(page.getByRole("heading", { name: "Matching was stopped after 2 seconds" })).toBeVisible({ timeout: 8000 });
});

test("the windows of the tester", async ({ page }) => {
  await open(page, "/tester/");
  await page.getByRole("button", { name: "Library" }).click();
  await expect(page.getByRole("dialog", { name: "Pattern library" })).toBeVisible();
  await shoot(page, "tester-library");
  await page.getByRole("dialog").getByRole("searchbox").fill("semver");
  await page.getByRole("dialog").getByRole("button", { name: /^Load/ }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pattern(page)).not.toHaveValue(/year/);
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(pattern(page)).toHaveValue(/year/);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("My dates");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Name" })).toHaveValue("My dates");
  await shoot(page, "tester-saved");
  await page.getByRole("dialog").getByRole("button", { name: "Delete My dates" }).click();
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Name" })).toHaveValue("My dates");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Export" }).click();
  await shoot(page, "tester-export");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "Share link" }).inputValue();
  await shoot(page, "tester-share");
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
  await expect(window_.getByText("finds your 2 pieces and nothing else").first()).toBeVisible();
  await shoot(page, "tester-from-examples");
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
      await shoot(page, `lessons-start-${size}`);
      const status = page.locator("#lesson-status");
      await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("Plain letters");
      const field = page.getByRole("textbox", { name: "Pattern", exact: true });
      await field.fill("ca");
      await expect(status).toContainText("of 6 are right");
      await field.fill("cat");
      await expect(status).toHaveText("Solved.");
      await shoot(page, `lessons-solved-${size}`);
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
      await shoot(page, `lessons-runaway-${size}`, true);
      if (size === "desktop") {
        await page.getByRole("button", { name: "Start again" }).click();
        await expect(page.getByText("0 of 20 solved")).toBeVisible();
        await page.getByRole("button", { name: "Undo", exact: true }).last().click();
        await expect(page.getByText("2 of 20 solved")).toBeVisible();
      }
      expect(await covered(page)).toEqual([]);
      expect(await overflow(page)).toEqual([]);
      expect(problems).toEqual([]);
    });
  });
}
