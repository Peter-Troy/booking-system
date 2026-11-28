import { TZDate } from "@date-fns/tz";
import { MINUTES_PER_DAY } from "@/lib/time";

/** A calendar date in the business's time zone, written YYYY-MM-DD. */
export type LocalDate = string;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLocalDate(value: string): boolean {
  const m = DATE_PATTERN.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function parts(date: LocalDate): [number, number, number] {
  const m = DATE_PATTERN.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  return [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m, d + days)).toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm, bd) - Date.UTC(ay, am, ad)) / 86_400_000);
}

/** Day of the week of a calendar date (0 = Sunday … 6 = Saturday). */
export function weekdayOf(date: LocalDate): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m, d)).getUTCDay();
}

/** The exact moment of a local date and time of day in a time zone. */
export function localToInstant(date: LocalDate, minutes: number, timeZone: string): Date {
  const [y, m, d] = parts(date);
  const dayOffset = Math.floor(minutes / MINUTES_PER_DAY);
  const rest = minutes - dayOffset * MINUTES_PER_DAY;
  const t = new TZDate(y, m, d + dayOffset, Math.floor(rest / 60), rest % 60, timeZone);
  return new Date(t.getTime());
}

/** The local date and time of day of a moment, in a time zone. */
export function instantToLocal(instant: Date, timeZone: string): { date: LocalDate; minutes: number } {
  const t = new TZDate(instant.getTime(), timeZone);
  const date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  return { date, minutes: t.getHours() * 60 + t.getMinutes() };
}

export function todayLocal(timeZone: string, now: Date = new Date()): LocalDate {
  return instantToLocal(now, timeZone).date;
}

/** Dates from start (inclusive) for `count` days. */
export function dateList(start: LocalDate, count: number): LocalDate[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(start, i));
}

export type RangeRequest =
  | { mode: "NIGHT"; checkIn: LocalDate; checkOut: LocalDate }
  | { mode: "DAY"; startDate: LocalDate; endDate: LocalDate }
  | { mode: "HOUR"; date: LocalDate; startMinutes: number; endMinutes: number };

export type TimingRules = {
  checkInMinutes: number;
  checkOutMinutes: number;
  openMinutes: number | null;
  closeMinutes: number | null;
};

export type BookingRange = {
  startAt: Date;
  endAt: Date;
  /** Nights (by night), days (by day) or minutes (by hour). */
  units: number;
  durationMinutes: number;
  /** Nights or days that are charged; the start date for by-hour bookings. */
  chargedDates: LocalDate[];
};

export class RangeError extends Error {}

/**
 * Turns what the guest asked for into exact start and end moments.
 * - By night: check-in date at check-in time → check-out date at check-out time.
 * - By day: first day at opening time → last day at closing time (next day if it closes after midnight).
 * - By hour: start → end; an end at or before the start means it ends the next day.
 */
export function computeRange(request: RangeRequest, timing: TimingRules, timeZone: string): BookingRange {
  switch (request.mode) {
    case "NIGHT": {
      const nights = daysBetween(request.checkIn, request.checkOut);
      if (nights < 1) throw new RangeError("Check-out must be after check-in.");
      const startAt = localToInstant(request.checkIn, timing.checkInMinutes, timeZone);
      const endAt = localToInstant(request.checkOut, timing.checkOutMinutes, timeZone);
      if (endAt <= startAt) throw new RangeError("Check-out must be after check-in.");
      return {
        startAt,
        endAt,
        units: nights,
        durationMinutes: Math.round((endAt.getTime() - startAt.getTime()) / 60_000),
        chargedDates: dateList(request.checkIn, nights),
      };
    }
    case "DAY": {
      if (timing.openMinutes === null || timing.closeMinutes === null) {
        throw new RangeError("Opening hours are not set for this type.");
      }
      const days = daysBetween(request.startDate, request.endDate) + 1;
      if (days < 1) throw new RangeError("The last day can't be before the first day.");
      const closesNextDay = timing.closeMinutes <= timing.openMinutes;
      const startAt = localToInstant(request.startDate, timing.openMinutes, timeZone);
      const endAt = localToInstant(
        closesNextDay ? addDays(request.endDate, 1) : request.endDate,
        timing.closeMinutes,
        timeZone,
      );
      return {
        startAt,
        endAt,
        units: days,
        durationMinutes: Math.round((endAt.getTime() - startAt.getTime()) / 60_000),
        chargedDates: dateList(request.startDate, days),
      };
    }
    case "HOUR": {
      const endsNextDay = request.endMinutes <= request.startMinutes;
      const startAt = localToInstant(request.date, request.startMinutes, timeZone);
      const endAt = localToInstant(
        endsNextDay ? addDays(request.date, 1) : request.date,
        request.endMinutes,
        timeZone,
      );
      const minutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
      if (minutes <= 0) throw new RangeError("The end time must be after the start time.");
      return { startAt, endAt, units: minutes, durationMinutes: minutes, chargedDates: [request.date] };
    }
  }
}
