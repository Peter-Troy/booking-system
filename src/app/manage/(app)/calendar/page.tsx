import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ChevronLeftIcon, ChevronRightIcon, PrinterIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { prisma } from "@/lib/db";
import { getCalendar, type CalendarEntry } from "@/lib/dal/calendar";
import { requireStaff, visiblePropertiesWhere } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { formatPeriod } from "@/lib/bookings/format";
import { STATUS_LABELS, type BookingStatusValue } from "@/lib/bookings/status";
import { addDays, isLocalDate, todayLocal, weekdayOf, type LocalDate } from "@/lib/bookings/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };

type Props = PageProps<"/manage/calendar">;

const VIEWS = [
  { days: 1, label: "Day (hours)" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 31, label: "Month" },
];

function entryStyle(entry: CalendarEntry) {
  if (entry.kind === "BLOCK") {
    return "bg-[repeating-linear-gradient(45deg,var(--color-muted),var(--color-muted)_6px,var(--color-border)_6px,var(--color-border)_12px)] text-muted-foreground";
  }
  switch (entry.status) {
    case "PENDING":
      return "bg-[repeating-linear-gradient(45deg,#fde68a,#fde68a_6px,#fcd34d_6px,#fcd34d_12px)] text-amber-950";
    case "CHECKED_IN":
      return "bg-emerald-600 text-white";
    case "COMPLETED":
      return "bg-muted text-muted-foreground";
    default:
      return "bg-primary text-primary-foreground";
  }
}

function newBookingHref(mode: string, propertyId: string, day: LocalDate, hour?: number) {
  const params = new URLSearchParams({ propertyId, mode });
  if (mode === "NIGHT") {
    params.set("checkIn", day);
    params.set("checkOut", addDays(day, 1));
  } else if (mode === "DAY") {
    params.set("startDate", day);
    params.set("endDate", day);
  } else {
    params.set("date", day);
    if (hour !== undefined) {
      params.set("startTime", `${String(hour).padStart(2, "0")}:00`);
      params.set("endTime", `${String((hour + 2) % 24).padStart(2, "0")}:00`);
    }
  }
  return `/manage/bookings/new?${params}`;
}

