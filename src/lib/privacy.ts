import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { newAccessToken } from "@/lib/bookings/codes";

export const REMOVED_NAME = "Removed guest";
const OPEN_STATUSES = new Set(["PENDING", "CONFIRMED", "CHECKED_IN"]);

type Actor = { id: string; name: string };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Removes a guest's personal details on request (right to be forgotten).
 * Kept: the bookings and payments themselves (dates, units, amounts, statuses), so reports stay correct.
 * Removed: name, phone, email, notes about the guest, booking and payment notes, the guest's
 * online account, and their details inside the change log. Old private booking links stop working.
 */
export async function eraseCustomer(
  db: PrismaClient,
  customerId: string,
  actor: Actor,
  now = new Date(),
): Promise<{ ok: true; bookings: number } | { ok: false; error: string }> {
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    include: { bookings: { select: { id: true, ref: true, status: true } } },
  });
  if (!customer) return { ok: false, error: "This guest no longer exists." };
  if (customer.erasedAt) return { ok: false, error: "This guest's details were already removed." };

  const open = customer.bookings.filter((b) => OPEN_STATUSES.has(b.status));
  if (open.length) {
    return {
      ok: false,
      error: `This guest still has open bookings (${open.map((b) => b.ref).join(", ")}). Complete, cancel or decline them first.`,
    };
  }

  const bookingIds = customer.bookings.map((b) => b.id);
  const secrets = [customer.name, customer.phone, customer.email]
    .filter((s): s is string => Boolean(s && s.trim().length >= 3))
    .map((s) => new RegExp(escapeRegExp(s.trim()), "gi"));
  const scrub = (text: string | null) => (text === null ? null : secrets.reduce((t, re) => t.replace(re, "[removed]"), text));

  await db.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customer.id },
      data: { name: REMOVED_NAME, phone: "", email: null, notes: null, blocked: false, erasedAt: now },
    });
    for (const id of bookingIds) {
      // A new link secret, so old private links (in emails or chat apps) show nothing.
      await tx.booking.update({ where: { id }, data: { notes: null, cancelReason: null, accessToken: newAccessToken() } });
    }
    if (bookingIds.length) {
      await tx.payment.updateMany({ where: { bookingId: { in: bookingIds } }, data: { note: null } });
    }

    const logs = await tx.auditLog.findMany({
      where: { entityId: { in: [customer.id, ...bookingIds] } },
      select: { id: true, entityType: true, summary: true },
    });
    for (const log of logs) {
      await tx.auditLog.update({
        where: { id: log.id },
        data: {
          summary: scrub(log.summary),
          // Guest change entries hold the old name, phone and email in full.
          ...(log.entityType === "Customer" ? { before: Prisma.DbNull, after: Prisma.DbNull } : {}),
        },
      });
    }

    if (customer.email) {
      await tx.guestUser.deleteMany({ where: { email: { equals: customer.email, mode: "insensitive" } } });
    }

    await writeAudit(actor, {
      action: "customer.erase",
      entityType: "Customer",
      entityId: customer.id,
      summary: `Removed a guest's personal details on request (${bookingIds.length} booking${bookingIds.length === 1 ? "" : "s"} kept for reports)`,
    }, tx);
  });

  return { ok: true, bookings: bookingIds.length };
}
