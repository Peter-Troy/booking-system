import { z } from "zod";
import { parsePercent } from "@/lib/money";
import { optionalEmail, optionalText, optionalUrl, requiredText } from "@/lib/form";
import { windowLengthMinutes } from "@/lib/time";
import { listField, moneyField, optionalMoneyField, optionalTimeField, dateField, timeField } from "./fields";
import { checkbox, optionalWholeNumber, wholeNumber } from "@/lib/form";

export const PROPERTY_TYPES = ["RESORT", "EVENT_PLACE", "VILLA", "OTHER"] as const;
export type PropertyTypeValue = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_TYPE_LABELS: Record<PropertyTypeValue, string> = {
  RESORT: "Resort",
  EVENT_PLACE: "Event place",
  VILLA: "Villa / private house",
  OTHER: "Other",
};

export const propertySchema = z.object({
  name: requiredText("Name", 120),
  type: z.enum(PROPERTY_TYPES, { error: "Choose a property type." }),
  description: optionalText(5000),
  address: optionalText(300),
  mapUrl: optionalUrl,
  contactPhone: optionalText(50),
  contactEmail: optionalEmail,
  checkInTime: timeField("Check-in time"),
  checkOutTime: timeField("Check-out time"),
  amenities: listField(50, 60),
  houseRules: optionalText(5000),
  cancellationPolicy: optionalText(5000),
});

export const BOOKING_MODES = ["NIGHT", "DAY", "HOUR"] as const;
export type BookingModeValue = (typeof BOOKING_MODES)[number];

export const BOOKING_MODE_INFO: Record<
  BookingModeValue,
  { label: string; one: string; many: string; description: string }
> = {
  NIGHT: {
    label: "By night",
    one: "night",
    many: "nights",
    description: "Guests choose a check-in and check-out date. For rooms and villas.",
  },
  DAY: {
    label: "By day",
    one: "day",
    many: "days",
    description: "Guests choose the date(s). For cottages, cabanas and day-use rooms.",
  },
  HOUR: {
    label: "By hour",
    one: "hour",
    many: "hours",
    description: "Guests choose a start and end time. For halls, gardens and event spaces.",
  },
};

export function unitTypeSchema(decimals: number) {
  return z
    .object({
      name: requiredText("Name", 100),
      label: requiredText("What one is called", 40),
      bookingMode: z.enum(BOOKING_MODES, { error: "Choose how this is booked." }),
      description: optionalText(5000),
      baseCapacity: wholeNumber("Guests included", 1, 10000),
      maxCapacity: wholeNumber("Maximum guests", 1, 10000),
      baseRate: moneyField("Price", decimals),
      weekendRate: optionalMoneyField("Weekend price", decimals),
      extraPersonFee: optionalMoneyField("Extra guest fee", decimals).transform((v) => v ?? 0n),
      minDuration: wholeNumber("Minimum length", 1, 365),
      maxDuration: optionalWholeNumber("Maximum length", 1, 365),
      openTime: optionalTimeField("Opening time"),
      closeTime: optionalTimeField("Closing time"),
      bufferMinutes: wholeNumber("Cleanup time", 0, 1440),
      advanceNoticeHours: wholeNumber("Advance notice", 0, 8760),
      bookingWindowDays: wholeNumber("How far ahead", 1, 1095),
      depositPercent: z
        .string()
        .optional()
        .transform((v, ctx) => {
          if (!v || !v.trim()) return 0;
          const basisPoints = parsePercent(v);
          if (basisPoints === null) {
            ctx.addIssue({ code: "custom", message: "Enter a percentage between 0 and 100." });
            return z.NEVER;
          }
          return Number(basisPoints);
        }),
      depositDueDays: z.preprocess((v) => (v === undefined || v === "" ? "7" : v), wholeNumber("Deposit due", 0, 365)),
      isActive: checkbox,
    })
    .superRefine((data, ctx) => {
      if (data.maxCapacity < data.baseCapacity) {
        ctx.addIssue({
          code: "custom",
          path: ["maxCapacity"],
          message: "Maximum guests can't be less than the guests included.",
        });
      }
      if (data.maxDuration !== null && data.maxDuration < data.minDuration) {
        ctx.addIssue({
          code: "custom",
          path: ["maxDuration"],
          message: "The maximum can't be less than the minimum.",
        });
      }
      if (data.bookingMode !== "NIGHT") {
        if (data.openTime === null) {
          ctx.addIssue({ code: "custom", path: ["openTime"], message: "Opening time is required." });
        }
        if (data.closeTime === null) {
          ctx.addIssue({ code: "custom", path: ["closeTime"], message: "Closing time is required." });
        }
      }
      if (data.bookingMode === "HOUR" && data.openTime !== null && data.closeTime !== null) {
        const openHours = windowLengthMinutes(data.openTime, data.closeTime) / 60;
        if (data.minDuration > openHours) {
          ctx.addIssue({
            code: "custom",
            path: ["minDuration"],
            message: `The minimum is longer than the opening hours (${openHours} hours).`,
          });
        }
      }
    });
}

export function seasonalRateSchema(decimals: number) {
  return z
    .object({
      name: requiredText("Name", 80),
      startDate: dateField("Start date"),
      endDate: dateField("End date"),
      rate: moneyField("Price", decimals),
      weekendRate: optionalMoneyField("Weekend price", decimals),
    })
    .refine((d) => d.endDate >= d.startDate, {
      path: ["endDate"],
      message: "The end date can't be before the start date.",
    });
}

export const unitNamesSchema = z.object({
  names: listField(100, 40).refine((names) => names.length > 0, "Enter at least one name."),
});

export const unitSchema = z.object({
  name: requiredText("Name", 40),
  notes: optionalText(500),
  isActive: checkbox,
});

export const ADD_ON_PRICING = ["PER_BOOKING", "PER_DURATION", "PER_GUEST"] as const;
export const ADD_ON_PRICING_LABELS: Record<(typeof ADD_ON_PRICING)[number], string> = {
  PER_BOOKING: "Per booking",
  PER_DURATION: "Per night / day / hour",
  PER_GUEST: "Per guest",
};

export function addOnSchema(decimals: number) {
  return z.object({
    name: requiredText("Name", 80),
    description: optionalText(500),
    price: moneyField("Price", decimals),
    pricing: z.enum(ADD_ON_PRICING, { error: "Choose how it is charged." }),
  });
}
