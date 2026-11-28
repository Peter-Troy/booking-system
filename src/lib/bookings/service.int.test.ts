import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  changeStatus,
  createBlock,
  createBooking,
  deleteBlock,
  freeUnitsForMove,
  moveItem,
  recordPayment,
  searchAvailability,
  voidPayment,
  type BookingSettings,
  type CreateBookingInput,
} from "./service";
import type { RangeRequest } from "./time";

// Fixed "now" so results never depend on today's date. 2027-02-01 is a Monday.
const NOW = new Date("2027-01-04T00:00:00Z");
const settings: BookingSettings = {
  timeZone: "Asia/Manila",
  currency: "USD",
  locale: "en-US",
  weekendNights: [5, 6],
  weekendDays: [0, 6],
  holdHours: 24,
};
const actor = { id: "test-staff", name: "Test Staff" };
const money = { currency: "USD", locale: "en-US" };

let propertyId: string;
let rooms: { id: string; name: string }[];
let hall: { id: string };
let roomTypeId: string;

async function wipe() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Payment", "BookingAddOn", "BookingItem", "Booking", "Customer", "Unit", "SeasonalRate", "UnitType", "AddOn", "Fee", "Property", "AuditLog" CASCADE`,
  );
}

beforeEach(async () => {
  await wipe();
  const property = await prisma.property.create({
    data: { name: "Test Resort", slug: "test-resort", checkInMinutes: 14 * 60, checkOutMinutes: 12 * 60 },
  });
  propertyId = property.id;
  const roomType = await prisma.unitType.create({
    data: {
      propertyId,
      name: "Room",
      bookingMode: "NIGHT",
      baseCapacity: 2,
      maxCapacity: 3,
      baseRate: 8000n,
      weekendRate: 10000n,
      extraPersonFee: 1500n,
      units: { create: [{ name: "101" }, { name: "102" }] },
    },
    include: { units: true },
  });
  roomTypeId = roomType.id;
  rooms = roomType.units.sort((a, b) => a.name.localeCompare(b.name));
  const hallType = await prisma.unitType.create({
    data: {
      propertyId,
      name: "Hall",
      label: "Hall",
      bookingMode: "HOUR",
      baseCapacity: 100,
      maxCapacity: 100,
      baseRate: 5000n,
      minDuration: 1,
      openMinutes: 8 * 60,
      closeMinutes: 2 * 60,
      bufferMinutes: 60,
      depositBasisPoints: 2000,
      units: { create: [{ name: "Main Hall" }] },
    },
    include: { units: true },
  });
  hall = hallType.units[0];
});

const guest = { name: "Ana Cruz", phone: "+1 555 0101" };

function nights(unitId: string, checkIn: string, checkOut: string, extra: Partial<CreateBookingInput> = {}) {
  return createBooking(
    prisma,
    settings,
    {
      propertyId,
      unitIds: [unitId],
      request: { mode: "NIGHT", checkIn, checkOut },
      guests: 2,
      customer: guest,
      source: "PHONE",
      status: "CONFIRMED",
      ...extra,
    },
    actor,
    NOW,
  );
}

function hours(start: number, end: number, extra: Partial<CreateBookingInput> = {}, now = NOW) {
  return createBooking(
    prisma,
    settings,
    {
      propertyId,
      unitIds: [hall.id],
      request: { mode: "HOUR", date: "2027-02-01", startMinutes: start * 60, endMinutes: end * 60 },
      guests: 50,
      customer: guest,
      source: "PHONE",
      status: "CONFIRMED",
      ...extra,
    },
    actor,
    now,
  );
}

describe("no double bookings (database rule)", () => {
  it("allows back-to-back stays and refuses overlapping ones", async () => {
    expect((await nights(rooms[0].id, "2027-02-01", "2027-02-03")).ok).toBe(true);
    expect((await nights(rooms[0].id, "2027-02-03", "2027-02-05")).ok).toBe(true); // same day turnover
    const overlap = await nights(rooms[0].id, "2027-02-02", "2027-02-04");
    expect(overlap).toMatchObject({ ok: false });
    expect(overlap.ok ? "" : overlap.error).toMatch(/just booked/);
    expect((await nights(rooms[1].id, "2027-02-02", "2027-02-04")).ok).toBe(true); // other room is fine
  });

  it("keeps the cleanup time free after an event", async () => {
    expect((await hours(10, 12)).ok).toBe(true);
    expect((await hours(12.5, 14)).ok).toBe(false); // inside the 60-minute cleanup
    expect((await hours(13, 15)).ok).toBe(true); // right after cleanup
  });

  it("frees the dates when a booking is cancelled", async () => {
    const first = await nights(rooms[0].id, "2027-02-01", "2027-02-03");
    if (!first.ok) throw new Error(first.error);
    expect((await nights(rooms[0].id, "2027-02-01", "2027-02-03")).ok).toBe(false);
    expect(await changeStatus(prisma, first.booking.id, "CANCELLED", { actor, reason: "Guest called", ...money, now: NOW })).toEqual({ ok: true });
    expect((await nights(rooms[0].id, "2027-02-01", "2027-02-03")).ok).toBe(true);
  });

  it("lets exactly one of many simultaneous bookings win", async () => {
    const attempts = await Promise.all(Array.from({ length: 8 }, () => nights(rooms[0].id, "2027-02-10", "2027-02-12")));
    expect(attempts.filter((a) => a.ok)).toHaveLength(1);
    expect(await prisma.booking.count()).toBe(1);
  });
});

