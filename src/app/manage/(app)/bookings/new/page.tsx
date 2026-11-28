import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { requireStaff, visiblePropertiesWhere } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { addDays, todayLocal } from "@/lib/bookings/time";
import { BookingWizard } from "./booking-wizard";

export const metadata: Metadata = { title: "New booking" };

const PREFILL_KEYS = ["mode", "propertyId", "checkIn", "checkOut", "startDate", "endDate", "date", "startTime", "endTime", "guests"];

async function Wizard({ searchParams }: { searchParams: PageProps<"/manage/bookings/new">["searchParams"] }) {
  const staff = await requireStaff();
  const params = await searchParams;
  const initialValues: Record<string, string> = {};
  for (const key of PREFILL_KEYS) {
    const value = params[key];
    if (typeof value === "string" && value.length <= 40) initialValues[key] = value;
  }
  const [properties, settings] = await Promise.all([
    prisma.property.findMany({
      where: { ...visiblePropertiesWhere(staff), archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    getSettings(),
  ]);
  return (
    <BookingWizard
      properties={properties}
      currency={settings.currency}
      defaultHoldDate={addDays(todayLocal(settings.timeZone), Math.max(1, Math.ceil(settings.holdHours / 24)))}
      initialValues={initialValues}
    />
  );
}

export default function NewBookingPage({ searchParams }: PageProps<"/manage/bookings/new">) {
  return (
    <>
      <PageHeader
        title="New booking"
        description="For phone calls and walk-ins. Search, pick what's free, then add the guest."
        back={{ href: "/manage/bookings", label: "Bookings" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <Wizard searchParams={searchParams} />
      </Suspense>
    </>
  );
}
