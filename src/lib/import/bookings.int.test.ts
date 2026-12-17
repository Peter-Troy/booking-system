import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createBlock, createBooking, type BookingSettings } from "@/lib/bookings/service";
import { checkImport, runImport, type CheckedRow } from "./bookings";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({ delivered: true })) }));
vi.mock("@/lib/mail", async (original) => ({ ...(await original<typeof import("@/lib/mail")>()), sendMail }));

// 2027-01-04 08:00 in Manila.
const NOW = new Date("2027-01-04T00:00:00Z");
const settings: BookingSettings = {
  timeZone: "Asia/Manila",
  currency: "USD",
  locale: "en-US",
  weekendNights: [5, 6],
  weekendDays: [0, 6],
  holdHours: 24,
};

let propertyId: string;
let unit101: string;
let admin: { id: string; name: string; role: "admin"; propertyIds: string[] };

beforeEach(async () => {
  sendMail.mockClear();
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Payment", "BookingAddOn", "BookingItem", "Booking", "Customer", "Unit", "SeasonalRate", "UnitType", "AddOn", "Fee", "Property", "AuditLog" CASCADE`,
  );
  const property = await prisma.property.create({ data: { name: "Test Resort", slug: "test-resort", checkInMinutes: 14 * 60, checkOutMinutes: 12 * 60 } });
  propertyId = property.id;
  admin = { id: "test-admin", name: "Test Admin", role: "admin", propertyIds: [] };
  const room = await prisma.unitType.create({
    data: { propertyId, name: "Room", bookingMode: "NIGHT", baseCapacity: 2, maxCapacity: 3, baseRate: 8000n, depositBasisPoints: 5000, units: { create: [{ name: "101" }, { name: "102" }] } },
    include: { units: true },
  });
  unit101 = room.units.find((u) => u.name === "101")!.id;
  await prisma.unitType.create({
    data: { propertyId, name: "Cottage", bookingMode: "DAY", baseCapacity: 6, maxCapacity: 10, baseRate: 6000n, openMinutes: 8 * 60, closeMinutes: 18 * 60, units: { create: [{ name: "A" }] } },
  });
  await prisma.unitType.create({
    data: { propertyId, name: "Hall", bookingMode: "HOUR", baseCapacity: 100, maxCapacity: 100, baseRate: 5000n, openMinutes: 8 * 60, closeMinutes: 2 * 60, bufferMinutes: 60, units: { create: [{ name: "Main Hall" }] } },
  });
  await prisma.fee.create({ data: { name: "Service charge", type: "PERCENT", amount: 1000n } });
});

const HEADER = "Property,Unit,Start date,End date,Start time,End time,Guest name,Phone,Email,Status,Total,Paid,Paid on,Payment method";
const file = (...rows: string[]) => [HEADER, ...rows].join("\n");
const ANA = "Test Resort,101,2027-02-01,2027-02-03,,,Ana Cruz,0917 123 4567,ana@example.com,,,,,";

async function check(text: string, staff: Parameters<typeof checkImport>[1] = admin): Promise<CheckedRow[]> {
  const result = await checkImport(prisma, staff, settings, text, NOW);
  if (!result.ok) throw new Error(result.error);
  return result.rows;
}

