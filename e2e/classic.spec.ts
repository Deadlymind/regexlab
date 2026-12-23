// Work that people begin in one design and look for in the other. Runs with both designs behind the real web server.
import { expect, type Page, test } from "@playwright/test";
import { listen, open, press, shows, stored } from "./both/steps";

// Both designs give the same names to the two fields and to the flags.
const pattern = (page: Page) => page.locator("#pattern");
const text = (page: Page) => page.locator("#test-text");
const flagsOf = (page: Page) => page.getByRole("group", { name: "Flags" }).getByRole("button", { pressed: true }).evaluateAll((all) => all.map((one) => (one.getAttribute("aria-label") ?? "").charAt(0)).join(""));
const flag = (page: Page, letter: string) => page.getByRole("group", { name: "Flags" }).getByRole("button", { name: new RegExp(`^${letter}[:,]`) });
/** The classic design writes its open work a moment after the last change. */
const written = (page: Page) => page.waitForTimeout(700);

async function write(page: Page, value: string, line: string): Promise<void> {
  await pattern(page).click();
  await pattern(page).fill(value);
  await text(page).fill(line);
}
async function saveThere(page: Page, name: string, value: string): Promise<void> {
  await open(page, "/tester/", "classic");
  await pattern(page).fill(value);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(`Saved “${name}” in this browser`)).toBeVisible();
  await written(page);
}
/** The names in the list of the new design, from top to bottom. */
async function listed(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  const list = page.getByRole("dialog", { name: "Saved patterns" });
  await expect(list).toBeVisible();
  const names = await list.getByRole("textbox", { name: "Name" }).evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value));
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  return names;
}

test("patterns saved in the classic design are there in the new one, and stay in both", async ({ page }) => {
  const faults = listen(page);
  const classic = async () => (await stored(page))["local regexlab:saved"];
  await saveThere(page, "Order numbers", "#\\d{5}");
  await saveThere(page, "Dates", "\\d{4}-\\d\\d");
  const first = await classic();

  await open(page, "/tester/", "new");
  expect(await listed(page)).toEqual(["Dates", "Order numbers"]);
  await write(page, "[a-z]+", "mine");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("combobox", { name: "Name" }).fill("Words");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  expect(await listed(page)).toEqual(["Words", "Dates", "Order numbers"]);
  // Deleted here, it stays over there.
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete Dates" }).click();
  await page.keyboard.press("Escape");
  // The classic design keeps its own list, letter by letter.
  expect(await classic()).toBe(first);

  // Later one more there: it arrives here, and nothing comes twice or comes back.
  await saveThere(page, "Prices", "\\d+,\\d\\d");
  await open(page, "/tester/", "new");
  expect(await listed(page)).toEqual(["Prices", "Words", "Order numbers"]);
  await page.reload();
  expect(await listed(page)).toEqual(["Prices", "Words", "Order numbers"]);

  // It is the whole pattern, with the text and the tests.
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await page.getByRole("dialog").getByRole("listitem").filter({ hasText: "#\\d{5}" }).getByRole("button", { name: "Load" }).click();
  await expect(pattern(page)).toHaveValue("#\\d{5}");
  await expect(text(page)).toHaveValue(/^Released 2024-03-15/);
  expect(faults).toEqual([]);
});

