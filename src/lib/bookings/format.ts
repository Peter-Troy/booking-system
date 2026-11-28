/** A start–end period shown in the business's time zone, e.g. "Dec 20, 2026, 2:00 PM – Dec 22, 2026, 12:00 PM". */
export function formatPeriod(start: Date, end: Date, timeZone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).formatRange(start, end);
  } catch {
    return `${start.toISOString()} – ${end.toISOString()}`;
  }
}

/** A moment in the business's time zone, e.g. "Dec 20, 2026, 2:00 PM". */
export function formatMoment(date: Date, timeZone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
  } catch {
    return date.toISOString();
  }
}

/** A date only, e.g. "Dec 20, 2026". */
export function formatDay(date: Date, timeZone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export const STATUS_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "outline",
  CONFIRMED: "default",
  CHECKED_IN: "default",
  COMPLETED: "secondary",
  DECLINED: "destructive",
  CANCELLED: "destructive",
  NO_SHOW: "destructive",
  EXPIRED: "secondary",
};
