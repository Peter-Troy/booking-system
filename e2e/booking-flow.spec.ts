import { expect, test, type Page } from "@playwright/test";

const SHOTS = "test-results/screens";

async function signIn(page: Page, email: string) {
  await page.goto("/manage/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/manage");
}

/** A date far enough ahead that earlier test runs don't collide. */
function futureDate(offsetDays: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

test("front desk takes a phone booking, records payment, and the room is no longer offered", async ({ page }) => {
  const start = 400 + Math.floor(Math.random() * 1500);
  const checkIn = futureDate(start);
  const checkOut = futureDate(start + 2);

  await signIn(page, "frontdesk@example.com");
  await page.screenshot({ path: `${SHOTS}/01-dashboard.png`, fullPage: true });

  // 1. Search
  await page.getByRole("link", { name: "Bookings" }).first().click();
  await page.getByRole("link", { name: "New booking" }).click();
  await page.getByLabel("Check-in").fill(checkIn);
  await page.getByLabel("Check-out").fill(checkOut);
  await page.getByLabel("Guests").fill("2");
  await page.getByRole("button", { name: /Find free rooms/ }).click();
  const standard = page.locator("div.rounded-xl", { has: page.getByText("Standard Room", { exact: true }) }).first();
  await expect(standard).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/02-search-results.png`, fullPage: true });

  // 2. Pick the first free room and enter the guest
  const firstFree = standard.getByRole("button", { pressed: false }).first();
  const roomName = (await firstFree.innerText()).trim();
  await firstFree.click();
  await page.getByRole("textbox", { name: "Name" }).fill("E2E Test Guest");
  await page.getByRole("textbox", { name: "Phone" }).fill("+1 555 0199");
  await page.getByRole("button", { name: "Show price" }).click();
  await expect(page.getByText("Total").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/03-details-and-price.png`, fullPage: true });

  // 3. Save
  await page.getByRole("button", { name: "Save booking" }).click();
  await page.waitForURL(/\/manage\/bookings\/[^/]+\?created=1/);
  await expect(page.getByText("Booking saved.")).toBeVisible();
  const ref = (await page.locator("h1 .font-mono").innerText()).trim();
  expect(ref).toMatch(/^BK-[A-Z0-9]{6}$/);
  await page.screenshot({ path: `${SHOTS}/04-booking-saved.png`, fullPage: true });

  // 4. Record the full payment
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/05-paid.png`, fullPage: true });

  // 5. The guest's private link works without signing in
  const guestUrl = await page.getByLabel("Guest's confirmation link").inputValue();
  const guestPage = await page.context().browser()!.newPage();
  await guestPage.goto(guestUrl);
  await expect(guestPage.getByRole("heading", { name: `Booking ${ref}` })).toBeVisible();
  await guestPage.screenshot({ path: `${SHOTS}/06-guest-link.png`, fullPage: true });
  await guestPage.close();

  // 6. Same dates again: that room is no longer offered
  await page.goto("/manage/bookings/new");
  await page.getByLabel("Check-in").fill(checkIn);
  await page.getByLabel("Check-out").fill(checkOut);
  await page.getByRole("button", { name: /Find free rooms/ }).click();
  const again = page.locator("div.rounded-xl", { has: page.getByText("Standard Room", { exact: true }) }).first();
  await expect(again).toBeVisible();
  await expect(again.getByRole("button", { name: roomName, exact: true })).toHaveCount(0);
});

test("a manager can't open the admin-only settings page", async ({ page }) => {
  await signIn(page, "manager@example.com");
  await page.goto("/manage/settings");
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/07-no-access.png`, fullPage: true });
});
