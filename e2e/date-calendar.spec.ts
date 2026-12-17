import { expect, test, type Page } from "@playwright/test";

const SHOTS = "test-results/screens";

/** A calendar button, e.g. "Monday, December 21, 2026, fully booked". */
const days = (page: Page, note = "") => page.getByRole("gridcell").getByRole("button", { name: new RegExp(`\\d{4}${note}$`) }).filter({ visible: true });

test("a guest picks dates on the calendar and gets results", async ({ page }) => {
  await page.goto("/p/demo-beach-resort");
  await expect(page.getByText("Pick your check-in date.")).toBeVisible();
  // A few months ahead, away from most other bookings.
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();

  const checkIn = days(page).nth(7);
  const date = (await checkIn.getAttribute("data-date"))!;
  await checkIn.click();
  await expect(page.getByText(/Now pick your check-out date/)).toBeVisible();
  await expect(page.getByLabel("Check-in", { exact: true })).toHaveValue(date);

  const checkOut = new Date(`${date}T00:00:00Z`);
  checkOut.setUTCDate(checkOut.getUTCDate() + 2);
  const end = checkOut.toISOString().slice(0, 10);
  await page.locator(`[data-date="${end}"]`).click();
  await expect(page.getByLabel("Check-out", { exact: true })).toHaveValue(end);
  await expect(page.getByText(/· 2 nights/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/40-calendar-picked.png`, fullPage: true });

  await page.getByRole("button", { name: "Search" }).click();
  await page.waitForURL(new RegExp(`checkIn=${date}&checkOut=${end}`));
  await expect(page.getByRole("link", { name: "Request to book" }).first()).toBeVisible();
  await expect(page.getByText(/· 2 nights/)).toBeVisible(); // still shown after searching

  await page.getByRole("button", { name: "Clear dates" }).click();
  await expect(page.getByLabel("Check-in", { exact: true })).toHaveValue("");
});

test("the calendar works with the keyboard and with typed dates", async ({ page }) => {
  await page.goto("/p/demo-beach-resort");
  await page.getByRole("button", { name: "Next month" }).click();
  const start = page.locator('[data-date][tabindex="0"]');
  await start.focus();
  const first = (await start.getAttribute("data-date"))!;
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-date"));
  expect(focused).toBe(new Date(Date.parse(`${first}T00:00:00Z`) + 8 * 86_400_000).toISOString().slice(0, 10));
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  expect(await page.evaluate(() => document.activeElement?.getAttribute("data-date"))).toMatch(/-01$/);

  // Typing a date far away turns the calendar to that month.
  const far = new Date();
  far.setUTCDate(1);
  far.setUTCMonth(far.getUTCMonth() + 8);
  const typed = far.toISOString().slice(0, 10);
  await page.getByLabel("Check-in", { exact: true }).fill(typed);
  await expect(page.locator(`[data-date="${typed}"]`)).toBeVisible();
});

test("the calendar fits a phone, and events use a single date", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/p/demo-beach-resort?mode=DAY");
  await expect(page.getByRole("grid").filter({ visible: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Next month" }).click();
  await days(page).first().click();
  await expect(page.getByText(/· 1 day/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.locator("#availability").screenshot({ path: `${SHOTS}/41-calendar-phone.png` });

  await page.goto("/p/demo-garden-events");
  await page.getByRole("button", { name: "Next month" }).click();
  await days(page).nth(9).click();
  await expect(page.getByText(/Now choose your times below|Some hours are taken that day/)).toBeVisible();
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { name: "Function Hall" })).toBeVisible();
});
