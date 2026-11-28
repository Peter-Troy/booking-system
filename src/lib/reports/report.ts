import type { BookingMode, BookingSource, PaymentMethod, PrismaClient } from "@/generated/prisma/client";
import { addDays, localToInstant } from "@/lib/bookings/time";
import { windowLengthMinutes } from "@/lib/time";
import { coveredDates, datesInPeriod, overlapMinutes, type Period } from "./period";

// How the numbers are counted (also explained on the reports page):
// - A booking belongs to the period its stay or event STARTS in.
// - "Booked" means confirmed, checked in or completed.
// - Money collected counts payments by the day they were paid (voided ones are left out).
// - Occupancy counts each night or day a unit was taken by a booked stay,
//   out of all units that existed during the period, minus blocked days.

export type ReportScope = string[] | "all";

const SOLD = ["CONFIRMED", "CHECKED_IN", "COMPLETED"] as const;
const LOST = new Set(["CANCELLED", "DECLINED", "EXPIRED", "NO_SHOW"]);

export type OccupancyRow = {
  propertyId: string;
  propertyName: string;
  unitTypeId: string;
  unitTypeName: string;
  mode: BookingMode;
  units: number;
  /** Unit-nights or unit-days in the period; hours for by-hour types (null without opening hours). */
  capacity: number | null;
  sold: number;
  pending: number;
  blocked: number;
  /** sold ÷ (capacity − blocked), 0–1. Null when there is nothing to compare with. */
  rate: number | null;
};

export type SourceRow = { source: BookingSource; bookings: number; sold: number; soldValue: bigint; lost: number };

export type PropertyRow = { propertyId: string; name: string; bookings: number; booked: bigint; collected: bigint };

export type Report = {
  period: Period;
  occupancy: OccupancyRow[];
  revenue: {
    booked: bigint;
    bookedCount: number;
    paidOnBooked: bigint;
    balance: bigint;
    pendingValue: bigint;
    pendingCount: number;
    noShowCount: number;
    collected: bigint;
    collectedByMethod: { method: PaymentMethod; amount: bigint; count: number }[];
  };
  byProperty: PropertyRow[];
  sources: SourceRow[];
  online: { received: number; accepted: number; declined: number; expired: number; cancelled: number; waiting: number };
};

export function periodInstants(period: Period, timeZone: string) {
  return { fromAt: localToInstant(period.from, 0, timeZone), toAt: localToInstant(addDays(period.to, 1), 0, timeZone) };
}

export function bookingScopeWhere(scope: ReportScope) {
  return scope === "all" ? {} : { propertyId: { in: scope } };
}

function rate(sold: number, capacity: number | null, blocked: number): number | null {
  if (capacity === null) return null;
  const open = capacity - blocked;
  return open > 0 ? Math.min(1, sold / open) : null;
}

