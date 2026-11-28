import type { Metadata } from "next";
import { Suspense } from "react";
import { DayTables } from "@/components/manage/day-tables";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { getDayLists } from "@/lib/dal/operations";
import { requirePermission, requireStaff, visiblePropertiesWhere } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { isLocalDate, todayLocal } from "@/lib/bookings/time";
import { PrintButton } from "@/app/(site)/b/[token]/print-button";

export const metadata: Metadata = { title: "Print week" };

type Props = PageProps<"/manage/print">;

async function PrintWeek({ searchParams }: Pick<Props, "searchParams">) {
  const staff = await requireStaff();
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const [settings, properties] = await Promise.all([
    getSettings(),
    prisma.property.findMany({ where: { ...visiblePropertiesWhere(staff), archivedAt: null }, orderBy: { name: "asc" } }),
  ]);
  const property = properties.find((p) => p.id === one(params.propertyId)) ?? properties[0];
  if (!property) return <p>No properties.</p>;
  await requirePermission("booking.manage", property.id);

  const start = isLocalDate(one(params.start)) ? one(params.start) : todayLocal(settings.timeZone);
  const lists = await getDayLists([property.id], start, 7, settings.timeZone);
  const f = { timeZone: settings.timeZone, locale: settings.locale, currency: settings.currency };
  const heading = (day: string) =>
    new Intl.DateTimeFormat(settings.locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`),
    );

  return (
    <div className="grid gap-6 bg-white text-black">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{settings.businessName}</p>
          <h1 className="text-2xl font-semibold">{property.name}: next 7 days</h1>
          <p className="text-sm text-muted-foreground">
            Printed {new Intl.DateTimeFormat(settings.locale, { dateStyle: "medium", timeStyle: "short", timeZone: settings.timeZone }).format(new Date())}.
            Keep this as a backup if the internet or the system is down.
          </p>
        </div>
        <PrintButton />
      </div>
      {lists.map((list) => (
        <section key={list.day} className="break-inside-avoid rounded-xl border p-4">
          <h2 className="mb-3 text-lg font-semibold">{heading(list.day)}</h2>
          <DayTables list={list} f={f} />
        </section>
      ))}
    </div>
  );
}

export default function PrintPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PrintWeek searchParams={searchParams} />
    </Suspense>
  );
}
