import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SHOTS = "test-results/screens";

function futureDate(offsetDays: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

test("a guest requests a room online, staff confirm it, and the guest cancels", async ({ page, browser }) => {
  // Inside the 365-day booking window; random so repeat runs don't collide.
  const start = 30 + Math.floor(Math.random() * 300);
  const run = Date.now().toString(36);

  // 1. Browse and search
  await page.goto("/");
  await page.screenshot({ path: `${SHOTS}/20-site-home.png`, fullPage: true });
  await page.getByRole("link", { name: /Demo Beach Resort/ }).click();
  await page.getByLabel("Check-in").fill(futureDate(start));
  await page.getByLabel("Check-out").fill(futureDate(start + 2));
  await page.getByLabel("Guests").fill("2");
  await page.getByRole("button", { name: "Search" }).click();
  const card = page.locator("li", { has: page.getByRole("heading", { name: "Standard Room" }) });
  await expect(card.getByText(/Available/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/21-site-search.png`, fullPage: true });

  // 2. Send the request
  await card.getByRole("link", { name: "Request to book" }).click();
  await expect(page.getByRole("heading", { name: "Request to book" })).toBeVisible();
  await page.getByLabel("Your name").fill(`Online Guest ${run}`);
  await page.getByLabel("Phone number").fill(`+1 555 ${Date.now().toString().slice(-7)}`);
  await page.getByLabel("Email").fill(`guest-${run}@example.com`);
  await page.getByLabel(/house rules/).check();
  await page.screenshot({ path: `${SHOTS}/22-site-request.png`, fullPage: true });
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByText("Request sent. Thank you!")).toBeVisible();
  await expect(page.getByText("Waiting for confirmation")).toBeVisible();
  const guestUrl = page.url();
  const ref = (await page.getByRole("heading", { name: /Booking BK-/ }).innerText()).replace("Booking ", "");
  await page.screenshot({ path: `${SHOTS}/23-site-sent.png`, fullPage: true });

  // 3. Staff see it in Requests and confirm
  const staff = await browser.newPage();
  await staff.goto("/manage/login");
  await staff.getByLabel("Email").fill("frontdesk@example.com");
  await staff.getByLabel("Password").fill("demo-password-123");
  await staff.getByRole("button", { name: "Sign in" }).click();
  await staff.waitForURL("**/manage");
  await staff.goto("/manage/requests");
  await staff.getByRole("link", { name: `Online Guest ${run}` }).click();
  await expect(staff.getByText(ref)).toBeVisible();
  await expect(staff.getByText(/Online request: the dates are held/)).toBeVisible();
  await staff.screenshot({ path: `${SHOTS}/24-staff-request.png`, fullPage: true });
  await staff.getByRole("button", { name: "Confirm" }).click();
  await expect(staff.getByText("Booking updated.")).toBeVisible();
  await staff.close();

  // 4. The guest sees it confirmed and cancels
  await page.goto(guestUrl.replace("?sent=1", ""));
  await expect(page.getByText("Status: Confirmed")).toBeVisible();
  await page.getByRole("button", { name: "Cancel this booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("Status: Cancelled")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel this booking" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/25-site-cancelled.png`, fullPage: true });
});

test("a changed private link shows nothing", async ({ page }) => {
  await page.goto("/b/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByText(/not found|could not be found/i).first()).toBeVisible();
  await expect(page.getByText(/BK-/)).toHaveCount(0);
});

/** The newest email saved for this address (no SMTP on a PC, so emails go to storage/outbox). */
function latestEmailTo(address: string): string {
  const folder = path.resolve("storage/outbox");
  const file = readdirSync(folder).filter((f) => f.endsWith(`-${address}.html`)).sort().at(-1);
  if (!file) throw new Error(`No email for ${address}`);
  return readFileSync(path.join(folder, file), "utf8");
}

const skipsConfirmation = process.env.SKIP_EMAIL_CONFIRMATION === "true";

test("with confirmation switched off, a guest is signed in right after signing up", async ({ page }) => {
  test.skip(!skipsConfirmation, "Only with SKIP_EMAIL_CONFIRMATION=true");
  const email = `quick-${Date.now().toString(36)}@example.com`;
  await page.goto("/account/sign-up");
  await page.getByLabel("Your name").fill("Quick Guest");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("guest-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/account");
  await expect(page.getByText("Signed in as")).toBeVisible();
  expect(() => latestEmailTo(email)).toThrow(/No email/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.goto("/account/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("guest-pass-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Signed in as")).toBeVisible();
});

test("a guest creates an account, confirms the email, and sees their bookings", async ({ page }) => {
  test.skip(skipsConfirmation, "Only with confirmation switched on");
  const email = `acct-${Date.now().toString(36)}@example.com`;
  await page.goto("/account/sign-up");
  await page.getByLabel("Your name").fill("Account Guest");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("guest-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  // Signing in before confirming isn't allowed.
  await page.goto("/account/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("guest-pass-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/confirm your email address first/)).toBeVisible();

  const link = latestEmailTo(email).match(/href="([^"]*verify-email[^"]*)"/)![1].replaceAll("&amp;", "&");
  await page.goto(link);
  await page.waitForURL("**/account");
  await expect(page.getByText("Signed in as")).toBeVisible();
  await expect(page.getByText("No upcoming bookings.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/26-site-account.png`, fullPage: true });
});