async function Calendar({ searchParams }: Pick<Props, "searchParams">) {
  const staff = await requireStaff();
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const [settings, properties] = await Promise.all([
    getSettings(),
    prisma.property.findMany({
      where: { ...visiblePropertiesWhere(staff), archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (properties.length === 0) return <EmptyState title="No properties yet">Add a property first.</EmptyState>;

  const property = properties.find((p) => p.id === one(params.propertyId)) ?? properties[0];
  const today = todayLocal(settings.timeZone);
  const start = isLocalDate(one(params.start)) ? one(params.start) : today;
  const days = VIEWS.some((v) => String(v.days) === one(params.days)) ? Number(one(params.days)) : 14;
  const calendar = await getCalendar(property.id, start, days, settings.timeZone);
  const span = calendar.rangeEnd.getTime() - calendar.rangeStart.getTime();
  const hourView = days === 1;
  const columns = hourView
    ? Array.from({ length: 24 }, (_, h) => ({ key: String(h), day: start, hour: h }))
    : Array.from({ length: days }, (_, i) => ({ key: addDays(start, i), day: addDays(start, i), hour: undefined as number | undefined }));
  const linkTo = (s: LocalDate, d = days) => `/manage/calendar?${new URLSearchParams({ propertyId: property.id, start: s, days: String(d) })}`;
  const dayLabel = (day: LocalDate) =>
    new Intl.DateTimeFormat(settings.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  const minWidth = hourView ? 24 * 44 : days * (days > 14 ? 40 : 64);

  return (
    <div className="grid gap-4">
      <form className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
        <label className="grid gap-1 text-sm">
          Property
          <NativeSelect name="propertyId" defaultValue={property.id}>
            {properties.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-sm">
          From
          <Input name="start" type="date" defaultValue={start} className="w-40" />
        </label>
        <label className="grid gap-1 text-sm">
          Show
          <NativeSelect name="days" defaultValue={String(days)}>
            {VIEWS.map((v) => (
              <NativeSelectOption key={v.days} value={v.days}>
                {v.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          Show
        </button>
        <div className="ml-auto flex gap-1">
          <Link href={linkTo(addDays(start, -days))} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Earlier">
            <ChevronLeftIcon />
          </Link>
          <Link href={linkTo(today)} className={buttonVariants({ variant: "outline" })}>
            Today
          </Link>
          <Link href={linkTo(addDays(start, days))} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Later">
            <ChevronRightIcon />
          </Link>
          <Link href={`/manage/print?propertyId=${property.id}&start=${start}`} className={buttonVariants({ variant: "outline" })}>
            <PrinterIcon />
            Print week
          </Link>
        </div>
      </form>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-primary" /> Confirmed</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-amber-300" /> Pencil booking</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-emerald-600" /> Checked in</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-muted ring-1 ring-border" /> Completed / blocked</span>
        <span>Click an empty space to book it.</span>
      </div>

      {calendar.types.length === 0 ? (
        <EmptyState title="Nothing to show">This property has no rooms or spaces yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <div style={{ minWidth: minWidth + 160 }}>
            <div className="sticky top-0 z-20 flex border-b bg-card">
              <div className="w-40 shrink-0 border-r p-2 text-xs font-medium text-muted-foreground">
                {hourView ? dayLabel(start) : `${property.name}`}
              </div>
              <div className="flex flex-1">
                {columns.map((c) => {
                  const isToday = !hourView && c.day === today;
                  const weekend = !hourView && [0, 6].includes(weekdayOf(c.day));
                  return (
                    <div
                      key={c.key}
                      className={cn("flex-1 border-r px-1 py-2 text-center text-xs last:border-r-0", weekend && "bg-muted/50", isToday && "bg-primary/10 font-semibold")}
                    >
                      {hourView ? `${String(c.hour).padStart(2, "0")}:00` : dayLabel(c.day)}
                    </div>
                  );
                })}
              </div>
            </div>

            {calendar.types.map((type) => (
              <div key={type.id}>
                <div className="border-b bg-muted/40 px-2 py-1 text-xs font-semibold">{type.name}</div>
                {type.units.map((unit) => (
                  <div key={unit.id} className="flex border-b last:border-b-0">
                    <div className={cn("w-40 shrink-0 border-r p-2 text-sm", !unit.isActive && "text-muted-foreground line-through")}>{unit.name}</div>
                    <div className="relative h-11 flex-1">
                      <div className="absolute inset-0 flex">
                        {columns.map((c) => (
                          <Link
                            key={c.key}
                            href={newBookingHref(type.mode, property.id, c.day, c.hour)}
                            className={cn("flex-1 border-r last:border-r-0 hover:bg-primary/5", !hourView && c.day === today && "bg-primary/5")}
                            aria-label={`Book ${unit.name} on ${c.day}${c.hour !== undefined ? ` at ${c.hour}:00` : ""}`}
                          />
                        ))}
                      </div>
                      {unit.entries.map((entry) => {
                        const left = Math.max(0, (entry.startAt.getTime() - calendar.rangeStart.getTime()) / span);
                        const right = Math.min(1, (entry.endAt.getTime() - calendar.rangeStart.getTime()) / span);
                        const period = formatPeriod(entry.startAt, entry.endAt, settings.timeZone, settings.locale);
                        const title = `${entry.label}${entry.ref ? ` · ${entry.ref}` : ""}${entry.status ? ` · ${STATUS_LABELS[entry.status as BookingStatusValue]}` : ""} · ${period}`;
                        const className = cn(
                          "absolute top-1.5 bottom-1.5 z-10 overflow-hidden rounded-md px-1.5 text-xs leading-8 whitespace-nowrap shadow-sm",
                          entryStyle(entry),
                        );
                        const style = { left: `${left * 100}%`, width: `max(${(right - left) * 100}%, 6px)` };
                        return entry.bookingId ? (
                          <Link key={entry.id} href={`/manage/bookings/${entry.bookingId}`} className={className} style={style} title={title}>
                            {entry.label}
                          </Link>
                        ) : (
                          <div key={entry.id} className={className} style={style} title={title}>
                            {entry.label}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CalendarPage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Calendar" description="Who is where, and what's free." />
      <Suspense fallback={<PageSkeleton />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </>
  );
}
