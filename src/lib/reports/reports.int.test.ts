import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { changeStatus, createBlock, createBooking, recordPayment, type BookingSettings } from "@/lib/bookings/service";
import { eraseCustomer, REMOVED_NAME } from "@/lib/privacy";
import { bookingRows, paymentRows } from "./exports";
import { buildReport } from "./report";
import type { Period } from "./period";

const NOW = new Date("2027-01-04T00:00:00Z");
const settings: BookingSettings = {
  timeZone: "Asia/Manila",
  currency: "USD",
  locale: "en-US",
  weekendNights: [5, 6],
  weekendDays: [0, 6],
  holdHours: 24,
};
const money = { currency: "USD", locale: "en-US" };
const actor = { id: "test-admin", name: "Test Admin" };
const FEB: Period = { from: "2027-02-01", to: "2027-02-28", days: 28 };

let propertyId: string;
let otherPropertyId: string;
let room: { typeId: string; u101: string; u102: string };
let hall: { typeId: string; unitId: string };

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Payment", "BookingAddOn", "BookingItem", "Booking", "Customer", "Unit", "SeasonalRate", "UnitType", "AddOn", "Fee", "Property", "AuditLog", "GuestUser" CASCADE`,
  );
  const property = await prisma.property.create({ data: { name: "Test Resort", slug: "test-resort", checkInMinutes: 14 * 60, checkOutMinutes: 12 * 60 } });
  propertyId = property.id;
  otherPropertyId = (await prisma.property.create({ data: { name: "Other Place", slug: "other-place" } })).id;
  const rooms = await prisma.unitType.create({
    data: { propertyId, name: "Room", bookingMode: "NIGHT", baseCapacity: 2, maxCapacity: 2, baseRate: 8000n, units: { create: [{ name: "101" }, { name: "102" }] } },
    include: { units: { orderBy: { name: "asc" } } },
  });
  room = { typeId: rooms.id, u101: rooms.units[0].id, u102: rooms.units[1].id };
  const halls = await prisma.unitType.create({
    data: {
      propertyId,
      name: "Function Hall",
      label: "Hall",
      bookingMode: "HOUR",
      baseCapacity: 100,
      maxCapacity: 100,
      baseRate: 1000n,
      openMinutes: 8 * 60,
      closeMinutes: 22 * 60,
      units: { create: [{ name: "Main Hall" }] },
    },
    include: { units: true },
  });
  hall = { typeId: halls.id, unitId: halls.units[0].id };
});

async function book(unitId: string, checkIn: string, checkOut: string, extra: Partial<Parameters<typeof createBooking>[2]> = {}) {
  const result = await createBooking(
    prisma,
    settings,
    {
      propertyId,
      unitIds: [unitId],
      request: { mode: "NIGHT", checkIn, checkOut },
      guests: 2,
      customer: { name: "Ana Cruz", phone: "+1 555 0101", email: "ana@example.com" },
      source: "PHONE",
      status: "CONFIRMED",
      ignoreRules: true,
      ...extra,
    },
    actor,
    NOW,
  );
  if (!result.ok) throw new Error(result.error);
  return prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id } });
}

async function februaryData() {
  const a = await book(room.u101, "2027-02-01", "2027-02-04");
  await recordPayment(prisma, a.id, { amount: 10000n, method: "CASH", paidAt: new Date("2027-02-01T08:00:00Z") }, { actor, ...money });
  const b = await book(room.u102, "2027-01-30", "2027-02-02", { source: "WALK_IN", customer: { name: "Ben", phone: "+1 555 0202" } });
  await recordPayment(prisma, b.id, { amount: 24000n, method: "BANK_TRANSFER", paidAt: new Date("2027-01-30T08:00:00Z") }, { actor, ...money });
  const c = await book(room.u102, "2027-02-10", "2027-02-12", {
    source: "ONLINE",
    status: "PENDING",
    holdUntil: new Date("2027-03-01T00:00:00Z"),
    customer: { name: "Cy", phone: "+1 555 0303" },
  });
  await prisma.booking.update({ where: { id: c.id }, data: { createdAt: new Date("2027-02-05T00:00:00Z") } });
  const d = await book(room.u101, "2027-02-20", "2027-02-21");
  expect(await changeStatus(prisma, d.id, "CANCELLED", { actor, ...money, reason: "Changed plans", now: NOW })).toEqual({ ok: true });
  await createBlock(prisma, settings, { unitId: room.u102, startDate: "2027-02-25", endDate: "2027-02-26", reason: "Repairs" }, actor);
  const event = await book(hall.unitId, "", "", { request: { mode: "HOUR", date: "2027-02-14", startMinutes: 10 * 60, endMinutes: 14 * 60 }, guests: 50 });
  return { a, b, c, d, event };
}

