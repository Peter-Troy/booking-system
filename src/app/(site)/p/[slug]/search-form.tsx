"use client";

import { useState } from "react";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AvailabilityCalendar, DateSelection } from "@/lib/bookings/availability";
import { addDays, isLocalDate } from "@/lib/bookings/time";
import type { BookingModeValue } from "@/lib/validation/property";
import { DateCalendar } from "./date-calendar";

function DateField({ label, name, value, min, onChange }: { label: string; name: string; value: string; min: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`search-${name}`}>{label}</Label>
      <Input id={`search-${name}`} name={name} type="date" value={value} min={min} onChange={(e) => onChange(e.target.value)} required />
    </div>
  );
}

function TimeField({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`search-${name}`}>{label}</Label>
      <Input id={`search-${name}`} name={name} type="time" defaultValue={value} required />
    </div>
  );
}

/**
 * Dates are picked on the calendar or typed; both stay in step. It's still a plain form that puts
 * the search in the address bar, so results can be shared.
 */
export function SearchForm({
  action,
  mode,
  today,
  values,
  calendar,
  locale,
  weekStart,
}: {
  action: string;
  mode: BookingModeValue;
  today: string;
  values: Record<string, string>;
  calendar: AvailabilityCalendar;
  locale: string;
  weekStart: number;
}) {
  const [selection, setSelection] = useState<DateSelection>(() => ({
    start: (mode === "NIGHT" ? values.checkIn : mode === "DAY" ? values.startDate : values.date) ?? "",
    end: (mode === "NIGHT" ? values.checkOut : mode === "DAY" ? (values.endDate ?? values.startDate) : "") ?? "",
    pickingEnd: false,
  }));
  const { start, end } = selection;
  const setStart = (value: string) => setSelection({ start: value, end, pickingEnd: mode !== "HOUR" && value !== "" && end === "" });
  const setEnd = (value: string) => setSelection({ start, end: value, pickingEnd: start !== "" && value === "" });
  const startOr = (days: number) => (isLocalDate(start) && start >= today ? addDays(start, days) : today);

  return (
    <form action={action} method="get" className="grid gap-5 rounded-xl border bg-card p-4">
      <input type="hidden" name="mode" value={mode} />
      <DateCalendar mode={mode} calendar={calendar} selection={selection} onSelect={setSelection} locale={locale} weekStart={weekStart} />
      <div className="grid gap-3 border-t pt-4 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))] sm:items-end">
        {mode === "NIGHT" && (
          <>
            <DateField label="Check-in" name="checkIn" value={start} min={today} onChange={setStart} />
            <DateField label="Check-out" name="checkOut" value={end} min={startOr(1)} onChange={setEnd} />
          </>
        )}
        {mode === "DAY" && (
          <>
            <DateField label="First day" name="startDate" value={start} min={today} onChange={setStart} />
            <DateField label="Last day" name="endDate" value={end} min={startOr(0)} onChange={setEnd} />
          </>
        )}
        {mode === "HOUR" && (
          <>
            <DateField label="Date" name="date" value={start} min={today} onChange={setStart} />
            <TimeField label="From" name="startTime" value={values.startTime ?? "10:00"} />
            <TimeField label="Until" name="endTime" value={values.endTime ?? "14:00"} />
          </>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="search-guests">Guests</Label>
          <Input id="search-guests" name="guests" type="number" min={1} max={10000} defaultValue={values.guests ?? "2"} required />
        </div>
        <Button type="submit">
          <SearchIcon />
          Search
        </Button>
      </div>
    </form>
  );
}
