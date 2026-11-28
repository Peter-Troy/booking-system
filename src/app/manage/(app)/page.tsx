import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { buttonVariants } from "@/components/ui/button";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { requireStaff, visiblePropertiesWhere } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { DayTables } from "@/components/manage/day-tables";
import { getAttention, getDayLists } from "@/lib/dal/operations";
import { waitingRequestSummary } from "@/lib/dal/requests";
import { formatMoment } from "@/lib/bookings/format";
import { todayLocal } from "@/lib/bookings/time";

export const metadata: Metadata = { title: "Dashboard" };

function Step({ done, href, children }: { done: boolean; href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted">
        {done ? (
          <CheckCircle2Icon className="size-5 text-emerald-600" />
        ) : (
          <CircleIcon className="size-5 text-muted-foreground" />
        )}
        <span className={done ? "text-muted-foreground line-through" : ""}>{children}</span>
      </Link>
    </li>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="rounded-xl border bg-card p-4 hover:bg-muted/50">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </Link>
  );
}

async function DashboardContent() {
  const staff = await requireStaff();
  const where = visiblePropertiesWhere(staff);
  const bookingScope = staff.role === "admin" ? {} : { propertyId: { in: staff.propertyIds } };
  const now = new Date();
  const [settings, propertyCount, unitCount, staffCount, upcoming, pencil] = await Promise.all([
    getSettings(),
    prisma.property.count({ where: { ...where, archivedAt: null } }),
    prisma.unit.count({
      where: { archivedAt: null, unitType: { archivedAt: null, property: { ...where, archivedAt: null } } },
    }),
    staff.role === "admin" ? prisma.staffUser.count() : Promise.resolve(0),
    prisma.booking.count({
      where: { ...bookingScope, status: { in: ["CONFIRMED", "CHECKED_IN"] }, items: { some: { endAt: { gte: now } } } },
    }),
    prisma.booking.count({ where: { ...bookingScope, status: "PENDING" } }),
  ]);

  const scopeIds = staff.role === "admin" ? "all" : staff.propertyIds;
  const [[todayList], attention, requests] = await Promise.all([
    getDayLists(scopeIds, todayLocal(settings.timeZone), 1, settings.timeZone),
    getAttention(scopeIds),
    waitingRequestSummary(staff),
  ]);
  const f = { timeZone: settings.timeZone, locale: settings.locale, currency: settings.currency };

  return (
    <div className="grid gap-6">
      <Section
        title="Today"
        description={`${attention.inHouse} booking${attention.inHouse === 1 ? "" : "s"} checked in right now.`}
        actions={
          <Link href="/manage/calendar" className={buttonVariants({ size: "sm", variant: "outline" })}>
            Open calendar
          </Link>
        }
      >
        <DayTables list={todayList} f={f} showProperty={scopeIds === "all" || scopeIds.length > 1} />
      </Section>

      {attention.expiringHolds.length > 0 && (
        <Section title="Holds ending soon" description="Pencil bookings and online requests. Confirm these, or the dates open up again.">
          <ul className="divide-y rounded-lg border text-sm">
            {attention.expiringHolds.map((b) => (
              <li key={b.id} className="flex flex-wrap justify-between gap-2 p-2">
                <Link href={`/manage/bookings/${b.id}`} className="font-medium underline-offset-4 hover:underline">
                  {b.ref} · {b.customer.name}
                </Link>
                <span className="text-muted-foreground">until {formatMoment(b.holdExpiresAt!, settings.timeZone, settings.locale)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Properties" value={propertyCount} href="/manage/properties" />
        <Stat label="Rooms, cottages & spaces" value={unitCount} href="/manage/properties" />
        {staff.role === "admin" && <Stat label="Staff accounts" value={staffCount} href="/manage/staff" />}
      </div>

      {staff.role === "admin" && (
        <Section title="Getting started" description="Set these up before taking bookings.">
          <ol className="grid gap-1">
            <Step done={Boolean(settings.setupCompletedAt)} href="/manage/settings">
              Enter your business details, currency and time zone
            </Step>
            <Step done={propertyCount > 0} href="/manage/properties">
              Add your properties
            </Step>
            <Step done={unitCount > 0} href="/manage/properties">
              Add rooms, cottages and spaces, with their prices and rules
            </Step>
            <Step done={staffCount > 1} href="/manage/staff">
              Add your staff
            </Step>
            <Step done={staff.twoFactorEnabled} href="/manage/account">
              Turn on 2-step login for your account
            </Step>
          </ol>
        </Section>
      )}

      <Section
        title="Bookings"
        description="All upcoming and waiting bookings."
        actions={
          <Link href="/manage/bookings/new" className={buttonVariants({ size: "sm" })}>
            New booking
          </Link>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Online requests waiting" value={requests.count} href="/manage/requests" />
          <Stat label="Upcoming confirmed bookings" value={upcoming} href="/manage/bookings" />
          <Stat label="All pending bookings" value={pencil} href="/manage/bookings?status=PENDING&view=all" />
        </div>
      </Section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="An overview of your properties." />
      <Suspense fallback={<PageSkeleton />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}
