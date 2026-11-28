import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { normaliseRef } from "@/lib/bookings/codes";
import { BOOKING_STATUSES, type BookingStatusValue } from "@/lib/bookings/status";
import type { Actor } from "@/lib/permissions";
import { hasPropertyAccess } from "@/lib/permissions";

export type BookingFilters = {
  q?: string;
  status?: string;
  propertyId?: string;
  view?: "upcoming" | "past" | "all";
};

/** Bookings this person may see, newest stays first, with the amount paid. */
export async function listBookings(staff: Actor, filters: BookingFilters, now = new Date()) {
  const where: Prisma.BookingWhereInput = {};
  const and: Prisma.BookingWhereInput[] = [];

  if (staff.role !== "admin") and.push({ propertyId: { in: staff.propertyIds } });
  if (filters.propertyId) and.push({ propertyId: filters.propertyId });
  if (filters.status && BOOKING_STATUSES.includes(filters.status as BookingStatusValue)) {
    and.push({ status: filters.status as BookingStatusValue });
  }
  const view = filters.view ?? "upcoming";
  if (view === "upcoming") and.push({ items: { some: { endAt: { gte: now } } } });
  if (view === "past") and.push({ items: { every: { endAt: { lt: now } } } });

  const q = filters.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { ref: { equals: normaliseRef(q) } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        { customer: { email: { contains: q, mode: "insensitive" } } },
        { customer: { phone: { contains: q } } },
        ...(digits.length >= 3 ? [{ customer: { phone: { contains: digits } } }] : []),
      ],
    });
  }
  if (and.length) where.AND = and;

  const bookings = await prisma.booking.findMany({
    where,
    take: 100,
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { name: true, phone: true } },
      property: { select: { name: true } },
      items: { include: { unit: { select: { name: true } } }, orderBy: { startAt: "asc" } },
      payments: { where: { voidedAt: null }, select: { amount: true } },
    },
  });

  return bookings
    .map((b) => ({ ...b, paid: b.payments.reduce((s, p) => s + p.amount, 0n), startAt: b.items[0]?.startAt ?? b.createdAt }))
    .sort((a, b) => (view === "past" ? b.startAt.getTime() - a.startAt.getTime() : a.startAt.getTime() - b.startAt.getTime()));
}

/** One booking with everything its page shows, or null if missing or not allowed. */
export async function getBookingFor(staff: Actor, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      customer: true,
      property: { select: { id: true, name: true, contactPhone: true } },
      items: {
        orderBy: { startAt: "asc" },
        include: { unit: { include: { unitType: { select: { name: true, label: true, bookingMode: true } } } } },
      },
      addOns: true,
      payments: { orderBy: { paidAt: "asc" } },
    },
  });
  if (!booking || !hasPropertyAccess(staff, booking.propertyId)) return null;
  return booking;
}
