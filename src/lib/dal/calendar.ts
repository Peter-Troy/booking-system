import "server-only";
import { prisma } from "@/lib/db";
import { addDays, localToInstant, type LocalDate } from "@/lib/bookings/time";

export type CalendarEntry = {
  id: string;
  kind: "BOOKING" | "BLOCK";
  bookingId: string | null;
  ref: string | null;
  label: string;
  status: string | null;
  startAt: Date;
  endAt: Date;
};

/**
 * Everything on a property's calendar between two local dates: units grouped by
 * type, with their bookings (pending, confirmed, checked in, completed) and blocks.
 */
export async function getCalendar(propertyId: string, start: LocalDate, days: number, timeZone: string, now = new Date()) {
  const rangeStart = localToInstant(start, 0, timeZone);
  const rangeEnd = localToInstant(addDays(start, days), 0, timeZone);

  const types = await prisma.unitType.findMany({
    where: { propertyId, archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      units: {
        where: { archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          items: {
            where: {
              startAt: { lt: rangeEnd },
              endAt: { gt: rangeStart },
              OR: [
                { kind: "BLOCK" },
                { blocksCalendar: true, OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }] },
                { booking: { status: "COMPLETED" } },
              ],
            },
            orderBy: { startAt: "asc" },
            include: { booking: { select: { id: true, ref: true, status: true, customer: { select: { name: true } } } } },
          },
        },
      },
    },
  });

  return {
    rangeStart,
    rangeEnd,
    types: types.map((t) => ({
      id: t.id,
      name: t.name,
      label: t.label,
      mode: t.bookingMode,
      units: t.units.map((u) => ({
        id: u.id,
        name: u.name,
        isActive: u.isActive,
        entries: u.items.map(
          (i): CalendarEntry => ({
            id: i.id,
            kind: i.kind,
            bookingId: i.booking?.id ?? null,
            ref: i.booking?.ref ?? null,
            label: i.kind === "BLOCK" ? (i.blockReason ?? "Blocked") : (i.booking?.customer.name ?? ""),
            status: i.booking?.status ?? null,
            startAt: i.startAt,
            endAt: i.endAt,
          }),
        ),
      })),
    })),
  };
}