async function run(text: string) {
  const result = await runImport(prisma, admin, settings, text, NOW);
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("checking a file", () => {
  it("saves nothing and shows each row with its price", async () => {
    const [row] = await check(file(ANA));
    expect(row).toMatchObject({ line: 2, unit: "Room · 101", total: "$176.00", errors: [], warnings: [] }); // 2 × $80 + 10%
    expect(row.plan).toBeTruthy();
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.customer.count()).toBe(0);
  });

  it("refuses files it can't use", async () => {
    const error = async (text: string) => {
      const r = await checkImport(prisma, admin, settings, text, NOW);
      return r.ok ? "" : r.error;
    };
    expect(await error("")).toMatch(/no rows/);
    expect(await error(HEADER)).toMatch(/no rows/);
    expect(await error("Property,Unit\nTest Resort,101")).toMatch(/Missing columns: Start date, Guest name, Phone/);
    expect(await error(`${HEADER},Room\n${ANA},101`)).toMatch(/same thing/);
  });

  it("explains problems by spreadsheet row number, also after an empty row", async () => {
    const rows = await check(
      file(
        "Nowhere,101,2027-02-01,2027-02-03,,,Ana,0917 123 4567,,,,,,",
        "",
        "Test Resort,999,2027-02-01,2027-02-03,,,Ana,0917 123 4567,,,,,,",
        "Test Resort,101,2027-02-01,,,,,12,bad-email,Maybe,abc,,,Shells",
        "Test Resort,Main Hall,2027-02-01,,,,Ana,0917 123 4567,,,,,,",
        "Test Resort,101,2026-12-01,2026-12-03,,,Ana,0917 123 4567,,,,,,",
        "Test Resort,101,2027-02-01,2027-02-03,,,Ana,9.17E+11,,,,,,",
        "Test Resort,101,2027-02-01,2027-02-03,,,Ana,0917 123 4567,,,100,100.01,,",
        "Test Resort,101,2027-02-01,2027-02-03,,,Ana,0917 123 4567,,,100,50,2027-03-01,",
        "Test Resort,101,2027-02-01,2027-02-03,,,Example: Maria,0917 123 4567,,,,,,",
      ),
    );
    const errors = new Map(rows.map((r) => [r.line, r.errors.join(" ")]));
    expect([...errors.keys()]).toEqual([2, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(errors.get(2)).toMatch(/No property called “Nowhere”/);
    expect(errors.get(4)).toMatch(/No unit “999”/);
    expect(errors.get(5)).toMatch(/Guest name is empty.*Phone.*bad-email.*Status.*abc.*Shells.*End date/);
    expect(errors.get(6)).toMatch(/Start time.*End time/);
    expect(errors.get(7)).toMatch(/already over/);
    expect(errors.get(8)).toMatch(/shortened/);
    expect(errors.get(9)).toMatch(/more than the total/);
    expect(errors.get(10)).toMatch(/future/);
    expect(errors.get(11)).toMatch(/example row/);
    expect(rows.every((r) => !r.plan)).toBe(true);
  });

  it("finds clashes within the file, with bookings and with date blocks", async () => {
    await createBlock(prisma, settings, { unitId: unit101, startDate: "2027-03-10", endDate: "2027-03-12", reason: "Repairs" }, admin);
    const rows = await check(
      file(
        ANA,
        "Test Resort,101,2027-02-02,2027-02-04,,,Ben,0918 000 0000,,,,,,",
        "Test Resort,101,2027-02-03,2027-02-04,,,Cy,0919 000 0000,,,,,,", // same-day turnover is fine
        "Test Resort,101,2027-03-11,2027-03-13,,,Di,0920 000 0000,,,,,,",
        "Test Resort,Main Hall,2027-02-01,,10:00,12:00,Ed,0921 000 0000,,,,,,",
        "Test Resort,Main Hall,2027-02-01,,12:30,14:00,Flo,0922 000 0000,,,,,,", // inside the cleanup hour
      ),
    );
    expect(rows.map((r) => r.errors.join(" "))).toEqual([
      "",
      expect.stringMatching(/Clashes with row 2/),
      "",
      expect.stringMatching(/blocked at that time \(Repairs\)/),
      "",
      expect.stringMatching(/Clashes with row 6/),
    ]);
  });

  it("points out dates that could be read two ways", async () => {
    const [row] = await check(file("Test Resort,101,05/06/2027,05/08/2027,,,Ana,0917 123 4567,,,,,,"));
    expect(row.errors).toEqual([]);
    expect(row.warnings.join(" ")).toMatch(/05\/06\/2027.*May 6, 2027/);
  });

  it("doesn't guess between two properties with the same name", async () => {
    await prisma.property.create({ data: { name: "test resort", slug: "second-resort" } });
    const [row] = await check(file(ANA));
    expect(row.errors.join(" ")).toMatch(/Several properties/);
    const [bySlug] = await check(file(ANA.replace("Test Resort", "test-resort")));
    expect(bySlug.errors).toEqual([]);
  });

  it("limits managers to their own properties", async () => {
    const manager = { id: "m", name: "Manager", role: "manager" as const };
    expect((await check(file(ANA), { ...manager, propertyIds: [propertyId] }))[0].errors).toEqual([]);
    expect((await check(file(ANA), { ...manager, propertyIds: [] }))[0].errors.join(" ")).toMatch(/among the ones you manage/);
  });
});

describe("importing", () => {
  it("saves nights, days and hours, and reuses the same guest", async () => {
    const result = await run(
      file(
        ANA,
        "Test Resort,A,2027-02-05,,,,Ana Cruz,0917 123 4567,,,,,,",
        "Test Resort,Main Hall,2027-02-06,,8:00 PM,1:00 AM,Ana Cruz,0917 123 4567,,,,,,",
      ),
    );
    expect(result).toMatchObject({ failed: [], skipped: 0 });
    expect(result.imported).toHaveLength(3);
    expect(await prisma.customer.count()).toBe(1);
    const items = await prisma.bookingItem.findMany({ orderBy: { startAt: "asc" } });
    expect(items.map((i) => [i.startAt.toISOString(), i.endAt.toISOString()])).toEqual([
      ["2027-02-01T06:00:00.000Z", "2027-02-03T04:00:00.000Z"],
      ["2027-02-05T00:00:00.000Z", "2027-02-05T10:00:00.000Z"],
      ["2027-02-06T12:00:00.000Z", "2027-02-06T17:00:00.000Z"],
    ]);
    expect(await prisma.auditLog.count({ where: { action: "booking.import" } })).toBe(1);
  });

  it("keeps the agreed price, records what was paid, and asks for no deposit", async () => {
    const { imported } = await run(file("Test Resort,101,2027-02-01,2027-02-03,,,Ana Cruz,0917 123 4567,,,\"1,500.00\",500,2026-12-15,GCash"));
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: imported[0].id }, include: { payments: true, items: true } });
    expect(booking).toMatchObject({ status: "CONFIRMED", subtotal: 150000n, feesTotal: 0n, total: 150000n, depositRequired: 0n, depositDueAt: null });
    expect(booking.items[0].price).toBe(150000n);
    expect(booking.payments).toHaveLength(1);
    expect(booking.payments[0]).toMatchObject({ amount: 50000n, method: "EWALLET", paidAt: new Date("2026-12-15T04:00:00Z") });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "booking.create" } });
    expect(log.after).toMatchObject({ total: "150000" });
  });

  it("marks guests who are staying now as checked in", async () => {
    const { imported } = await run(file("Test Resort,101,2027-01-03,2027-01-06,,,Ana Cruz,0917 123 4567,,Checked in,,,,"));
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: imported[0].id } })).toMatchObject({ status: "CHECKED_IN" });
  });

  it("never emails imported guests, not even from the timed job", async () => {
    const { retryNotifications } = await import("@/lib/notify");
    await run(file(ANA, "Test Resort,102,2027-01-03,2027-01-06,,,Ben,0918 000 0000,ben@example.com,Checked in,,,,"));
    await retryNotifications(new Date());
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("importing the same file twice adds nothing the second time", async () => {
    await run(file(ANA));
    const again = await run(file(ANA));
    expect(again).toMatchObject({ imported: [], failed: [], skipped: 1 });
    expect(await prisma.booking.count()).toBe(1);
  });

  it("keeps going when one row can't be saved, and says which", async () => {
    const tooLong = "9".repeat(25); // more than the database can hold
    const result = await run(file(`Test Resort,101,2027-02-01,2027-02-03,,,Ana,0917 123 4567,,,${tooLong},,,`, "Test Resort,102,2027-02-01,2027-02-03,,,Ben,0918 000 0000,,,,,,"));
    expect(result.failed.map((f) => f.line)).toEqual([2]);
    expect(result.imported.map((i) => i.line)).toEqual([3]);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("leaves normal bookings as they were: deposit asked and guest emailed", async () => {
    const { retryNotifications } = await import("@/lib/notify");
    const result = await createBooking(
      prisma,
      settings,
      { propertyId, unitIds: [unit101], request: { mode: "NIGHT", checkIn: "2027-02-01", checkOut: "2027-02-03" }, guests: 2, customer: { name: "Ana", phone: "0917 123 4567", email: "ana@example.com" }, source: "PHONE", status: "CONFIRMED" },
      admin,
      NOW,
    );
    if (!result.ok) throw new Error(result.error);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id } })).depositRequired).toBe(8000n);
    await retryNotifications(new Date());
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
