// Which dates a guest can pick on the website's calendar. Pure logic, used by the server and the browser.
import { windowLengthMinutes } from "@/lib/time";
import { addDays, daysBetween, isLocalDate, localToInstant, type LocalDate } from "./time";

export type CalendarMode = "NIGHT" | "DAY" | "HOUR";

export type DayAvailability = {
  /**
   * free: can be picked. partly: by the hour, some hours are taken.
   * closed: something is free, but guests can't start on this date (notice, minimum stay…).
   * full: everything is taken.
   */
  state: "free" | "partly" | "closed" | "full";
  /** The longest stay (nights or days) one unit can offer from this date. 0 = can't start here. */
  max: number;
};

/** One entry per date, starting at `first`. */
export type AvailabilityCalendar = { first: LocalDate; days: DayAvailability[] };

export type Busy = { startAt: Date; blockedUntil: Date };

export type CalendarType = {
  minDuration: number;
  maxDuration: number | null;
  openMinutes: number | null;
  closeMinutes: number | null;
  bufferMinutes: number;
  advanceNoticeHours: number;
  bookingWindowDays: number;
  /** What already holds each unit, soonest first. */
  units: { busy: Busy[] }[];
};

type Context = { first: LocalDate; count: number; timeZone: string; now: Date; checkInMinutes: number; checkOutMinutes: number };

/** A stay may run a little past the last date shown, so a minimum stay still fits there. */
export const CALENDAR_EXTRA_DAYS = 31;

const minute = 60_000;

/** When one night or day starting on each date begins and ends; a longer stay ends with its last night or day. */
function stayTimes(mode: "NIGHT" | "DAY", type: CalendarType, c: Context) {
  const starts: number[] = [];
  const ends: number[] = [];
  const open = mode === "NIGHT" ? c.checkInMinutes : type.openMinutes;
  const close = mode === "NIGHT" ? c.checkOutMinutes : type.closeMinutes;
  if (open === null || close === null) return null;
  const endsNextDay = mode === "NIGHT" || close <= open;
  for (let i = 0; i < c.count + CALENDAR_EXTRA_DAYS; i++) {
    const day = addDays(c.first, i);
    starts.push(localToInstant(day, open, c.timeZone).getTime());
    ends.push(localToInstant(endsNextDay ? addDays(day, 1) : day, close, c.timeZone).getTime());
  }
  return { starts, ends };
}

/** The longest stay from each date in one unit. */
function longestStays(times: { starts: number[]; ends: number[] }, busy: Busy[], bufferMinutes: number, count: number): number[] {
  const { starts, ends } = times;
  const result: number[] = [];
  let next = 0; // first booking still ahead of (or on) this date
  let fits = 0; // how many dates end before that booking starts
  for (let i = 0; i < count; i++) {
    while (next < busy.length && busy[next].blockedUntil.getTime() <= starts[i]) next++;
    if (next >= busy.length) {
      result.push(ends.length - i);
      continue;
    }
    const limit = busy[next].startAt.getTime() - bufferMinutes * minute;
    while (fits < ends.length && ends[fits] <= limit) fits++;
    result.push(Math.max(0, fits - i));
  }
  return result;
}

const withinRules = (startAt: number, type: CalendarType, now: Date) => {
  const ahead = startAt - now.getTime();
  return ahead >= type.advanceNoticeHours * 60 * minute && ahead <= type.bookingWindowDays * 1440 * minute;
};

function stayCalendar(mode: "NIGHT" | "DAY", types: CalendarType[], c: Context): DayAvailability[] {
  const days = Array.from({ length: c.count }, (): DayAvailability => ({ state: "full", max: 0 }));
  for (const type of types) {
    const times = stayTimes(mode, type, c);
    if (!times) continue;
    for (const unit of type.units) {
      longestStays(times, unit.busy, type.bufferMinutes, c.count).forEach((length, i) => {
        if (length < 1) return;
        const day = days[i];
        if (length >= type.minDuration && withinRules(times.starts[i], type, c.now)) {
          day.state = "free";
          day.max = Math.max(day.max, Math.min(length, type.maxDuration ?? length));
        } else if (day.state === "full") {
          day.state = "closed";
        }
      });
    }
  }
  return days;
}

function hourCalendar(types: CalendarType[], c: Context): DayAvailability[] {
  return Array.from({ length: c.count }, (_, i): DayAvailability => {
    const date = addDays(c.first, i);
    let best: DayAvailability = { state: "full", max: 0 };
    for (const type of types) {
      const open = type.openMinutes ?? 0;
      const length = type.openMinutes === null || type.closeMinutes === null ? 1440 : windowLengthMinutes(open, type.closeMinutes);
      const opensAt = localToInstant(date, open, c.timeZone).getTime();
      const closesAt = localToInstant(date, open + length, c.timeZone).getTime();
      const buffer = type.bufferMinutes * minute;
      const shortest = Math.max(1, type.minDuration * 60) * minute;
      const earliest = Math.max(opensAt, c.now.getTime() + type.advanceNoticeHours * 60 * minute);
      const inWindow = opensAt - c.now.getTime() <= type.bookingWindowDays * 1440 * minute;
      for (const unit of type.units) {
        const busy = unit.busy.filter((b) => b.startAt.getTime() < closesAt + buffer && b.blockedUntil.getTime() > opensAt);
        const hasGap = (from: number) => {
          let cursor = from;
          for (const b of busy) {
            if (Math.min(b.startAt.getTime() - buffer, closesAt) - cursor >= shortest) return true;
            cursor = Math.max(cursor, b.blockedUntil.getTime());
          }
          return closesAt - cursor >= shortest;
        };
        if (inWindow && hasGap(earliest)) {
          if (busy.length === 0) return { state: "free", max: 1 };
          best = { state: "partly", max: 1 };
        } else if (best.state === "full" && hasGap(opensAt)) {
          best = { state: "closed", max: 0 };
        }
      }
    }
    return best;
  });
}

/** What can still be booked on each date, over all the given types together. */
export function buildAvailability(mode: CalendarMode, types: CalendarType[], context: Context): AvailabilityCalendar {
  return { first: context.first, days: mode === "HOUR" ? hourCalendar(types, context) : stayCalendar(mode, types, context) };
}

// ─── Picking dates (browser) ─────────────────────────────────

/** `end` is the check-out date (by night) or the last day (by day); not used by the hour. */
export type DateSelection = { start: string; end: string; pickingEnd: boolean };

export function dayInfo(calendar: AvailabilityCalendar, date: string): DayAvailability | undefined {
  return isLocalDate(date) ? calendar.days[daysBetween(calendar.first, date)] : undefined;
}

/** What the selection becomes when a date is clicked, or null if that date can't be picked. */
export function pickDate(mode: CalendarMode, calendar: AvailabilityCalendar, selection: DateSelection, date: LocalDate): DateSelection | null {
  if (mode !== "HOUR" && selection.pickingEnd) {
    const longest = dayInfo(calendar, selection.start)?.max ?? 0;
    const length = longest > 0 ? daysBetween(selection.start, date) + (mode === "DAY" ? 1 : 0) : 0;
    if (length >= 1 && length <= longest) return { start: selection.start, end: date, pickingEnd: false };
  }
  if (!dayInfo(calendar, date)?.max) return null;
  if (mode === "HOUR") return { start: date, end: "", pickingEnd: false };
  // One day is the most common day-use booking, so it's complete after one click; a second click extends it.
  return { start: date, end: mode === "DAY" ? date : "", pickingEnd: true };
}
