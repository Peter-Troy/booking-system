import type { LocalDate } from "./time";
import { weekdayOf } from "./time";

export type Mode = "NIGHT" | "DAY" | "HOUR";

export type SeasonalPrice = {
  name: string;
  startDate: LocalDate;
  /** Inclusive. */
  endDate: LocalDate;
  rate: bigint;
  weekendRate: bigint | null;
};

export type UnitPricing = {
  mode: Mode;
  baseRate: bigint;
  weekendRate: bigint | null;
  extraPersonFee: bigint;
  baseCapacity: number;
  seasonalRates: SeasonalPrice[];
};

export type WeekendDays = { weekendNights: number[]; weekendDays: number[] };

export type PriceLine = { label: string; amount: bigint };

/** a × b / c, rounded to the nearest whole unit (halves round up). For non-negative values. */
export function mulDivRound(a: bigint, b: bigint, c: bigint): bigint {
  return (a * b * 2n + c) / (c * 2n);
}

function rateFor(date: LocalDate, pricing: UnitPricing, weekend: WeekendDays) {
  const isWeekend = (pricing.mode === "NIGHT" ? weekend.weekendNights : weekend.weekendDays).includes(
    weekdayOf(date),
  );
  const season = pricing.seasonalRates.find((s) => s.startDate <= date && date <= s.endDate);
  if (season) {
    const useWeekend = isWeekend && season.weekendRate !== null;
    return {
      rate: useWeekend ? (season.weekendRate as bigint) : season.rate,
      kind: useWeekend ? `${season.name}, weekend` : season.name,
    };
  }
  if (isWeekend && pricing.weekendRate !== null) return { rate: pricing.weekendRate, kind: "weekend" };
  return { rate: pricing.baseRate, kind: "" };
}

const WORDS: Record<Mode, [string, string]> = {
  NIGHT: ["night", "nights"],
  DAY: ["day", "days"],
  HOUR: ["hour", "hours"],
};

function hoursText(minutes: number) {
  const hours = minutes / 60;
  const text = Number.isInteger(hours) ? String(hours) : hours.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `${text} ${hours === 1 ? "hour" : "hours"}`;
}

export type UnitQuote = { lines: PriceLine[]; total: bigint };

/**
 * Price of one unit for the charged dates.
 * By night / by day: each night or day gets its own rate (holiday → weekend → normal).
 * By hour: the rate of the start date, times the length in hours.
 * Extra guests above the included number pay the extra-guest fee per night / day / hour.
 */
export function quoteUnit(
  pricing: UnitPricing,
  chargedDates: LocalDate[],
  durationMinutes: number,
  extraGuests: number,
  weekend: WeekendDays,
  formatAmount: (amount: bigint) => string,
): UnitQuote {
  const lines: PriceLine[] = [];
  const [one, many] = WORDS[pricing.mode];

  if (pricing.mode === "HOUR") {
    const { rate, kind } = rateFor(chargedDates[0], pricing, weekend);
    const amount = mulDivRound(rate, BigInt(durationMinutes), 60n);
    lines.push({
      label: `${hoursText(durationMinutes)} × ${formatAmount(rate)}${kind ? ` (${kind})` : ""}`,
      amount,
    });
    if (extraGuests > 0 && pricing.extraPersonFee > 0n) {
      const extra = mulDivRound(pricing.extraPersonFee * BigInt(extraGuests), BigInt(durationMinutes), 60n);
      lines.push({
        label: `${extraGuests} extra guest${extraGuests === 1 ? "" : "s"} × ${hoursText(durationMinutes)} × ${formatAmount(pricing.extraPersonFee)}`,
        amount: extra,
      });
    }
  } else {
    // Group neighbouring nights/days that share a rate: "2 nights × $80", "1 night × $100 (weekend)".
    const groups: { rate: bigint; kind: string; count: number }[] = [];
    for (const date of chargedDates) {
      const { rate, kind } = rateFor(date, pricing, weekend);
      const last = groups.at(-1);
      if (last && last.rate === rate && last.kind === kind) last.count++;
      else groups.push({ rate, kind, count: 1 });
    }
    for (const g of groups) {
      lines.push({
        label: `${g.count} ${g.count === 1 ? one : many} × ${formatAmount(g.rate)}${g.kind ? ` (${g.kind})` : ""}`,
        amount: g.rate * BigInt(g.count),
      });
    }
    if (extraGuests > 0 && pricing.extraPersonFee > 0n) {
      const count = chargedDates.length;
      lines.push({
        label: `${extraGuests} extra guest${extraGuests === 1 ? "" : "s"} × ${count} ${count === 1 ? one : many} × ${formatAmount(pricing.extraPersonFee)}`,
        amount: pricing.extraPersonFee * BigInt(extraGuests) * BigInt(count),
      });
    }
  }

  return { lines, total: lines.reduce((sum, l) => sum + l.amount, 0n) };
}

export type FeeRule = { name: string; type: "PERCENT" | "FIXED"; amount: bigint; inclusive: boolean };

export type FeeLine = { label: string; amount: bigint; inclusive: boolean };

/**
 * Taxes and fees on an amount. Fees not included in prices are added on top;
 * included ones are shown as "includes …" and don't change the total.
 */
export function applyFees(base: bigint, fees: FeeRule[]) {
  const lines: FeeLine[] = [];
  let added = 0n;
  for (const fee of fees) {
    let amount: bigint;
    if (fee.type === "PERCENT") {
      amount = fee.inclusive
        ? base - mulDivRound(base, 10000n, 10000n + fee.amount)
        : mulDivRound(base, fee.amount, 10000n);
    } else {
      amount = fee.amount;
    }
    const pct = fee.type === "PERCENT" ? ` ${(Number(fee.amount) / 100).toString()}%` : "";
    lines.push({
      label: fee.inclusive ? `Includes ${fee.name}${pct}` : `${fee.name}${pct}`,
      amount,
      inclusive: fee.inclusive,
    });
    if (!fee.inclusive) added += amount;
  }
  return { lines, added };
}

/** Deposit for an amount, given as basis points (2000 = 20%). */
export function depositFor(amount: bigint, basisPoints: number): bigint {
  if (basisPoints <= 0) return 0n;
  return mulDivRound(amount, BigInt(basisPoints), 10000n);
}
