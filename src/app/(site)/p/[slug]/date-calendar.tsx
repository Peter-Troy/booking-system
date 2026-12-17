"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dayInfo, pickDate, type AvailabilityCalendar, type CalendarMode, type DateSelection } from "@/lib/bookings/availability";
import { addDays, daysBetween, weekdayOf, type LocalDate } from "@/lib/bookings/time";
import { cn } from "@/lib/utils";

const monthOf = (date: LocalDate) => `${date.slice(0, 7)}-01`;

function addMonths(month: LocalDate, count: number): LocalDate {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 10);
}

/** Dates are plain calendar dates, so they're always written in UTC and never shift. */
function writeDate(date: LocalDate, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

const WORDS = {
  NIGHT: { start: "check-in", pickStart: "Pick your check-in date.", pickEnd: "Now pick your check-out date", one: "night", many: "nights" },
  DAY: { start: "first day", pickStart: "Pick your date.", pickEnd: "For more days, pick your last day", one: "day", many: "days" },
  HOUR: { start: "date", pickStart: "Pick the date of your event.", pickEnd: "", one: "", many: "" },
} as const;

/** A short stretch of free dates is worth mentioning while the guest picks the end. */
const SHORT_STAY = 14;

export function DateCalendar({
  mode,
  calendar,
  selection,
  onSelect,
  locale,
  weekStart,
}: {
  mode: CalendarMode;
  calendar: AvailabilityCalendar;
  selection: DateSelection;
  onSelect: (selection: DateSelection) => void;
  locale: string;
  weekStart: number;
}) {
  const words = WORDS[mode];
  const first = calendar.first;
  const last = addDays(first, calendar.days.length - 1);
  const inCalendar = (date: string) => dayInfo(calendar, date) !== undefined;
  const [view, setView] = useState(() => monthOf(inCalendar(selection.start) ? selection.start : first));
  const [focused, setFocused] = useState<LocalDate | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<LocalDate | null>(null);

  // Show the month of a date that was typed instead of clicked.
  const [shownStart, setShownStart] = useState(selection.start);
  if (shownStart !== selection.start) {
    setShownStart(selection.start);
    if (inCalendar(selection.start) && ![view, addMonths(view, 1)].includes(monthOf(selection.start))) setView(monthOf(selection.start));
  }

  const button = (date: LocalDate) => root.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`) ?? null;
  useEffect(() => {
    if (focusNext.current) button(focusNext.current)?.focus();
    focusNext.current = null;
  }, [view]);

  function moveFocus(date: LocalDate) {
    const target = date < first ? first : date > last ? last : date;
    const element = button(target);
    if (element && element.offsetParent !== null) {
      element.focus();
    } else {
      focusNext.current = target;
      setView(monthOf(target));
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, date: LocalDate) {
    const steps: Record<string, () => LocalDate> = {
      ArrowLeft: () => addDays(date, -1),
      ArrowRight: () => addDays(date, 1),
      ArrowUp: () => addDays(date, -7),
      ArrowDown: () => addDays(date, 7),
      PageUp: () => addMonths(monthOf(date), -1),
      PageDown: () => addMonths(monthOf(date), 1),
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    moveFocus(step());
  }

  // Only one date is reached with the Tab key; the arrow keys move between dates.
  const months = [view, addMonths(view, 1)];
  const tabStop =
    [focused, selection.start].find((d): d is LocalDate => Boolean(d) && inCalendar(d!) && monthOf(d!) === view) ?? (monthOf(first) === view ? first : view);

  const weekdays = Array.from({ length: 7 }, (_, i) => addDays("2023-01-01", weekStart + i)); // 2023-01-01 is a Sunday

  function renderDay(date: LocalDate) {
    const info = dayInfo(calendar, date);
    const next = pickDate(mode, calendar, selection, date);
    const isStart = date === selection.start;
    const isEnd = mode !== "HOUR" && date === selection.end;
    const between = Boolean(selection.start && selection.end) && date > selection.start && date < selection.end;
    // The check-out date can be picked even if someone else arrives that day.
    const full = info?.state === "full" && !next && !between && !isEnd;
    const note = isStart
      ? `, your ${words.start}`
      : isEnd
        ? mode === "NIGHT"
          ? ", your check-out"
          : ", your last day"
        : full
          ? ", fully booked"
          : !next
            ? ", not available"
            : info?.state === "partly"
              ? ", some hours are taken"
              : "";
    return (
      <button
        type="button"
        data-date={date}
        tabIndex={date === tabStop ? 0 : -1}
        aria-disabled={!next}
        aria-label={writeDate(date, locale, { dateStyle: "full" }) + note}
        onClick={() => next && onSelect(next)}
        onFocus={() => setFocused(date)}
        onKeyDown={(event) => onKeyDown(event, date)}
        className={cn(
          "relative flex h-11 w-full items-center justify-center rounded-lg text-sm tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10",
          next ? "cursor-pointer font-medium hover:bg-muted" : "cursor-default text-muted-foreground/50",
          full && "line-through",
          between && "rounded-none bg-primary/15 text-foreground hover:bg-primary/25",
          (isStart || isEnd) && "bg-primary text-primary-foreground hover:bg-primary",
        )}
      >
        {Number(date.slice(8))}
        {info?.state === "partly" && <span aria-hidden className="absolute bottom-1 size-1.5 rounded-full bg-amber-500" />}
      </button>
    );
  }

  function renderMonth(month: LocalDate, index: number) {
    const days = daysBetween(month, addMonths(month, 1));
    const offset = (weekdayOf(month) - weekStart + 7) % 7;
    const title = writeDate(month, locale, { month: "long", year: "numeric" });
    return (
      <div key={month} className={cn(index > 0 && "hidden sm:block")}>
        <p className="mb-2 flex h-8 items-center justify-center text-sm font-semibold">{title}</p>
        <table role="grid" aria-label={title} className="w-full table-fixed border-separate border-spacing-y-0.5">
          <thead>
            <tr>
              {weekdays.map((d) => (
                <th key={d} scope="col" abbr={writeDate(d, locale, { weekday: "long" })} className="pb-1 text-xs font-normal text-muted-foreground">
                  {writeDate(d, locale, { weekday: "short" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.ceil((offset + days) / 7) }, (_, week) => (
              <tr key={week}>
                {Array.from({ length: 7 }, (_, weekday) => {
                  const number = week * 7 + weekday - offset;
                  const date = addDays(month, number);
                  const shown = number >= 0 && number < days;
                  return (
                    <td key={weekday} role="gridcell" aria-selected={shown && (date === selection.start || date === selection.end)} className="p-0">
                      {shown && renderDay(date)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const short = (date: LocalDate) => writeDate(date, locale, { weekday: "short", month: "short", day: "numeric" });
  const startInfo = dayInfo(calendar, selection.start);
  const length = startInfo && inCalendar(selection.end) ? daysBetween(selection.start, selection.end) + (mode === "DAY" ? 1 : 0) : 0;
  let status: string = words.pickStart;
  if (startInfo && mode === "HOUR") {
    status = `${short(selection.start)}.${startInfo.state === "partly" ? " Some hours are taken that day; search to check yours." : " Now choose your times below."}`;
  } else if (startInfo && length > 0) {
    status = `${short(selection.start)}${length > 1 || mode === "NIGHT" ? ` – ${short(selection.end)}` : ""} · ${length} ${length === 1 ? words.one : words.many}`;
    if (selection.pickingEnd) status += `. ${words.pickEnd}.`;
  } else if (startInfo && selection.pickingEnd) {
    const limit = startInfo.max > 0 && startInfo.max <= SHORT_STAY ? ` (${short(addDays(selection.start, startInfo.max))} at the latest)` : "";
    status = `Check-in ${short(selection.start)}. ${words.pickEnd}${limit}.`;
  }

  return (
    <div ref={root} className="grid gap-3">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm font-medium">
          {status}
        </p>
        {selection.start && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onSelect({ start: "", end: "", pickingEnd: false })}>
            Clear dates
          </Button>
        )}
      </div>
      <div className="relative">
        <Button type="button" variant="outline" size="icon" aria-label="Previous month" className="absolute top-0 left-0 z-10 size-8" disabled={view <= monthOf(first)} onClick={() => setView(addMonths(view, -1))}>
          <ChevronLeftIcon />
        </Button>
        <Button type="button" variant="outline" size="icon" aria-label="Next month" className="absolute top-0 right-0 z-10 size-8" disabled={view >= monthOf(last)} onClick={() => setView(addMonths(view, 1))}>
          <ChevronRightIcon />
        </Button>
        <div className="grid gap-6 sm:grid-cols-2">{months.map(renderMonth)}</div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          <span aria-hidden className="mr-1 line-through opacity-60">
            12
          </span>
          Fully booked
        </span>
        {mode === "HOUR" && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-1.5 rounded-full bg-amber-500" />
            Some hours are taken
          </span>
        )}
      </p>
    </div>
  );
}
