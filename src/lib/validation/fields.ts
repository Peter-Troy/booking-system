import { z } from "zod";
import { parseMoney, parsePercent } from "@/lib/money";
import { parseTimeOfDay } from "@/lib/time";

/** Required price typed by a person, turned into the smallest currency unit. */
export const moneyField = (label: string, decimals: number) =>
  z.string({ error: `${label} is required.` }).transform((value, ctx) => {
    const amount = parseMoney(value, decimals);
    if (amount === null) {
      ctx.addIssue({
        code: "custom",
        message: value.trim()
          ? `Enter ${label.toLowerCase()} as a number, e.g. ${decimals ? "1500.00" : "1500"}.`
          : `${label} is required.`,
      });
      return z.NEVER;
    }
    return amount;
  });

/** Optional price: empty means "not set" (null). */
export const optionalMoneyField = (label: string, decimals: number) =>
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value || value.trim() === "") return null;
      const amount = parseMoney(value, decimals);
      if (amount === null) {
        ctx.addIssue({
          code: "custom",
          message: `Enter ${label.toLowerCase()} as a number, e.g. ${decimals ? "1500.00" : "1500"}.`,
        });
        return z.NEVER;
      }
      return amount;
    });

export const percentField = (label: string) =>
  z.string().transform((value, ctx) => {
    const amount = parsePercent(value);
    if (amount === null) {
      ctx.addIssue({ code: "custom", message: `Enter ${label.toLowerCase()} between 0 and 100, e.g. 12 or 12.5.` });
      return z.NEVER;
    }
    return amount;
  });

export const timeField = (label: string) =>
  z.string({ error: `${label} is required.` }).transform((value, ctx) => {
    const minutes = parseTimeOfDay(value);
    if (minutes === null) {
      ctx.addIssue({ code: "custom", message: `${label} is required.` });
      return z.NEVER;
    }
    return minutes;
  });

export const optionalTimeField = (label: string) =>
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value || value.trim() === "") return null;
      const minutes = parseTimeOfDay(value);
      if (minutes === null) {
        ctx.addIssue({ code: "custom", message: `${label} is not a valid time.` });
        return z.NEVER;
      }
      return minutes;
    });

/** A calendar date typed as YYYY-MM-DD, kept as a UTC midnight Date for @db.Date columns. */
export const dateField = (label: string) =>
  z.string({ error: `${label} is required.` }).transform((value, ctx) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.trim()) {
      ctx.addIssue({ code: "custom", message: `${label} is required.` });
      return z.NEVER;
    }
    return date;
  });

/** Comma- or line-separated list → trimmed, de-duplicated items. */
export const listField = (maxItems: number, maxLength: number) =>
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      const items = [...new Set((value ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
      if (items.length > maxItems) {
        ctx.addIssue({ code: "custom", message: `Please enter at most ${maxItems} items.` });
        return z.NEVER;
      }
      if (items.some((item) => item.length > maxLength)) {
        ctx.addIssue({ code: "custom", message: `Each item can be at most ${maxLength} characters.` });
        return z.NEVER;
      }
      return items;
    });