test("the open pattern goes along, and each design keeps its own", async ({ page }) => {
  const faults = listen(page);
  const classic = async () => (await stored(page))["local regexlab:draft"];
  await open(page, "/tester/", "classic");
  await write(page, "from (\\w+)", "from there\nand back");
  await flag(page, "i").click();
  await written(page);
  const first = await classic();
  expect(first).toContain("from there");

  // Nothing is open here yet, so it opens by itself.
  await open(page, "/tester/", "new");
  await expect(pattern(page)).toHaveValue("from (\\w+)");
  await expect(text(page)).toHaveValue("from there\nand back");
  expect(await flagsOf(page)).toBe("gi");
  // Untouched here, it follows what happens over there.
  await open(page, "/tester/", "classic");
  await text(page).fill("from there again");
  await written(page);
  await open(page, "/tester/", "new");
  await expect(text(page)).toHaveValue("from there again");

  // Once somebody works here it is only offered, and what is open here can be brought back.
  await write(page, "from (here)", "from here");
  await open(page, "/tester/", "classic");
  await expect(pattern(page)).toHaveValue("from (\\w+)");
  await expect(text(page)).toHaveValue("from there again");
  const second = await classic();
  await open(page, "/tester/", "new");
  await expect(pattern(page)).toHaveValue("from (here)");
  // Nothing has changed over there since, so nothing is offered.
  await written(page);
  await expect(page.getByText("You also changed this in the classic design.")).toHaveCount(0);
  expect(await classic()).toBe(second);
  await open(page, "/tester/", "classic");
  await pattern(page).fill("from (far)");
  await written(page);
  const third = await classic();
  await open(page, "/tester/", "new");
  await expect(page.getByText("You also changed this in the classic design.")).toBeVisible();
  await expect(pattern(page)).toHaveValue("from (here)");
  await page.getByRole("button", { name: "Open that version" }).click();
  await expect(pattern(page)).toHaveValue("from (far)");
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(pattern(page)).toHaveValue("from (here)");
  expect(await classic()).toBe(third);
  expect(faults).toEqual([]);
});

test("a shared link opens the same pattern in both designs, whichever has made it", async ({ page, browser }) => {
  const faults = listen(page);
  const line = "Grüße, 2 × 3 = 6 😀\n\tEnde";
  const link = async () => {
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const address = await page.getByRole("textbox", { name: "Share link" }).inputValue();
    await page.keyboard.press("Escape");
    return address;
  };
  const same = async (where: Page) => {
    await expect(pattern(where)).toHaveValue("(?<a>\\d) × (?<b>\\d)|ü");
    await expect(text(where)).toHaveValue(line);
    expect(await flagsOf(where)).toBe("gu");
    // The link is out of the address: a reload would bring back what has been changed since.
    await expect(where).toHaveURL((address) => address.hash === "" && address.search === "");
  };
  for (const design of ["classic", "new"] as const) {
    await open(page, "/tester/", design);
    await write(page, "(?<a>\\d) × (?<b>\\d)|ü", line);
    if (!(await flagsOf(page)).includes("u")) await flag(page, "u").click();
    const address = await link();
    expect(new URL(address).search).toBe(design === "new" ? "?look=new" : "");

    // Somebody who has never been here sees it in the design that it was made in.
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const guest = await context.newPage();
    await guest.goto(address);
    await shows(guest, design);
    await same(guest);
    await context.close();

    // Somebody who uses the other design sees the same there.
    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    const second = await other.newPage();
    const route = `/tester/${new URL(address).hash}`;
    await second.goto(new URL(design === "new" ? "/?look=classic" : "/?look=new-kept", address).href);
    await second.goto(new URL(route, address).href);
    await shows(second, design === "new" ? "classic" : "new");
    await same(second);
    await other.close();
  }
  expect(faults).toEqual([]);
});

test("the button that clears everything also clears the classic design", async ({ page }) => {
  await saveThere(page, "Order numbers", "#\\d{5}");
  await open(page, "/privacy/", "new");
  const region = page.getByRole("region", { name: "What is kept in this browser right now" });
  await expect(region).toContainText("Saved in the classic design");
  await expect(region).toContainText("Open in the classic design");
  await region.getByRole("button", { name: "Clear saved work" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear saved work" }).click();
  await expect(region.getByRole("button", { name: "Clear saved work" })).toBeDisabled();
  expect(Object.keys(await stored(page)).filter((name) => /:(saved|draft|patterns|lessons)$/.test(name))).toEqual([]);
  await open(page, "/tester/", "classic");
  await expect(pattern(page)).toHaveValue(/^\(\?<year>/);
});

test("the last letters before the button is pressed are not lost", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/tester/", "classic");
  await write(page, "last (\\d)", "");
  await written(page);
  await text(page).pressSequentially("the last 7");
  // At once: the classic design writes its open work only a moment after the last change.
  await press(page, "classic");
  await expect(pattern(page)).toHaveValue("last (\\d)");
  await expect(text(page)).toHaveValue("the last 7");
  await open(page, "/tester/", "classic");
  await expect(text(page)).toHaveValue("the last 7");
  expect(faults).toEqual([]);
});
