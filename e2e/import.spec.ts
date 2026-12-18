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

test("a manager imports bookings from a spreadsheet, and the same file again adds nothing", async ({ page }) => {
  const run = Date.now().toString(36);
  const guest = `Import Peña ${run}`;
  // Far ahead, so it doesn't clash with bookings other tests made.
  const start = 800 + Math.floor(Math.random() * 3000);

  await signIn(page, "manager@example.com");
  await page.goto("/manage/bookings");
  await page.getByRole("link", { name: "Import" }).click();
  await expect(page.getByRole("heading", { name: "Import bookings" })).toBeVisible();

  // The template has example rows for the manager's own property only, and those are never imported.
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download template" }).click();
  const template = readFileSync(await (await download).path(), "utf8");
  expect(template).toContain("Demo Beach Resort");
  expect(template).not.toContain("Demo Garden Events");
  await page.getByLabel("CSV file").setInputFiles({ name: "template.csv", mimeType: "text/csv", buffer: Buffer.from(template) });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByText("This is an example row from the template. Delete it.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Start over" }).click();

  // An Excel file is refused with an explanation.
  await page.getByLabel("CSV file").setInputFiles({ name: "bookings.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("PK") });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByText(/not CSV/)).toBeVisible();

  // One good row and one for a room that doesn't exist, saved the way Excel does it (not UTF-8).
  const csv = [
    "Property,Unit,Start date,End date,Guest name,Phone,Email,Total,Paid,Payment method",
    `Demo Beach Resort,101,${futureDate(start)},${futureDate(start + 2)},${guest},0917 123 4567,import-${run}@example.com,"1,500.00",500,GCash`,
    `Demo Beach Resort,999,${futureDate(start)},${futureDate(start + 2)},Nobody,0917 123 4567,,,,`,
  ].join("\r\n");
  const file = { name: "notebook.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") };
  await page.getByLabel("CSV file").setInputFiles(file);
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByText("1 ready")).toBeVisible();
  await expect(page.getByText("1 with problems")).toBeVisible();
  await expect(page.getByText("No unit “999” at Demo Beach Resort.")).toBeVisible();
  await expect(page.getByRole("cell", { name: guest })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/33-import-preview.png`, fullPage: true });

  await page.getByRole("button", { name: "Import 1 booking" }).click();
  await expect(page.getByText("Imported 1 booking")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/34-import-done.png`, fullPage: true });

  // The booking has the agreed price and the earlier payment.
  await page.getByRole("link", { name: /^BK-/ }).click();
  await expect(page.getByText(guest).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/^\D*1,500\.00$/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/^\D*1,000\.00$/).filter({ visible: true }).first()).toBeVisible(); // still to pay
  await page.screenshot({ path: `${SHOTS}/35-imported-booking.png`, fullPage: true });

  await page.goto("/manage/bookings/import");
  await page.getByLabel("CSV file").setInputFiles(file);
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByText(/already imported\?/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
});

test("front desk can't import", async ({ page }) => {
  await signIn(page, "frontdesk@example.com");
  await page.goto("/manage/bookings");
  await expect(page.getByRole("link", { name: "New booking" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Import" })).toHaveCount(0);
  await page.goto("/manage/bookings/import");
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
  expect((await page.request.get("/api/manage/import/template")).status()).toBe(403);
});
