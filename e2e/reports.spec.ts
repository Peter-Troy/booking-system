import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = "test-results/screens";

async function signIn(page: Page, email: string) {
  await page.goto("/manage/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/manage");
}

function futureDate(offsetDays: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

test("an admin reads reports, downloads spreadsheets and a full export, and sees it in the change log", async ({ page }) => {
  await signIn(page, "admin@example.com");
  await page.getByRole("link", { name: "Reports" }).first().click();
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Occupancy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bookings by source" })).toBeVisible();
  await expect(page.getByText("Standard Room").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/30-reports.png`, fullPage: true });

  const csvDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "Bookings (CSV)" }).click();
  const csv = readFileSync(await (await csvDownload).path(), "utf8");
  expect(csv.startsWith("﻿Reference,Property,Status,Source")).toBe(true);

  await page.goto("/manage/settings");
  const jsonDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export everything (JSON)" }).click();
  const data = JSON.parse(readFileSync(await (await jsonDownload).path(), "utf8"));
  expect(data.format).toBe("booking-system-export");
  expect(data.properties.length).toBeGreaterThan(0);
  expect(data.staff[0]).not.toHaveProperty("password");

  await page.getByRole("link", { name: "Change log" }).first().click();
  await page.getByLabel("Search").fill("full data export");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("Downloaded a full data export").first()).toBeVisible();
  await page.goto("/manage/activity");
  await page.screenshot({ path: `${SHOTS}/31-change-log.png`, fullPage: true });
});

test("front desk can't open reports or download exports", async ({ page }) => {
  await signIn(page, "frontdesk@example.com");
  await expect(page.getByRole("link", { name: "Reports" })).toHaveCount(0);
  await page.goto("/manage/reports");
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
  expect((await page.request.get("/api/manage/export/bookings")).status()).toBe(403);
  expect((await page.request.get("/api/manage/export/everything")).status()).toBe(403);
});

test("an admin removes a guest's personal details on request", async ({ page, browser }) => {
  const run = Date.now().toString(36);
  const name = `Forget Me ${run}`;
  const start = 30 + Math.floor(Math.random() * 300);

  // A guest sends an online request...
  await page.goto("/");
  await page.getByRole("link", { name: /Demo Beach Resort/ }).click();
  await page.getByLabel("Check-in").fill(futureDate(start));
  await page.getByLabel("Check-out").fill(futureDate(start + 1));
  await page.getByLabel("Guests").fill("2");
  await page.getByRole("button", { name: "Search" }).click();
  const card = page.locator("li", { has: page.getByRole("heading", { name: "Standard Room" }) });
  await card.getByRole("link", { name: "Request to book" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Phone number").fill(`+1 555 ${Date.now().toString().slice(-7)}`);
  await page.getByLabel("Email").fill(`forget-${run}@example.com`);
  await page.getByLabel(/house rules/).check();
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByText("Request sent. Thank you!")).toBeVisible();
  const guestUrl = page.url().replace("?sent=1", "");

  // ...which is declined; later the guest asks to be forgotten.
  const admin = await browser.newPage();
  await signIn(admin, "admin@example.com");
  await admin.goto("/manage/requests");
  await admin.getByRole("link", { name }).click();
  await admin.getByRole("button", { name: "Decline", exact: true }).click();
  await admin.getByLabel("Reason").fill("Fully booked");
  await admin.getByRole("button", { name: "Decline", exact: true }).last().click();
  await expect(admin.getByText("Booking updated.")).toBeVisible();
  await admin.getByRole("link", { name }).click();
  await expect(admin.getByRole("heading", { name: "Remove personal details" })).toBeVisible();

  // Typing the wrong word does nothing.
  await admin.getByLabel("Type REMOVE to confirm").fill("yes");
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Remove personal details" }).click();
  await expect(admin.getByText("Type REMOVE in the box to confirm.")).toBeVisible();

  await admin.getByLabel("Type REMOVE to confirm").fill("REMOVE");
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Remove personal details" }).click();
  // The form disappears once done, so the page itself is the confirmation.
  await expect(admin.getByRole("heading", { name: "Removed guest" })).toBeVisible();
  await expect(admin.getByText("Personal details removed on request")).toBeVisible();
  // Next.js keeps recently visited pages hidden in the browser for fast "back"; only count what's on screen.
  await expect(admin.getByText(name).filter({ visible: true })).toHaveCount(0);
  await admin.screenshot({ path: `${SHOTS}/32-guest-removed.png`, fullPage: true });

  // The change log no longer shows the name.
  await admin.goto(`/manage/activity?q=${encodeURIComponent(name)}`);
  await expect(admin.getByText("No changes found")).toBeVisible();
  await admin.close();

  // The guest's old private link no longer shows the booking.
  await page.goto(guestUrl);
  await expect(page.getByText(/not found|could not be found/i).first()).toBeVisible();
});
