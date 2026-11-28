import { z } from "zod";
import { checkbox, optionalText, requiredText, wholeNumber } from "@/lib/form";
import { isLocalDate, localToInstant, type RangeRequest } from "@/lib/bookings/time";
import { parseTimeOfDay } from "@/lib/time";
import { moneyField, optionalMoneyField } from "./fields";

const localDate = (label: string) =>
  z.string({ error: `${label} is required.` }).trim().refine(isLocalDate, `${label} is required.`);

const timeOfDay = (label: string) =>
  z.string({ error: `${label} is required.` }).transform((value, ctx) => {
    const minutes = parseTimeOfDay(value);
    if (minutes === null) {
      ctx.addIssue({ code: "custom", message: `${label} is required.` });
      return z.NEVER;
    }
    return minutes;
  });

const guests = wholeNumber("Guests", 1, 10000);

/** What staff typed to search, turned into a date/time request. */
export const searchSchema = z.discriminatedUnion("mode", [
  z
    .object({ mode: z.literal("NIGHT"), checkIn: localDate("Check-in"), checkOut: localDate("Check-out"), guests })
    .refine((d) => d.checkOut > d.checkIn, { path: ["checkOut"], message: "Check-out must be after check-in." }),
  z
    .object({ mode: z.literal("DAY"), startDate: localDate("First day"), endDate: localDate("Last day"), guests })
    .refine((d) => d.endDate >= d.startDate, { path: ["endDate"], message: "The last day can't be before the first day." }),
  z.object({
    mode: z.literal("HOUR"),
    date: localDate("Date"),
    startTime: timeOfDay("Start time"),
    endTime: timeOfDay("End time"),
    guests,
  }),
]);

export type SearchInput = z.output<typeof searchSchema>;

export function toRangeRequest(input: SearchInput): RangeRequest {
  switch (input.mode) {
    case "NIGHT":
      return { mode: "NIGHT", checkIn: input.checkIn, checkOut: input.checkOut };
    case "DAY":
      return { mode: "DAY", startDate: input.startDate, endDate: input.endDate };
    case "HOUR":
      return { mode: "HOUR", date: input.date, startMinutes: input.startTime, endMinutes: input.endTime };
  }
}

export const BOOKING_SOURCES = ["PHONE", "WALK_IN"] as const;
export const SOURCE_LABELS: Record<"PHONE" | "WALK_IN" | "ONLINE", string> = {
  PHONE: "Phone",
  WALK_IN: "Walk-in",
  ONLINE: "Online",
};

/** The guest and booking details on the second step of a new booking. */
export function bookingDetailsSchema(decimals: number, timeZone: string) {
  return z
    .object({
      customerId: z.string().trim().optional().transform((v) => v || null),
      customerName: z.string().trim().max(120).optional(),
      customerPhone: z.string().trim().max(50).optional(),
      customerEmail: z
        .string()
        .trim()
        .optional()
        .transform((v) => v || null)
        .pipe(z.email("Enter a valid email address.").nullable()),
      source: z.enum(BOOKING_SOURCES, { error: "Choose how the booking came in." }),
      status: z.enum(["CONFIRMED", "PENDING"], { error: "Choose confirmed or pencil booking." }),
      holdDate: z.string().trim().optional(),
      holdTime: z.string().trim().optional(),
      eventType: optionalText(80),
      notes: optionalText(2000),
      discount: optionalMoneyField("Discount", decimals).transform((v) => v ?? 0n),
      discountReason: optionalText(200),
      ignoreRules: checkbox,
    })
    .transform((d, ctx) => {
      if (!d.customerId && (!d.customerName || !d.customerPhone)) {
        if (!d.customerName) ctx.addIssue({ code: "custom", path: ["customerName"], message: "Enter the guest's name." });
        if (!d.customerPhone) ctx.addIssue({ code: "custom", path: ["customerPhone"], message: "Enter a phone number." });
        return z.NEVER;
      }
      let holdUntil: Date | null = null;
      if (d.status === "PENDING" && d.holdDate) {
        const minutes = parseTimeOfDay(d.holdTime || "18:00");
        if (!isLocalDate(d.holdDate) || minutes === null) {
          ctx.addIssue({ code: "custom", path: ["holdDate"], message: "Enter when the hold ends." });
          return z.NEVER;
        }
        holdUntil = localToInstant(d.holdDate, minutes, timeZone);
      }
      if (d.discount > 0n && !d.discountReason) {
        ctx.addIssue({ code: "custom", path: ["discountReason"], message: "Give a reason for the discount." });
        return z.NEVER;
      }
      return { ...d, holdUntil };
    });
}

export const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "EWALLET", "CARD", "OTHER"] as const;
export const PAYMENT_METHOD_LABELS: Record<(typeof PAYMENT_METHODS)[number], string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  EWALLET: "E-wallet",
  CARD: "Card",
  OTHER: "Other",
};

export function paymentSchema(decimals: number) {
  return z.object({
    amount: moneyField("Amount", decimals),
    method: z.enum(PAYMENT_METHODS, { error: "Choose how it was paid." }),
    reference: optionalText(100),
    note: optionalText(500),
    paidOn: localDate("Payment date"),
  });
}

export const blockSchema = z
  .object({
    unitId: z.string().min(1, "Choose a unit."),
    startDate: localDate("From"),
    endDate: localDate("Until"),
    reason: requiredText("Reason", 120),
  })
  .refine((d) => d.endDate >= d.startDate, { path: ["endDate"], message: "The last day can't be before the first day." });

export const customerSchema = z.object({
  name: requiredText("Name", 120),
  phone: requiredText("Phone", 50),
  email: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .pipe(z.email("Enter a valid email address.").nullable()),
  notes: optionalText(2000),
});

/** What a guest fills in to send a booking request from the website. */
export const onlineRequestSchema = z.object({
  customerName: requiredText("Your name", 120),
  customerPhone: requiredText("Phone number", 50).refine((v) => v.replace(/\D/g, "").length >= 7, "Enter a phone number we can call."),
  customerEmail: z.string({ error: "Email is required." }).trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  eventType: optionalText(80),
  notes: optionalText(1000),
  agree: z.literal("on", { error: "Please confirm you've read the house rules and cancellation policy." }),
});
