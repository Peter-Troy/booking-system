import { z } from "zod";
import { isValidCurrency } from "@/lib/money";
import { isValidTimeZone } from "@/lib/time";
import { optionalEmail, optionalText, optionalUrl, requiredText, wholeNumber } from "@/lib/form";
import { moneyField, percentField } from "./fields";

export const businessSchema = z.object({
  businessName: requiredText("Business name", 120),
  tagline: optionalText(160),
  contactEmail: optionalEmail,
  contactPhone: optionalText(50),
  address: optionalText(300),
  websiteUrl: optionalUrl,
  facebookUrl: optionalUrl,
  instagramUrl: optionalUrl,
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour."),
});

function isValidLocale(locale: string) {
  try {
    return Intl.getCanonicalLocales(locale).length === 1;
  } catch {
    return false;
  }
}

export const regionalSchema = z.object({
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isValidCurrency, "Choose a valid 3-letter currency code, e.g. USD, PHP, EUR."),
  locale: z.string().trim().refine(isValidLocale, "Choose a valid language and region."),
  timeZone: z.string().trim().refine(isValidTimeZone, "Choose a valid time zone."),
});

const weekdayList = z
  .array(z.coerce.number().int().min(0).max(6))
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

export const pricingSchema = z.object({
  weekendNights: weekdayList,
  weekendDays: weekdayList,
});

export const onlineBookingSchema = z.object({
  holdHours: wholeNumber("Hold time", 1, 168),
  cancelCutoffHours: wholeNumber("Cancellation cut-off", 0, 720),
  maxOpenRequests: wholeNumber("Open requests per guest", 1, 10),
  onlineRequests: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export const FEE_TYPES = ["PERCENT", "FIXED"] as const;

export function feeSchema(decimals: number) {
  return z
    .object({
      name: requiredText("Name", 60),
      type: z.enum(FEE_TYPES, { error: "Choose percent or fixed amount." }),
      amount: z.string(),
      inclusive: z
        .string()
        .optional()
        .transform((v) => v === "on"),
    })
    .transform((data, ctx) => {
      const parsed =
        data.type === "PERCENT"
          ? percentField("The percentage").safeParse(data.amount)
          : moneyField("The amount", decimals).safeParse(data.amount);
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", path: ["amount"], message: parsed.error.issues[0]?.message ?? "Invalid amount." });
        return z.NEVER;
      }
      return { ...data, amount: parsed.data };
    });
}
