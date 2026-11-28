import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BookingModeValue } from "@/lib/validation/property";

function Field({ label, name, type, value, min, required = true }: { label: string; name: string; type: string; value?: string; min?: string; required?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`search-${name}`}>{label}</Label>
      <Input id={`search-${name}`} name={name} type={type} defaultValue={value} min={min} required={required} />
    </div>
  );
}

/** A plain form that puts the search in the address bar, so results can be shared and work without JavaScript. */
export function SearchForm({ action, mode, today, values }: { action: string; mode: BookingModeValue; today: string; values: Record<string, string> }) {
  return (
    <form action={action} method="get" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))] sm:items-end">
      <input type="hidden" name="mode" value={mode} />
      {mode === "NIGHT" && (
        <>
          <Field label="Check-in" name="checkIn" type="date" value={values.checkIn} min={today} />
          <Field label="Check-out" name="checkOut" type="date" value={values.checkOut} min={today} />
        </>
      )}
      {mode === "DAY" && (
        <>
          <Field label="First day" name="startDate" type="date" value={values.startDate} min={today} />
          <Field label="Last day" name="endDate" type="date" value={values.endDate ?? values.startDate} min={today} />
        </>
      )}
      {mode === "HOUR" && (
        <>
          <Field label="Date" name="date" type="date" value={values.date} min={today} />
          <Field label="From" name="startTime" type="time" value={values.startTime ?? "10:00"} />
          <Field label="Until" name="endTime" type="time" value={values.endTime ?? "14:00"} />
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
    </form>
  );
}