describe("reports", () => {
  it("counts occupancy by nights and hours, leaving out blocked days and other months", async () => {
    await februaryData();
    const report = await buildReport(prisma, "all", FEB, settings.timeZone);
    const rooms = report.occupancy.find((r) => r.unitTypeId === room.typeId)!;
    // 101: Feb 1–3 (3 nights). 102: the night of Feb 1 from a stay that began in January.
    expect(rooms).toMatchObject({ units: 2, capacity: 56, sold: 4, pending: 2, blocked: 2 });
    expect(rooms.rate).toBeCloseTo(4 / 54);
    const halls = report.occupancy.find((r) => r.unitTypeId === hall.typeId)!;
    expect(halls).toMatchObject({ units: 1, capacity: 28 * 14, sold: 4, pending: 0, blocked: 0 });
  });

  it("counts money booked by start date and money collected by payment date", async () => {
    const { a, c, event } = await februaryData();
    const { revenue, byProperty } = await buildReport(prisma, "all", FEB, settings.timeZone);
    expect(revenue.booked).toBe(a.total + event.total);
    expect(revenue.bookedCount).toBe(2);
    expect(revenue.paidOnBooked).toBe(10000n);
    expect(revenue.balance).toBe(a.total + event.total - 10000n);
    expect(revenue.collected).toBe(10000n); // Ben's January payment is not in February
    expect(revenue.collectedByMethod).toEqual([{ method: "CASH", amount: 10000n, count: 1 }]);
    expect(revenue.pendingCount).toBe(1);
    expect(revenue.pendingValue).toBe(c.total);
    expect(byProperty.find((p) => p.propertyId === propertyId)).toMatchObject({ bookings: 2, collected: 10000n });
  });

  it("splits bookings by source and follows online requests", async () => {
    await februaryData();
    const { sources, online } = await buildReport(prisma, "all", FEB, settings.timeZone);
    expect(sources.find((s) => s.source === "PHONE")).toMatchObject({ bookings: 3, sold: 2, lost: 1 });
    expect(sources.find((s) => s.source === "WALK_IN")).toMatchObject({ bookings: 0 });
    expect(sources.find((s) => s.source === "ONLINE")).toMatchObject({ bookings: 1, sold: 0, lost: 0 });
    expect(online).toEqual({ received: 1, accepted: 0, declined: 0, expired: 0, cancelled: 0, waiting: 1 });
  });

  it("shows nothing from properties outside the person's scope", async () => {
    await februaryData();
    const report = await buildReport(prisma, [otherPropertyId], FEB, settings.timeZone);
    expect(report.occupancy).toEqual([]);
    expect(report.revenue.booked).toBe(0n);
    expect(report.revenue.collected).toBe(0n);
  });

  it("exports one spreadsheet row per booking starting in the period, and payments by date", async () => {
    await februaryData();
    const bookings = await bookingRows(prisma, "all", FEB, settings);
    expect(bookings).toHaveLength(1 + 4); // header + A, C, D and the hall event (Ben began in January)
    expect(bookings[1]).toEqual(expect.arrayContaining(["Test Resort", "Confirmed", "Phone", "2027-02-01 14:00", "2027-02-04 12:00", "101", "Ana Cruz", "240.00", "100.00", "140.00"]));
    const payments = await paymentRows(prisma, "all", FEB, settings);
    expect(payments).toHaveLength(2);
    expect(payments[1]).toEqual(expect.arrayContaining(["2027-02-01 16:00", "Ana Cruz", "100.00", "Cash", "No"]));
  });
});

describe("removing a guest's details", () => {
  it("refuses while the guest has open bookings", async () => {
    const booking = await book(room.u101, "2027-02-01", "2027-02-03");
    const result = await eraseCustomer(prisma, booking.customerId, actor);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(booking.ref);
  });

  it("removes personal details everywhere but keeps the booking and its money for reports", async () => {
    const booking = await book(room.u101, "2027-02-01", "2027-02-03", { notes: "Ana is allergic to nuts" });
    await recordPayment(prisma, booking.id, { amount: 5000n, method: "EWALLET", reference: "GC-123", note: "Paid by Ana's sister", paidAt: new Date("2027-02-01T08:00:00Z") }, { actor, ...money });
    await changeStatus(prisma, booking.id, "CANCELLED", { actor, ...money, reason: "Ana Cruz called to cancel", now: NOW });
    await prisma.auditLog.create({
      data: { action: "customer.update", entityType: "Customer", entityId: booking.customerId, summary: "Updated guest Ana Cruz", before: { phone: "+1 555 0101" }, after: { phone: "+1 555 0101", email: "ana@example.com" } },
    });
    await prisma.guestUser.create({ data: { id: "guest-1", name: "Ana", email: "ANA@example.com", emailVerified: true } });
    const reportBefore = await buildReport(prisma, "all", FEB, settings.timeZone);

    expect(await eraseCustomer(prisma, booking.customerId, actor)).toEqual({ ok: true, bookings: 1 });

    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: booking.customerId } });
    expect(customer).toMatchObject({ name: REMOVED_NAME, phone: "", email: null, notes: null });
    expect(customer.erasedAt).not.toBeNull();
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payments: true } });
    expect(after.notes).toBeNull();
    expect(after.cancelReason).toBeNull();
    expect(after.accessToken).not.toBe(booking.accessToken);
    expect(after.total).toBe(booking.total);
    expect(after.payments[0]).toMatchObject({ amount: 5000n, note: null, reference: "GC-123" });
    expect(await prisma.guestUser.count()).toBe(0);

    const logs = await prisma.auditLog.findMany({ where: { entityId: { in: [booking.id, booking.customerId] } } });
    const text = JSON.stringify(logs);
    expect(text).not.toMatch(/Ana Cruz|555 0101|ana@example\.com/i);
    expect(logs.find((l) => l.action === "customer.update")).toMatchObject({ before: null, after: null, summary: "Updated guest [removed]" });
    expect(logs.find((l) => l.action === "customer.erase")).toBeTruthy();

    const reportAfter = await buildReport(prisma, "all", FEB, settings.timeZone);
    expect(reportAfter.revenue).toEqual(reportBefore.revenue);
    expect(await eraseCustomer(prisma, booking.customerId, actor)).toEqual({ ok: false, error: "This guest's details were already removed." });
  });
});
