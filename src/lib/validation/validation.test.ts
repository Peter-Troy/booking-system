import { describe, expect, it } from "vitest";
import { propertySchema, seasonalRateSchema, unitNamesSchema, unitTypeSchema } from "./property";
import { feeSchema, pricingSchema, regionalSchema } from "./settings";

const validUnitType = {
  name: "Deluxe Room",
  label: "Room",
  bookingMode: "NIGHT",
  baseCapacity: "2",
  maxCapacity: "4",
  baseRate: "1,500.50",
  weekendRate: "",
  extraPersonFee: "",
  minDuration: "1",
  maxDuration: "",
  openTime: "",
  closeTime: "",
  bufferMinutes: "0",
  advanceNoticeHours: "0",
  bookingWindowDays: "365",
  isActive: "on",
};

function fieldErrors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));
}

describe("unit type rules", () => {
  const schema = unitTypeSchema(2);

  it("accepts a valid by-night room and converts prices", () => {
    const result = schema.safeParse(validUnitType);
    expect(result.success).toBe(true);
    expect(result.data?.baseRate).toBe(150050n);
    expect(result.data?.weekendRate).toBeNull();
    expect(result.data?.extraPersonFee).toBe(0n);
    expect(result.data?.maxDuration).toBeNull();
    expect(result.data?.isActive).toBe(true);
  });

  it("rejects a maximum guest count below the included guests", () => {
    const result = schema.safeParse({ ...validUnitType, baseCapacity: "4", maxCapacity: "2" });
    expect(fieldErrors(result).maxCapacity).toMatch(/can't be less/);
  });

  it("requires opening hours for by-hour and by-day units", () => {
    const result = schema.safeParse({ ...validUnitType, bookingMode: "HOUR" });
    const errors = fieldErrors(result);
    expect(errors.openTime).toBeDefined();
    expect(errors.closeTime).toBeDefined();
  });

  it("accepts halls that close after midnight", () => {
    const result = schema.safeParse({
      ...validUnitType,
      bookingMode: "HOUR",
      openTime: "20:00",
      closeTime: "02:00",
      minDuration: "4",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a minimum booking longer than the opening hours", () => {
    const result = schema.safeParse({
      ...validUnitType,
      bookingMode: "HOUR",
      openTime: "09:00",
      closeTime: "12:00",
      minDuration: "4",
    });
    expect(fieldErrors(result).minDuration).toMatch(/longer than the opening hours/);
  });

  it("rejects bad prices with a helpful message", () => {
    const result = schema.safeParse({ ...validUnitType, baseRate: "12.345" });
    expect(fieldErrors(result).baseRate).toMatch(/as a number/);
  });
});

describe("seasonal prices", () => {
  it("rejects an end date before the start date", () => {
    const result = seasonalRateSchema(2).safeParse({
      name: "Holidays",
      startDate: "2026-12-24",
      endDate: "2026-12-20",
      rate: "200",
    });
    expect(fieldErrors(result).endDate).toBeDefined();
  });

  it("rejects impossible dates", () => {
    const result = seasonalRateSchema(2).safeParse({
      name: "Holidays",
      startDate: "2026-02-30",
      endDate: "2026-03-02",
      rate: "200",
    });
    expect(fieldErrors(result).startDate).toBeDefined();
  });
});

describe("property and units", () => {
  it("splits amenities and unit names into clean lists", () => {
    const property = propertySchema.safeParse({
      name: "Beach",
      type: "RESORT",
      checkInTime: "14:00",
      checkOutTime: "12:00",
      amenities: "Pool, Wi-Fi\nParking, Pool",
    });
    expect(property.data?.amenities).toEqual(["Pool", "Wi-Fi", "Parking"]);
    expect(property.data?.checkInTime).toBe(840);

    const units = unitNamesSchema.safeParse({ names: "101, 102\n103" });
    expect(units.data?.names).toEqual(["101", "102", "103"]);
    expect(unitNamesSchema.safeParse({ names: " , " }).success).toBe(false);
  });
});

describe("settings", () => {
  it("validates currency, locale and time zone", () => {
    expect(regionalSchema.safeParse({ currency: "php", locale: "en-PH", timeZone: "Asia/Manila" }).data?.currency).toBe("PHP");
    expect(regionalSchema.safeParse({ currency: "ZZZZ", locale: "en", timeZone: "UTC" }).success).toBe(false);
    expect(regionalSchema.safeParse({ currency: "USD", locale: "en", timeZone: "Nowhere/City" }).success).toBe(false);
  });

  it("sorts and de-duplicates weekend days", () => {
    expect(pricingSchema.safeParse({ weekendNights: ["6", "5", "5"], weekendDays: [] }).data).toEqual({
      weekendNights: [5, 6],
      weekendDays: [],
    });
  });

  it("reads fees as percent or fixed amounts", () => {
    const schema = feeSchema(2);
    expect(schema.safeParse({ name: "VAT", type: "PERCENT", amount: "12", inclusive: "on" }).data).toMatchObject({
      amount: 1200n,
      inclusive: true,
    });
    expect(schema.safeParse({ name: "Cleaning", type: "FIXED", amount: "25.50" }).data?.amount).toBe(2550n);
    expect(schema.safeParse({ name: "Bad", type: "PERCENT", amount: "150" }).success).toBe(false);
  });
});