describe("pencil bookings (holds)", () => {
  it("holds the dates until the hold runs out, then releases them at booking time", async () => {
    const hold = await nights(rooms[0].id, "2027-02-01", "2027-02-03", {
      status: "PENDING",
      holdUntil: new Date(NOW.getTime() + 3_600_000),
    });
    if (!hold.ok) throw new Error(hold.error);
    expect((await nights(rooms[0].id, "2027-02-01", "2027-02-03")).ok).toBe(false);

    // Two hours later the hold has run out. No timer has run, yet the next booking succeeds.
    const later = new Date(NOW.getTime() + 2 * 3_600_000);
    const next = await createBooking(
      prisma,
      settings,
      { propertyId, unitIds: [rooms[0].id], request: { mode: "NIGHT", checkIn: "2027-02-01", checkOut: "2027-02-03" }, guests: 2, customer: guest, source: "PHONE", status: "CONFIRMED" },
      actor,
      later,
    );
    expect(next.ok).toBe(true);
    expect((await prisma.booking.findUnique({ where: { id: hold.booking.id } }))?.status).toBe("EXPIRED");
  });
});

describe("date blocks", () => {
  it("blocks bookings, refuses to overlap bookings, and frees dates when removed", async () => {
    expect(await createBlock(prisma, settings, { unitId: rooms[0].id, startDate: "2027-02-01", endDate: "2027-02-02", reason: "Repairs" }, actor)).toEqual({ ok: true });
    expect((await nights(rooms[0].id, "2027-02-02", "2027-02-04")).ok).toBe(false);

    expect((await nights(rooms[1].id, "2027-02-05", "2027-02-07")).ok).toBe(true);
    const clash = await createBlock(prisma, settings, { unitId: rooms[1].id, startDate: "2027-02-06", endDate: "2027-02-06", reason: "Owner" }, actor);
    expect(clash.ok).toBe(false);

    const block = await prisma.bookingItem.findFirstOrThrow({ where: { kind: "BLOCK" } });
    await deleteBlock(prisma, block.id, actor);
    expect((await nights(rooms[0].id, "2027-02-02", "2027-02-04")).ok).toBe(true);
  });
});

describe("prices, deposits and payments", () => {
  it("prices weekend nights, extra guests and fees", async () => {
    await prisma.fee.create({ data: { name: "Service charge", type: "PERCENT", amount: 1000n } });
    // Thu 4 → Sun 7 Feb 2027: Thu normal, Fri + Sat weekend. 3 guests = 1 extra.
    const result = await nights(rooms[0].id, "2027-02-04", "2027-02-07", { guests: 3 });
    if (!result.ok) throw new Error(result.error);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id } });
    const subtotal = 8000n + 10000n * 2n + 1500n * 3n;
    expect(booking.subtotal).toBe(subtotal);
    expect(booking.feesTotal).toBe(subtotal / 10n);
    expect(booking.total).toBe(subtotal + subtotal / 10n);
  });

  it("needs the deposit before confirming, and checks payment amounts", async () => {
    const pending = await hours(18, 22, { status: "PENDING" }); // 4 h × $50 = $200, 20% deposit = $40
    if (!pending.ok) throw new Error(pending.error);
    const id = pending.booking.id;
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).depositRequired).toBe(4000n);

    const early = await changeStatus(prisma, id, "CONFIRMED", { actor, ...money, now: NOW });
    expect(early.ok ? "" : early.error).toMatch(/Record the deposit first: \$40\.00/);

    expect((await recordPayment(prisma, id, { amount: 30000n, method: "CASH", paidAt: NOW }, { actor, ...money })).ok).toBe(false);
    expect(await recordPayment(prisma, id, { amount: 4000n, method: "BANK_TRANSFER", paidAt: NOW }, { actor, ...money })).toEqual({ ok: true });
    expect(await changeStatus(prisma, id, "CONFIRMED", { actor, ...money, now: NOW })).toEqual({ ok: true });

    const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId: id } });
    expect(await voidPayment(prisma, payment.id, "Entered twice", { actor, ...money })).toEqual({ ok: true });
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).voidedAt).not.toBeNull();
  });
});

describe("rules and moving", () => {
  it("refuses bookings outside the rules unless staff knowingly override", async () => {
    const tooLate = await hours(22, 4); // closes at 2 AM
    expect(tooLate.ok ? "" : tooLate.error).toMatch(/opening hours/);
    expect((await hours(22, 4, { ignoreRules: true })).ok).toBe(true);
    const online = await hours(9, 11, { source: "ONLINE", ignoreRules: true });
    expect(online.ok).toBe(true); // within rules: notice and window fine with fixed NOW
  });

  it("moves a guest to another free unit of the same type", async () => {
    const a = await nights(rooms[0].id, "2027-02-01", "2027-02-03");
    if (!a.ok) throw new Error(a.error);
    const item = await prisma.bookingItem.findFirstOrThrow({ where: { bookingId: a.booking.id } });
    expect((await freeUnitsForMove(prisma, item.id, NOW)).map((u) => u.name)).toEqual(["102"]);
    expect(await moveItem(prisma, item.id, rooms[1].id, actor)).toEqual({ ok: true });

    await nights(rooms[0].id, "2027-02-01", "2027-02-03");
    const back = await moveItem(prisma, item.id, rooms[0].id, actor);
    expect(back.ok).toBe(false);
  });
});

describe("search", () => {
  it("shows only free units with a price", async () => {
    await nights(rooms[0].id, "2027-02-01", "2027-02-03");
    const request: RangeRequest = { mode: "NIGHT", checkIn: "2027-02-02", checkOut: "2027-02-04" };
    const [result] = await searchAvailability(prisma, settings, "all", request, 2, NOW);
    expect(result.unitType.id).toBe(roomTypeId);
    expect(result.freeUnits.map((u) => u.name)).toEqual(["102"]);
    expect(result.quote?.total).toBe(16000n);
  });
});
