import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { dayInfo } from "@/lib/bookings/availability";
import { createBlock, createBooking, searchAvailability, type BookingSettings } from "@/lib/bookings/service";
import { addDays, type RangeRequest } from "@/lib/bookings/time";
import { publicAvailability } from "./public";

// "now" is 2027-01-04 15:00 in Manila: today's 2 PM check-in has passed.
const NOW = new Date("2027-01-04T07:00:00Z");
const settings: BookingSettings = { timeZone: "Asia/Manila", currency: "USD", locale: "en-US", weekendNights: [5, 6], weekendDays: [0, 6], holdHours: 24 };
const actor = { id: "test-staff", name: "Test Staff" };

let property: { id: string; checkInMinutes: number; checkOutMinutes: number };
const unit: Record<string, string> = {};

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Payment", "BookingAddOn", "BookingItem", "Booking", "Customer", "Unit", "SeasonalRate", "UnitType", "AddOn", "Fee", "Property", "AuditLog" CASCADE`,
  );
  property = await prisma.property.create({ data: { name: "Test Resort", slug: "test-resort", isPublished: true, checkInMinutes: 14 * 60, checkOutMinutes: 12 * 60 } });
  const common = { propertyId: property.id, baseCapacity: 2, maxCapacity: 2, baseRate: 1000n, bookingWindowDays: 40 };
  await prisma.unitType.create({ data: { ...common, name: "Room", bookingMode: "NIGHT", advanceNoticeHours: 24, units: { create: [{ name: "101" }, { name: "102" }] } } });
  await prisma.unitType.create({ data: { ...common, name: "Villa", bookingMode: "NIGHT", minDuration: 2, maxDuration: 5, units: { create: [{ name: "V1" }, { name: "Closed", isActive: false }] } } });
  await prisma.unitType.create({ data: { ...common, name: "Cottage", bookingMode: "DAY", openMinutes: 8 * 60, closeMinutes: 18 * 60, bufferMinutes: 30, units: { create: [{ name: "A" }] } } });
  await prisma.unitType.create({ data: { ...common, name: "Hall", bookingMode: "HOUR", openMinutes: 8 * 60, closeMinutes: 2 * 60, minDuration: 3, bufferMinutes: 60, units: { create: [{ name: "H" }] } } });
  for (const u of await prisma.unit.findMany()) unit[u.name] = u.id;
});

async function book(name: string, request: RangeRequest, extra: { status?: "PENDING"; holdUntil?: Date } = {}) {
  const result = await createBooking(
    prisma,
    settings,
    { propertyId: property.id, unitIds: [unit[name]], request, guests: 2, customer: { name: "Ana", phone: "+1 555 0101" }, source: "PHONE", status: "CONFIRMED", ignoreRules: true, ...extra },
    actor,
    // Holds in the past are made earlier.
    extra.holdUntil ? new Date(extra.holdUntil.getTime() - 3_600_000) : NOW,
  );
  if (!result.ok) throw new Error(result.error);
}

const nights = (checkIn: string, checkOut: string): RangeRequest => ({ mode: "NIGHT", checkIn, checkOut });

/** Whether a guest searching the website would be offered something. */
async function bookable(request: RangeRequest) {
  const results = await searchAvailability(prisma, settings, [property.id], request, 2, NOW, { online: true });
  return results.some((r) => r.freeUnits.length > 0 && r.problems.length === 0 && !r.error);
}

describe("the website's calendar", () => {
  it("offers exactly the stays that searching would offer", async () => {
    await book("101", nights("2027-01-08", "2027-01-11"));
    await book("102", nights("2027-01-07", "2027-01-10"));
    await book("V1", nights("2027-01-05", "2027-01-07"));
    await book("V1", nights("2027-01-08", "2027-01-12"));
    await book("101", nights("2027-01-14", "2027-01-15"), { status: "PENDING", holdUntil: new Date(NOW.getTime() - 60_000) }); // ran out
    await createBlock(prisma, settings, { unitId: unit["102"], startDate: "2027-01-13", endDate: "2027-01-16", reason: "Repairs" }, actor);
    const calendar = await publicAvailability(property, "NIGHT", settings.timeZone, NOW);
    expect(calendar.first).toBe("2027-01-04");

    for (let i = 0; i < 16; i++) {
      const checkIn = addDays("2027-01-04", i);
      const longest = dayInfo(calendar, checkIn)!.max;
      const offered = [];
      for (let n = 1; n <= 12; n++) if (await bookable(nights(checkIn, addDays(checkIn, n)))) offered.push(n);
      expect([checkIn, Math.min(longest, 12)]).toEqual([checkIn, offered.at(-1) ?? 0]);
    }
    expect(dayInfo(calendar, "2027-01-04")!.state).toBe("closed"); // too late to arrive today
    expect(dayInfo(calendar, "2027-01-08")!.state).toBe("full");
    expect(dayInfo(calendar, "2027-02-13")!.max).toBeGreaterThan(0); // last day of the 40-day window
    expect(dayInfo(calendar, "2027-02-14")?.max ?? 0).toBe(0);
  });

  it("does the same for day use", async () => {
    await book("A", { mode: "DAY", startDate: "2027-01-08", endDate: "2027-01-09" });
    const calendar = await publicAvailability(property, "DAY", settings.timeZone, NOW);
    for (let i = 0; i < 8; i++) {
      const startDate = addDays("2027-01-04", i);
      const longest = dayInfo(calendar, startDate)!.max;
      for (let n = 1; n <= 5; n++) {
        const endDate = addDays(startDate, n - 1);
        expect([startDate, n, longest >= n]).toEqual([startDate, n, await bookable({ mode: "DAY", startDate, endDate })]);
      }
    }
  });

  it("shows event days as free, partly taken or full", async () => {
    const event = (date: string, from: number, to: number) => book("H", { mode: "HOUR", date, startMinutes: from * 60, endMinutes: to * 60 });
    await event("2027-01-10", 10, 14);
    await event("2027-01-11", 11, 23); // leaves 8–10 and 0–2: both shorter than 3 hours
    await event("2027-01-12", 12, 22); // 8–11 fits exactly, with the cleanup hour
    const calendar = await publicAvailability(property, "HOUR", settings.timeZone, NOW);
    const states = ["2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12"].map((d) => dayInfo(calendar, d)!.state);
    expect(states).toEqual(["free", "partly", "full", "partly"]);
    expect(await bookable({ mode: "HOUR", date: "2027-01-12", startMinutes: 8 * 60, endMinutes: 11 * 60 })).toBe(true);
  });

  it("tells visitors only whether dates are open, never who booked", async () => {
    await book("101", nights("2027-01-08", "2027-01-11"));
    const calendar = await publicAvailability(property, "NIGHT", settings.timeZone, NOW);
    for (const day of calendar.days) expect(Object.keys(day).sort()).toEqual(["max", "state"]);
  });
});
