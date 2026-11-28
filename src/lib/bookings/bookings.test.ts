import { describe, expect, it } from "vitest";
import { applyFees, depositFor, mulDivRound, quoteUnit, type UnitPricing } from "./pricing";
import { checkRules, type RuleSettings } from "./rules";
import { canMoveTo, HOLDS_CALENDAR } from "./status";
import { addDays, computeRange, daysBetween, instantToLocal, localToInstant, weekdayOf } from "./time";
import { isOverlapError, newAccessToken, newBookingRef, normaliseRef } from "./codes";

const TZ = "Asia/Manila"; // UTC+8, no daylight saving
const fmt = (a: bigint) => `$${(Number(a) / 100).toFixed(2)}`;
const weekend = { weekendNights: [5, 6], weekendDays: [0, 6] };

describe("dates and times", () => {
  it("does calendar maths", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-12-20", "2026-12-23")).toBe(3);
    expect(weekdayOf("2026-12-25")).toBe(5); // Friday
  });

  it("converts local times to exact moments and back", () => {
    const instant = localToInstant("2026-12-20", 14 * 60, TZ);
    expect(instant.toISOString()).toBe("2026-12-20T06:00:00.000Z");
    expect(instantToLocal(instant, TZ)).toEqual({ date: "2026-12-20", minutes: 840 });
  });

  it("handles daylight-saving changes", () => {
    // New York clocks go back on 1 Nov 2026: that day has 25 hours.
    const start = localToInstant("2026-10-31", 14 * 60, "America/New_York");
    const end = localToInstant("2026-11-01", 12 * 60, "America/New_York");
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(23);
  });
});

describe("booking ranges", () => {
  const timing = { checkInMinutes: 840, checkOutMinutes: 720, openMinutes: 480, closeMinutes: 1080 };

  it("by night: check-in time to check-out time, counting nights", () => {
    const r = computeRange({ mode: "NIGHT", checkIn: "2026-12-20", checkOut: "2026-12-23" }, timing, TZ);
    expect(r.units).toBe(3);
    expect(r.chargedDates).toEqual(["2026-12-20", "2026-12-21", "2026-12-22"]);
    expect(r.startAt.toISOString()).toBe("2026-12-20T06:00:00.000Z");
    expect(r.endAt.toISOString()).toBe("2026-12-23T04:00:00.000Z");
  });

  it("back-to-back stays don't overlap (out at 12:00, in at 14:00)", () => {
    const a = computeRange({ mode: "NIGHT", checkIn: "2026-12-20", checkOut: "2026-12-22" }, timing, TZ);
    const b = computeRange({ mode: "NIGHT", checkIn: "2026-12-22", checkOut: "2026-12-24" }, timing, TZ);
    expect(a.endAt < b.startAt).toBe(true);
  });

  it("by day: opening to closing, including days closing after midnight", () => {
    const r = computeRange({ mode: "DAY", startDate: "2026-12-20", endDate: "2026-12-21" }, timing, TZ);
    expect(r.units).toBe(2);
    const late = computeRange(
      { mode: "DAY", startDate: "2026-12-20", endDate: "2026-12-20" },
      { ...timing, openMinutes: 20 * 60, closeMinutes: 2 * 60 },
      TZ,
    );
    expect((late.endAt.getTime() - late.startAt.getTime()) / 3_600_000).toBe(6);
  });

  it("by hour: events can end after midnight", () => {
    const r = computeRange({ mode: "HOUR", date: "2026-12-31", startMinutes: 20 * 60, endMinutes: 2 * 60 }, timing, TZ);
    expect(r.durationMinutes).toBe(360);
    expect(instantToLocal(r.endAt, TZ).date).toBe("2027-01-01");
  });

  it("refuses empty or reversed ranges", () => {
    expect(() => computeRange({ mode: "NIGHT", checkIn: "2026-12-20", checkOut: "2026-12-20" }, timing, TZ)).toThrow();
    expect(() => computeRange({ mode: "DAY", startDate: "2026-12-21", endDate: "2026-12-20" }, timing, TZ)).toThrow();
  });
});

