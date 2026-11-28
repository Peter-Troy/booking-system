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

async function Wizard() {
  const staff = await requireStaff();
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
    />
  );
}

export default function NewBookingPage() {
  return (
    <>
      <PageHeader
        title="New booking"
        description="For phone calls and walk-ins. Search, pick what's free, then add the guest."
        back={{ href: "/manage/bookings", label: "Bookings" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <Wizard />
      </Suspense>
    </>
  );
}
