import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Every piece of business data in one JSON file: for a buyer who leaves, or your own records.
 * Left out on purpose: passwords, login sessions, 2-step login secrets and guest-account logins.
 * Photos are listed by their storage key; the image files themselves are in the storage folder or bucket.
 */
export async function exportEverything(db: PrismaClient, now = new Date()) {
  const [settings, properties, customers, bookings, blocks, staff, auditLog, guestAccounts] = await Promise.all([
    db.setting.findUnique({ where: { id: 1 } }),
    db.property.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        photos: true,
        fees: true,
        addOns: true,
        unitTypes: { include: { units: true, seasonalRates: true, photos: true } },
      },
    }),
    db.customer.findMany({ orderBy: { createdAt: "asc" } }),
    db.booking.findMany({ orderBy: { createdAt: "asc" }, include: { items: true, addOns: true, payments: true } }),
    db.bookingItem.findMany({ where: { kind: "BLOCK" }, orderBy: { startAt: "asc" } }),
    db.staffUser.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, banned: true, createdAt: true, propertyAccess: { select: { propertyId: true } } },
    }),
    db.auditLog.findMany({ orderBy: { createdAt: "asc" } }),
    db.guestUser.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, emailVerified: true, phone: true, createdAt: true } }),
  ]);
  // Fees and add-ons with no property apply everywhere; they aren't nested under a property above.
  const [sharedFees, sharedAddOns] = await Promise.all([
    db.fee.findMany({ where: { propertyId: null } }),
    db.addOn.findMany({ where: { propertyId: null } }),
  ]);

  return {
    format: "booking-system-export",
    version: 1,
    exportedAt: now.toISOString(),
    notes: "Money is in the currency's smallest unit (e.g. cents). Times are UTC. Photo files are not included: copy the storage folder or bucket.",
    settings,
    properties,
    sharedFees,
    sharedAddOns,
    customers,
    bookings,
    blocks,
    staff,
    guestAccounts,
    auditLog,
  };
}

/** JSON text with BigInt amounts written as plain numbers in quotes (JSON has no BigInt). */
export function toJsonText(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v), 2);
}
