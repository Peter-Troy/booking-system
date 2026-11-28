import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { addDays, localToInstant, type LocalDate } from "@/lib/bookings/time";

export type DayRow = {
  bookingId: string;
  ref: string;
  status: string;
  guestName: string;
  guestPhone: string;
  guests: number;
  property: string;
  unit: string;
  unitType: string;
  startAt: Date;
  endAt: Date;
  notes: string | null;
  eventType: string | null;
  balance: bigint;
};

export type DayList = { day: LocalDate; arrivals: DayRow[]; departures: DayRow[]; events: DayRow[] };

const include = {
  unit: { include: { unitType: { select: { name: true, bookingMode: true } } } },
  booking: {
    include: {
      customer: { select: { name: true, phone: true } },
      property: { select: { name: true } },
      payments: { where: { voidedAt: null }, select: { amount: true } },
    },
  },
} satisfies Prisma.BookingItemInclude;

type Item = Prisma.BookingItemGetPayload<{ include: typeof include }>;

function toRow(item: Item): DayRow {
  const b = item.booking!;
  return {
    bookingId: b.id,
    ref: b.ref,
    status: b.status,
    guestName: b.customer.name,
    guestPhone: b.customer.phone,
    guests: b.guests,
    property: b.property.name,
    unit: item.unit.name,
    unitType: item.unit.unitType.name,
    startAt: item.startAt,
    endAt: item.endAt,
    notes: b.notes,
    eventType: b.eventType,
    balance: b.total - b.payments.reduce((s, p) => s + p.amount, 0n),
  };
}

/** Arrivals, departures and events for each of `days` days starting at `start`. */
export async function getDayLists(
  propertyIds: string[] | "all",
  start: LocalDate,
  days: number,
  timeZone: string,
): Promise<DayList[]> {
  const from = localToInstant(start, 0, timeZone);
  const to = localToInstant(addDays(start, days), 0, timeZone);
  const scope: Prisma.BookingItemWhereInput = {
    kind: "BOOKING",
    ...(propertyIds === "all" ? {} : { booking: { propertyId: { in: propertyIds } } }),
  };

  const items = await prisma.bookingItem.findMany({
    where: {
      AND: [
        scope,
        { OR: [{ startAt: { gte: from, lt: to } }, { endAt: { gte: from, lt: to } }] },
        { booking: { status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN", "COMPLETED"] } } },
      ],
    },
    include,
    orderBy: { startAt: "asc" },
  });

  return Array.from({ length: days }, (_, i) => {
    const day = addDays(start, i);
    const dayStart = localToInstant(day, 0, timeZone).getTime();
    const dayEnd = localToInstant(addDays(day, 1), 0, timeZone).getTime();
    const inDay = (d: Date) => d.getTime() >= dayStart && d.getTime() < dayEnd;
    const live = (status: string) => status !== "COMPLETED";
    return {
      day,
      arrivals: items
        .filter((it) => it.unit.unitType.bookingMode !== "HOUR" && inDay(it.startAt) && live(it.booking!.status))
        .map(toRow),
      departures: items
        .filter((it) => it.unit.unitType.bookingMode === "NIGHT" && inDay(it.endAt))
        .map(toRow)
        .sort((a, b) => a.endAt.getTime() - b.endAt.getTime()),
      events: items
        .filter((it) => it.unit.unitType.bookingMode === "HOUR" && inDay(it.startAt) && live(it.booking!.status))
        .map(toRow),
    };
  });
}

/** Things that need someone's attention soon. */
export async function getAttention(propertyIds: string[] | "all", now = new Date()) {
  const scope = propertyIds === "all" ? {} : { propertyId: { in: propertyIds } };
  const soon = new Date(now.getTime() + 24 * 3_600_000);
  const [expiringHolds, inHouse] = await Promise.all([
    prisma.booking.findMany({
      where: { ...scope, status: "PENDING", holdExpiresAt: { gt: now, lte: soon } },
      include: { customer: { select: { name: true } } },
      orderBy: { holdExpiresAt: "asc" },
      take: 20,
    }),
    prisma.booking.count({ where: { ...scope, status: "CHECKED_IN" } }),
  ]);
  return { expiringHolds, inHouse };
}
