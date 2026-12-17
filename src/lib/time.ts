// Times of day are stored as minutes after midnight (14:00 = 840).

export const MINUTES_PER_DAY = 24 * 60;

/** "14:00" or "9:30" → minutes after midnight. Returns null if invalid. */
export function parseTimeOfDay(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** 840 → "14:00" (the format of an <input type="time">). */
export function timeToInput(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 840 → "2:00 PM" (depends on the locale). */
export function formatTimeOfDay(minutes: number, locale: string): string {
  const date = new Date(Date.UTC(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));
  try {
    return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(date);
  } catch {
    return timeToInput(minutes);
  }
}

/**
 * Length of an opening window in minutes. A closing time at or before the
 * opening time means it closes the next day (e.g. 20:00 → 02:00 is 6 hours).
 */
export function windowLengthMinutes(openMinutes: number, closeMinutes: number): number {
  return closeMinutes > openMinutes
    ? closeMinutes - openMinutes
    : MINUTES_PER_DAY - openMinutes + closeMinutes;
}

export const WEEKDAYS = [
  { value: 0, short: "Sun", long: "Sunday" },
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
] as const;

/** The first day of the week where the business is (0 = Sunday, 1 = Monday…). */
export function weekStartOf(locale: string): number {
  try {
    type WeekInfo = { firstDay: number };
    const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };
    return (l.getWeekInfo?.() ?? l.weekInfo)!.firstDay % 7;
  } catch {
    return 0;
  }
}

/**
 * Formats a range of calendar dates (stored as UTC midnight), e.g. "Dec 20, 2026 – Jan 3, 2027".
 * Uses UTC so the dates never shift with the server's time zone.
 */
export function formatDateRange(start: Date, end: Date, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).formatRange(start, end);
  } catch {
    return `${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}`;
  }
}

/** A calendar date (UTC midnight) as YYYY-MM-DD, for <input type="date">. */
export function dateToInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Time zones the server knows about, for the settings page. */
export function listTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
