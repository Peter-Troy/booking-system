import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SHOTS = "test-results/screens";

test("calendar shows bookings and clicking an empty day starts a prefilled booking", async ({ page }) => {
  await page.goto("/manage/login");
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/manage");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10-dashboard-today.png`, fullPage: true });

  await page.getByRole("link", { name: "Calendar" }).first().click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(page.getByText("Standard Room").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/11-calendar.png`, fullPage: true });

  // Click an empty spot on room 105's row: the new-booking form opens with those dates.
  await page.getByRole("link", { name: /^Book 105 on / }).nth(3).click();
  await page.waitForURL(/\/manage\/bookings\/new\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get("mode")).toBe("NIGHT");
  await expect(page.getByLabel("Check-in")).toHaveValue(url.searchParams.get("checkIn")!);

  // Day view of the events place shows hours.
  await page.goto("/manage/calendar?days=1");
  await expect(page.getByText("13:00").first()).toBeVisible();

  // Print week
  await page.goto("/manage/calendar");
  await page.getByRole("link", { name: "Print week" }).click();
  await expect(page.getByRole("heading", { name: /next 7 days/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/12-print-week.png`, fullPage: true });
});

test("the daily email reads well", async ({ page }) => {
  const outbox = path.resolve("storage/outbox");
  const files = readdirSync(outbox)
    .filter((f) => f.endsWith(".html") && readFileSync(path.join(outbox, f), "utf8").includes("next 7 days"))
    .sort();
  test.skip(files.length === 0, "Run `npm run job -- daily` first");
  await page.goto(`file:///${path.join(outbox, files.at(-1)!).replaceAll("\\", "/")}`);
  await expect(page.getByText("next 7 days")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/13-daily-email.png`, fullPage: true });
});
