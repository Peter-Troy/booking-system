import { expect, test } from "@playwright/test";

// Runs only against a brand-new copy: SETUP_E2E_URL=http://localhost:3100 SETUP_E2E_TOKEN=... npx playwright test e2e/setup.spec.ts
const base = process.env.SETUP_E2E_URL;
const token = process.env.SETUP_E2E_TOKEN ?? "";

test.skip(!base, "Only for a fresh copy (set SETUP_E2E_URL)");

test("first-time setup creates the admin, then the page disappears", async ({ page }) => {
  await page.goto(`${base}/setup`);
  await page.getByLabel("Setup code").fill(token);
  await page.getByLabel("Business name").fill("Fresh Copy Resorts");
  await page.getByLabel("Your name").fill("New Owner");
  await page.getByLabel("Your email").fill("owner@example.com");
  await page.getByLabel("Password").fill("owner-password-123");
  await page.getByLabel("Time zone").selectOption("Asia/Manila");
  await page.getByRole("button", { name: "Create admin account" }).click();
  await page.waitForURL(/\/manage\/login/);

  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill("owner-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/manage$/);
  await expect(page.getByText("Fresh Copy Resorts").first()).toBeVisible();
  await page.screenshot({ path: "test-results/screens/20-fresh-copy-dashboard.png", fullPage: true });

  const again = await page.goto(`${base}/setup`);
  await expect(page.getByText("Page not found")).toBeVisible();
  expect(again).not.toBeNull();
});
