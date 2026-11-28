import { windowLengthMinutes } from "@/lib/time";
import type { BookingRange, RangeRequest } from "./time";

export type RuleSettings = {
  mode: "NIGHT" | "DAY" | "HOUR";
  maxCapacity: number;
  minDuration: number;
  maxDuration: number | null;
  openMinutes: number | null;
  closeMinutes: number | null;
  advanceNoticeHours: number;
  bookingWindowDays: number;
};

export type RuleProblem = { rule: string; message: string };

const UNIT_WORDS = { NIGHT: "night", DAY: "day", HOUR: "hour" } as const;

/**
 * Checks a booking against a type's rules. Returns the problems found (empty = fine).
 * `online` adds the rules that only apply to guests booking themselves.
 */
export function checkRules(
  rules: RuleSettings,
  request: RangeRequest,
  range: BookingRange,
  guests: number,
  options: { online: boolean; now: Date; capacityOverride?: number },
): RuleProblem[] {
  const problems: RuleProblem[] = [];
  const word = UNIT_WORDS[rules.mode];
  const capacity = options.capacityOverride ?? rules.maxCapacity;

  if (guests < 1) problems.push({ rule: "guests", message: "There must be at least 1 guest." });
  if (guests > capacity) {
    problems.push({ rule: "capacity", message: `Too many guests: the maximum is ${capacity}.` });
  }

  const length = rules.mode === "HOUR" ? range.durationMinutes / 60 : range.units;
  if (length < rules.minDuration) {
    problems.push({
      rule: "minDuration",
      message: `The minimum is ${rules.minDuration} ${word}${rules.minDuration === 1 ? "" : "s"}.`,
    });
  }
  if (rules.maxDuration !== null && length > rules.maxDuration) {
    problems.push({
      rule: "maxDuration",
      message: `The maximum is ${rules.maxDuration} ${word}${rules.maxDuration === 1 ? "" : "s"}.`,
    });
  }

  if (request.mode === "HOUR" && rules.openMinutes !== null && rules.closeMinutes !== null) {
    // Minutes after opening; works for places that close after midnight too.
    const window = windowLengthMinutes(rules.openMinutes, rules.closeMinutes);
    const sinceOpening = (request.startMinutes - rules.openMinutes + 1440) % 1440;
    if (sinceOpening + range.durationMinutes > window) {
      problems.push({ rule: "openingHours", message: "This is outside the opening hours." });
    }
  }

  if (range.endAt <= options.now) {
    problems.push({ rule: "past", message: "This time has already passed." });
  }

  if (options.online) {
    const noticeMs = rules.advanceNoticeHours * 3_600_000;
    if (range.startAt.getTime() - options.now.getTime() < noticeMs) {
      problems.push({
        rule: "advanceNotice",
        message: `Please book at least ${rules.advanceNoticeHours} hours ahead.`,
      });
    }
    if (range.startAt.getTime() - options.now.getTime() > rules.bookingWindowDays * 86_400_000) {
      problems.push({
        rule: "bookingWindow",
        message: `Bookings open ${rules.bookingWindowDays} days ahead.`,
      });
    }
  }

  return problems;
}
