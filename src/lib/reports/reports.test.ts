import { describe, expect, it } from "vitest";
import { auditChanges } from "@/lib/audit-diff";
import { csvCell, toCsv } from "@/lib/csv";
import { coveredDates, datesInPeriod, monthOf, overlapMinutes, periodPresets, readPeriod } from "./period";

describe("CSV files", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Cruz, "Ana"')).toBe('"Cruz, ""Ana"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12n)).toBe("12");
  });

  it("stops guest-typed text from running as a spreadsheet formula, but keeps negative numbers", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1 555 0101")).toBe("'+1 555 0101");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-150.00")).toBe("-150.00");
  });

  it("starts with a byte-order mark and uses Windows line endings", () => {
    expect(toCsv([["a", "b"], [1, 2]])).toBe("﻿a,b\r\n1,2\r\n");
  });
});

describe("report periods", () => {
  it("defaults to the current month, including February in a leap year", () => {
    expect(readPeriod({}, "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29", days: 29 });
    expect(monthOf("2026-12-31")).toEqual({ from: "2026-12-01", to: "2026-12-31", days: 31 });
  });

  it("ignores bad dates and caps very long periods at 366 days", () => {
    expect(readPeriod({ from: "2026-02-30", to: "2026-03-01" }, "2026-11-28").from).toBe("2026-11-01");
    expect(readPeriod({ from: "2026-05-01", to: "2026-04-01" }, "2026-11-28").from).toBe("2026-11-01");
    expect(readPeriod({ from: "2020-01-01", to: "2026-01-01" }, "2026-11-28")).toEqual({ from: "2020-01-01", to: "2020-12-31", days: 366 });
  });

  it("offers last month across a year boundary", () => {
    const presets = periodPresets("2027-01-15");
    expect(presets.find((p) => p.label === "Last month")?.period).toEqual({ from: "2026-12-01", to: "2026-12-31", days: 31 });
  });
});

describe("counting nights and days", () => {
  const tz = "Asia/Manila";
  it("counts a two-night stay as the nights of check-in day and the day after", () => {
    // Dec 30 14:00 → Jan 1 12:00 Manila time.
    const stay = coveredDates("NIGHT", new Date("2026-12-30T06:00:00Z"), new Date("2027-01-01T04:00:00Z"), tz);
    expect(stay).toEqual({ start: "2026-12-30", count: 2 });
    // Both nights are in December, so January has none; a period starting Dec 31 has one.
    expect(datesInPeriod(stay.start, stay.count, { from: "2027-01-01", to: "2027-01-31", days: 31 })).toBe(0);
    expect(datesInPeriod(stay.start, stay.count, { from: "2026-12-31", to: "2027-01-31", days: 32 })).toBe(1);
  });

  it("counts a day that closes after midnight as one day", () => {
    // 20:00 → 02:00 the next day.
    expect(coveredDates("DAY", new Date("2027-01-10T12:00:00Z"), new Date("2027-01-10T18:00:00Z"), tz)).toEqual({ start: "2027-01-10", count: 1 });
  });

  it("counts a block from midnight to midnight by its days", () => {
    expect(coveredDates("BLOCK", new Date("2027-01-09T16:00:00Z"), new Date("2027-01-12T16:00:00Z"), tz)).toEqual({ start: "2027-01-10", count: 3 });
  });

  it("measures hours inside the period only", () => {
    const from = new Date("2027-01-01T00:00:00Z");
    const to = new Date("2027-01-02T00:00:00Z");
    expect(overlapMinutes(new Date("2026-12-31T22:00:00Z"), new Date("2027-01-01T02:00:00Z"), from, to)).toBe(120);
    expect(overlapMinutes(new Date("2027-01-03T00:00:00Z"), new Date("2027-01-03T02:00:00Z"), from, to)).toBe(0);
  });
});

describe("change log details", () => {
  it("lists only the fields that changed", () => {
    expect(auditChanges({ id: "1", name: "Ana", phone: "1", updatedAt: "x" }, { id: "1", name: "Ana Cruz", phone: "1", updatedAt: "y" })).toEqual([
      { field: "name", before: "Ana", after: "Ana Cruz" },
    ]);
  });

  it("shows new records as after-only and handles empty entries", () => {
    expect(auditChanges(null, { total: "8000", units: [{ name: "101" }] })).toEqual([
      { field: "total", before: "—", after: "8000" },
      { field: "units", before: "—", after: '[{"name":"101"}]' },
    ]);
    expect(auditChanges(null, null)).toEqual([]);
  });
});