describe("pricing", () => {
  const room: UnitPricing = {
    mode: "NIGHT",
    baseRate: 8000n,
    weekendRate: 10000n,
    extraPersonFee: 1500n,
    baseCapacity: 2,
    seasonalRates: [{ name: "Christmas", startDate: "2026-12-24", endDate: "2026-12-26", rate: 13000n, weekendRate: null }],
  };

  it("uses normal, weekend and holiday prices night by night", () => {
    // Mon 21 → Mon 28 Dec 2026: Mon–Wed normal, Thu–Sat Christmas, Sun normal... Fri/Sat would be weekend.
    const q = quoteUnit(room, ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"], 0, 0, weekend, fmt);
    expect(q.lines.map((l) => l.label)).toEqual([
      "3 nights × $80.00",
      "3 nights × $130.00 (Christmas)",
      "1 night × $80.00",
    ]);
    expect(q.total).toBe(3n * 8000n + 3n * 13000n + 8000n);
  });

  it("uses the weekend price on Friday and Saturday nights", () => {
    const q = quoteUnit(room, ["2026-12-04", "2026-12-05", "2026-12-06"], 0, 0, weekend, fmt);
    expect(q.total).toBe(10000n + 10000n + 8000n);
  });

  it("charges extra guests per night", () => {
    const q = quoteUnit(room, ["2026-12-07", "2026-12-08"], 0, 1, weekend, fmt);
    expect(q.lines.at(-1)?.label).toBe("1 extra guest × 2 nights × $15.00");
    expect(q.total).toBe(2n * 8000n + 2n * 1500n);
  });

  it("charges by-hour bookings for the exact length", () => {
    const hall: UnitPricing = { ...room, mode: "HOUR", baseRate: 5000n, weekendRate: 6500n, seasonalRates: [] };
    expect(quoteUnit(hall, ["2026-12-07"], 150, 0, weekend, fmt).total).toBe(12500n); // Mon, 2.5 h
    expect(quoteUnit(hall, ["2026-12-05"], 180, 0, weekend, fmt).total).toBe(19500n); // Sat, 3 h weekend
  });

  it("adds fees on top or shows included fees", () => {
    const fees = applyFees(10000n, [
      { name: "Service charge", type: "PERCENT", amount: 1000n, inclusive: false },
      { name: "VAT", type: "PERCENT", amount: 1200n, inclusive: true },
      { name: "Cleaning", type: "FIXED", amount: 500n, inclusive: false },
    ]);
    expect(fees.added).toBe(1000n + 500n);
    expect(fees.lines[1]).toMatchObject({ label: "Includes VAT 12%", amount: 1071n, inclusive: true });
  });

  it("rounds to the nearest smallest unit", () => {
    expect(mulDivRound(1001n, 1n, 2n)).toBe(501n);
    expect(depositFor(12345n, 2000)).toBe(2469n);
    expect(depositFor(12345n, 0)).toBe(0n);
  });
});

describe("booking rules", () => {
  const hallRules: RuleSettings = {
    mode: "HOUR",
    maxCapacity: 100,
    minDuration: 3,
    maxDuration: 8,
    openMinutes: 8 * 60,
    closeMinutes: 2 * 60,
    advanceNoticeHours: 48,
    bookingWindowDays: 365,
  };
  const timing = { checkInMinutes: 840, checkOutMinutes: 720, openMinutes: 480, closeMinutes: 120 };
  const now = new Date("2026-12-01T00:00:00Z");
  const check = (start: number, end: number, guests = 50, online = false) => {
    const request = { mode: "HOUR" as const, date: "2026-12-20", startMinutes: start, endMinutes: end };
    return checkRules(hallRules, request, computeRange(request, timing, TZ), guests, { online, now }).map((p) => p.rule);
  };

  it("accepts a booking inside the rules", () => {
    expect(check(18 * 60, 23 * 60)).toEqual([]);
  });

  it("checks minimum and maximum length", () => {
    expect(check(18 * 60, 20 * 60)).toContain("minDuration");
    expect(check(9 * 60, 18 * 60)).toContain("maxDuration");
  });

  it("checks opening hours, including closing after midnight", () => {
    expect(check(21 * 60, 2 * 60)).toEqual([]);
    expect(check(22 * 60, 3 * 60)).toContain("openingHours");
    expect(check(6 * 60, 10 * 60)).toContain("openingHours");
  });

  it("checks capacity", () => {
    expect(check(18 * 60, 22 * 60, 101)).toContain("capacity");
  });

  it("applies advance notice only to online bookings", () => {
    const request = { mode: "HOUR" as const, date: "2026-12-02", startMinutes: 18 * 60, endMinutes: 22 * 60 };
    const range = computeRange(request, timing, TZ);
    expect(checkRules(hallRules, request, range, 10, { online: false, now }).map((p) => p.rule)).toEqual([]);
    expect(checkRules(hallRules, request, range, 10, { online: true, now }).map((p) => p.rule)).toContain("advanceNotice");
  });

  it("refuses times that have passed", () => {
    const request = { mode: "HOUR" as const, date: "2026-11-20", startMinutes: 18 * 60, endMinutes: 22 * 60 };
    expect(checkRules(hallRules, request, computeRange(request, timing, TZ), 10, { online: false, now }).map((p) => p.rule)).toContain("past");
  });
});

describe("statuses", () => {
  it("allows only sensible status changes", () => {
    expect(canMoveTo("PENDING", "CONFIRMED")).toBe(true);
    expect(canMoveTo("CONFIRMED", "CHECKED_IN")).toBe(true);
    expect(canMoveTo("CHECKED_IN", "COMPLETED")).toBe(true);
    expect(canMoveTo("COMPLETED", "CANCELLED")).toBe(false);
    expect(canMoveTo("CANCELLED", "CONFIRMED")).toBe(false);
    expect(canMoveTo("PENDING", "CHECKED_IN")).toBe(false);
  });

  it("only pending, confirmed and checked-in bookings hold dates", () => {
    expect([...HOLDS_CALENDAR].sort()).toEqual(["CHECKED_IN", "CONFIRMED", "PENDING"]);
  });
});

describe("codes", () => {
  it("makes readable random references and long private tokens", () => {
    const refs = new Set(Array.from({ length: 500 }, () => newBookingRef()));
    expect(refs.size).toBe(500);
    for (const ref of refs) expect(ref).toMatch(/^BK-[2-9A-HJKMNP-Z]{6}$/);
    expect(newAccessToken().length).toBeGreaterThanOrEqual(32);
    expect(normaliseRef(" bk 7kq2m9 ")).toBe("BK-7KQ2M9");
  });

  it("recognises the no-overlap database error", () => {
    expect(isOverlapError({ meta: { cause: 'conflicting key value violates exclusion constraint "BookingItem_no_overlap"' } })).toBe(true);
    expect(isOverlapError(new Error("something else"))).toBe(false);
  });
});
