import "server-only";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { buildAvailability, CALENDAR_EXTRA_DAYS, type AvailabilityCalendar, type CalendarMode } from "@/lib/bookings/availability";
import { overlapWhere } from "@/lib/bookings/service";
import { addDays, localToInstant, todayLocal } from "@/lib/bookings/time";

// Everything the public website shows. Only published, active things are ever returned.

const activeTypes = { isActive: true, archivedAt: null, units: { some: { isActive: true, archivedAt: null } } };

export async function listPublishedProperties() {
  await connection();
  return prisma.property.findMany({
    where: { isPublished: true, archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      photos: { orderBy: { sortOrder: "asc" }, take: 1 },
      unitTypes: {
        where: activeTypes,
        select: { bookingMode: true, baseRate: true, photos: { orderBy: { sortOrder: "asc" }, take: 1 } },
      },
    },
  });
}

export async function getPublishedProperty(slug: string) {
  await connection();
  return prisma.property.findFirst({
    where: { slug, isPublished: true, archivedAt: null },
    include: {
      photos: { orderBy: { sortOrder: "asc" } },
      unitTypes: {
        where: activeTypes,
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { photos: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
}

export type PublicProperty = NonNullable<Awaited<ReturnType<typeof getPublishedProperty>>>;
export type PublicUnitType = PublicProperty["unitTypes"][number];

/** Dates shown on the calendar at most (about 2 years), however far ahead guests may book. */
const MAX_CALENDAR_DAYS = 731;

/** Which dates are still open for overnight stays, day use or events, over all the property's types. */
export async function publicAvailability(
  property: { id: string; checkInMinutes: number; checkOutMinutes: number },
  mode: CalendarMode,
  timeZone: string,
  now = new Date(),
): Promise<AvailabilityCalendar> {
  const types = await prisma.unitType.findMany({
    where: { propertyId: property.id, bookingMode: mode, ...activeTypes },
    select: { minDuration: true, maxDuration: true, openMinutes: true, closeMinutes: true, bufferMinutes: true, advanceNoticeHours: true, bookingWindowDays: true, id: true },
  });
  const first = todayLocal(timeZone, now);
  const count = Math.min(Math.max(30, ...types.map((t) => t.bookingWindowDays + 1)), MAX_CALENDAR_DAYS);
  const units = await prisma.unit.findMany({
    where: { unitTypeId: { in: types.map((t) => t.id) }, isActive: true, archivedAt: null },
    select: {
      unitTypeId: true,
      items: {
        where: overlapWhere(localToInstant(first, 0, timeZone), localToInstant(addDays(first, count + CALENDAR_EXTRA_DAYS + 2), 0, timeZone), now),
        orderBy: { startAt: "asc" },
        select: { startAt: true, blockedUntil: true },
      },
    },
  });
  return buildAvailability(
    mode,
    types.map((t) => ({ ...t, units: units.filter((u) => u.unitTypeId === t.id).map((u) => ({ busy: u.items })) })),
    { first, count, timeZone, now, checkInMinutes: property.checkInMinutes, checkOutMinutes: property.checkOutMinutes },
  );
}

export async function publicAddOns(propertyId: string) {
  return prisma.addOn.findMany({
    where: { isActive: true, OR: [{ propertyId }, { propertyId: null }] },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}
