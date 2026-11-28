export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
  "NO_SHOW",
  "EXPIRED",
] as const;
export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

export const STATUS_LABELS: Record<BookingStatusValue, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  CHECKED_IN: "Checked in",
  COMPLETED: "Completed",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
  EXPIRED: "Expired",
};

/** Statuses that keep the dates taken on the calendar. */
export const HOLDS_CALENDAR: ReadonlySet<BookingStatusValue> = new Set(["PENDING", "CONFIRMED", "CHECKED_IN"]);

const NEXT: Record<BookingStatusValue, BookingStatusValue[]> = {
  PENDING: ["CONFIRMED", "DECLINED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["COMPLETED"],
  COMPLETED: [],
  DECLINED: [],
  CANCELLED: [],
  NO_SHOW: [],
  EXPIRED: [],
};

export function canMoveTo(from: BookingStatusValue, to: BookingStatusValue): boolean {
  return NEXT[from].includes(to);
}

export function nextStatuses(from: BookingStatusValue): BookingStatusValue[] {
  return NEXT[from];
}

export const STATUS_ACTION_LABELS: Partial<Record<BookingStatusValue, string>> = {
  CONFIRMED: "Confirm",
  CHECKED_IN: "Check in",
  COMPLETED: "Check out / complete",
  CANCELLED: "Cancel booking",
  NO_SHOW: "Mark as no-show",
  DECLINED: "Decline",
};