export async function buildReport(db: PrismaClient, scope: ReportScope, period: Period, timeZone: string): Promise<Report> {
  const { fromAt, toAt } = periodInstants(period, timeZone);
  const propertyWhere = scope === "all" ? {} : { id: { in: scope } };
  const bookingWhere = bookingScopeWhere(scope);

  const [unitTypes, properties, bookings, payments, onlineRequests] = await Promise.all([
    db.unitType.findMany({
      where: { property: propertyWhere },
      select: {
        id: true,
        name: true,
        bookingMode: true,
        openMinutes: true,
        closeMinutes: true,
        property: { select: { id: true, name: true } },
        // Every unit that existed at some point during the period.
        units: { where: { createdAt: { lt: toAt }, OR: [{ archivedAt: null }, { archivedAt: { gte: fromAt } }] }, select: { id: true } },
      },
      orderBy: [{ property: { name: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    db.property.findMany({ where: propertyWhere, select: { id: true, name: true, archivedAt: true }, orderBy: { name: "asc" } }),
    db.booking.findMany({
      where: { ...bookingWhere, items: { some: { startAt: { gte: fromAt, lt: toAt } } } },
      select: {
        status: true,
        source: true,
        total: true,
        propertyId: true,
        payments: { where: { voidedAt: null }, select: { amount: true } },
      },
    }),
    db.payment.findMany({
      where: { voidedAt: null, paidAt: { gte: fromAt, lt: toAt }, booking: bookingWhere },
      select: { amount: true, method: true, booking: { select: { propertyId: true } } },
    }),
    db.booking.findMany({
      where: { ...bookingWhere, source: "ONLINE", createdAt: { gte: fromAt, lt: toAt } },
      select: { status: true, confirmedAt: true },
    }),
  ]);

  // ── Occupancy ──
  const typesWithUnits = unitTypes.filter((t) => t.units.length > 0);
  const unitToType = new Map<string, string>();
  for (const t of typesWithUnits) for (const u of t.units) unitToType.set(u.id, t.id);

  const items = unitToType.size
    ? await db.bookingItem.findMany({
        where: {
          unitId: { in: [...unitToType.keys()] },
          blocksCalendar: true,
          startAt: { lt: toAt },
          endAt: { gt: fromAt },
          OR: [{ kind: "BLOCK" }, { kind: "BOOKING", booking: { status: { in: [...SOLD, "PENDING"] } } }],
        },
        select: { kind: true, unitId: true, startAt: true, endAt: true, booking: { select: { status: true } } },
      })
    : [];

  const occupancy: OccupancyRow[] = typesWithUnits.map((t) => {
    const hourly = t.bookingMode === "HOUR";
    const windowMinutes = t.openMinutes !== null && t.closeMinutes !== null ? windowLengthMinutes(t.openMinutes, t.closeMinutes) : null;
    let sold = 0;
    let pending = 0;
    let blocked = 0;
    for (const item of items) {
      if (unitToType.get(item.unitId) !== t.id) continue;
      if (item.kind === "BLOCK") {
        const { start, count } = coveredDates("BLOCK", item.startAt, item.endAt, timeZone);
        const days = datesInPeriod(start, count, period);
        blocked += hourly ? (windowMinutes !== null ? (days * windowMinutes) / 60 : overlapMinutes(item.startAt, item.endAt, fromAt, toAt) / 60) : days;
        continue;
      }
      let amount: number;
      if (hourly) {
        amount = overlapMinutes(item.startAt, item.endAt, fromAt, toAt) / 60;
      } else {
        const { start, count } = coveredDates(t.bookingMode === "NIGHT" ? "NIGHT" : "DAY", item.startAt, item.endAt, timeZone);
        amount = datesInPeriod(start, count, period);
      }
      if (item.booking?.status === "PENDING") pending += amount;
      else sold += amount;
    }
    const units = t.units.length;
    const capacity = hourly ? (windowMinutes !== null ? (units * period.days * windowMinutes) / 60 : null) : units * period.days;
    return {
      propertyId: t.property.id,
      propertyName: t.property.name,
      unitTypeId: t.id,
      unitTypeName: t.name,
      mode: t.bookingMode,
      units,
      capacity,
      sold,
      pending,
      blocked,
      rate: rate(sold, capacity, blocked),
    };
  });

  // ── Money ──
  const isSold = (s: string) => (SOLD as readonly string[]).includes(s);
  const paidOf = (b: (typeof bookings)[number]) => b.payments.reduce((sum, p) => sum + p.amount, 0n);
  const soldBookings = bookings.filter((b) => isSold(b.status));
  const pendingBookings = bookings.filter((b) => b.status === "PENDING");
  const booked = soldBookings.reduce((s, b) => s + b.total, 0n);
  const paidOnBooked = soldBookings.reduce((s, b) => s + paidOf(b), 0n);

  const methods = new Map<PaymentMethod, { amount: bigint; count: number }>();
  for (const p of payments) {
    const m = methods.get(p.method) ?? { amount: 0n, count: 0 };
    methods.set(p.method, { amount: m.amount + p.amount, count: m.count + 1 });
  }

  const byProperty: PropertyRow[] = properties.flatMap((p) => {
    const mine = soldBookings.filter((b) => b.propertyId === p.id);
    const collected = payments.filter((x) => x.booking.propertyId === p.id).reduce((s, x) => s + x.amount, 0n);
    // Archived properties only show up when they had activity in the period.
    if (p.archivedAt && mine.length === 0 && collected === 0n) return [];
    return [{ propertyId: p.id, name: p.name, bookings: mine.length, booked: mine.reduce((s, b) => s + b.total, 0n), collected }];
  });

  // ── Sources ──
  const sources: SourceRow[] = (["PHONE", "WALK_IN", "ONLINE"] as const).map((source) => {
    const mine = bookings.filter((b) => b.source === source);
    const sold = mine.filter((b) => isSold(b.status));
    return {
      source,
      bookings: mine.length,
      sold: sold.length,
      soldValue: sold.reduce((s, b) => s + b.total, 0n),
      lost: mine.filter((b) => LOST.has(b.status)).length,
    };
  });

  return {
    period,
    occupancy,
    revenue: {
      booked,
      bookedCount: soldBookings.length,
      paidOnBooked,
      balance: booked - paidOnBooked,
      pendingValue: pendingBookings.reduce((s, b) => s + b.total, 0n),
      pendingCount: pendingBookings.length,
      noShowCount: bookings.filter((b) => b.status === "NO_SHOW").length,
      collected: payments.reduce((s, p) => s + p.amount, 0n),
      collectedByMethod: [...methods].map(([method, v]) => ({ method, ...v })).sort((a, b) => (b.amount > a.amount ? 1 : -1)),
    },
    byProperty,
    sources,
    online: {
      received: onlineRequests.length,
      accepted: onlineRequests.filter((r) => r.confirmedAt !== null).length,
      declined: onlineRequests.filter((r) => r.status === "DECLINED").length,
      expired: onlineRequests.filter((r) => r.status === "EXPIRED").length,
      cancelled: onlineRequests.filter((r) => r.status === "CANCELLED" && r.confirmedAt === null).length,
      waiting: onlineRequests.filter((r) => r.status === "PENDING").length,
    },
  };
}
