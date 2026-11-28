import { addDays, daysBetween, instantToLocal, isLocalDate, type LocalDate } from "@/lib/bookings/time";

/** A report period: calendar dates in the business's time zone, both inclusive. */
export type Period = { from: LocalDate; to: LocalDate; days: number };

export const MAX_PERIOD_DAYS = 366;

function period(from: LocalDate, to: LocalDate): Period {
  return { from, to, days: daysBetween(from, to) + 1 };
}

export function monthOf(date: LocalDate): Period {
  const first = `${date.slice(0, 7)}-01`;
  const [y, m] = first.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return period(first, addDays(next, -1));
}

/** The period asked for in the address bar, or this month when it's missing or invalid. */
export function readPeriod(params: { from?: string; to?: string }, today: LocalDate): Period {
  const { from, to } = params;
  if (!from || !to || !isLocalDate(from) || !isLocalDate(to) || to < from) return monthOf(today);
  if (daysBetween(from, to) + 1 > MAX_PERIOD_DAYS) return period(from, addDays(from, MAX_PERIOD_DAYS - 1));
  return period(from, to);
}

export function periodPresets(today: LocalDate): { label: string; period: Period }[] {
  const thisMonth = monthOf(today);
  const lastMonth = monthOf(addDays(thisMonth.from, -1));
  const nextMonth = monthOf(addDays(thisMonth.to, 1));
  const year = today.slice(0, 4);
  return [
    { label: "This month", period: thisMonth },
    { label: "Last month", period: lastMonth },
    { label: "Next month", period: nextMonth },
    { label: "Last 30 days", period: period(addDays(today, -29), today) },
    { label: `Year ${year}`, period: period(`${year}-01-01`, `${year}-12-31`) },
  ];
}

/** Dates of [start, start + count) that fall inside the period. */
export function datesInPeriod(start: LocalDate, count: number, p: Period): number {
  if (count <= 0) return 0;
  const end = addDays(start, count - 1);
  const first = start > p.from ? start : p.from;
  const last = end < p.to ? end : p.to;
  return last < first ? 0 : daysBetween(first, last) + 1;
}

/**
 * The nights or days a calendar entry takes, as a first date and a count.
 * - Nights and blocks: from the start date up to (not including) the end date.
 *   A stay checking in Dec 20 and out Dec 22 is the nights of Dec 20 and 21.
 * - Days: one per started 24 hours, so a day that closes after midnight is still one day.
 */
export function coveredDates(
  kind: "NIGHT" | "DAY" | "BLOCK",
  startAt: Date,
  endAt: Date,
  timeZone: string,
): { start: LocalDate; count: number } {
  const start = instantToLocal(startAt, timeZone).date;
  if (kind === "DAY") return { start, count: Math.max(1, Math.ceil((endAt.getTime() - startAt.getTime()) / 86_400_000)) };
  return { start, count: Math.max(1, daysBetween(start, instantToLocal(endAt, timeZone).date)) };
}

/** Minutes of [startAt, endAt) inside [from, to). */
export function overlapMinutes(startAt: Date, endAt: Date, from: Date, to: Date): number {
  const start = Math.max(startAt.getTime(), from.getTime());
  const end = Math.min(endAt.getTime(), to.getTime());
  return end > start ? Math.round((end - start) / 60_000) : 0;
}
