import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { changeStatus, createBooking, overlapWhere, releaseExpiredHolds, type BookingSettings } from "./service";
import type { LocalDate, RangeRequest } from "./time";
import { computeRange } from "./time";

type Db = PrismaClient;
type Actor = { id: string; name: string } | null;
type Fail = { ok: false; error: string };

export type OnlineSettings = BookingSettings & {
  onlineRequests: boolean;
  maxOpenRequests: number;
  cancelCutoffHours: number;
};

export type OnlineRequestInput = {
  propertyId: string;
  unitTypeId: string;
  request: RangeRequest;
  guests: number;
  quantity: number;
  customer: { name: string; phone: string; email: string };
  notes?: string | null;
  eventType?: string | null;
  addOns?: { addOnId: string; quantity: number }[];
};

export const CALL_US = "We couldn't take this request online. Please call or message us to book.";

/** Same phone number written differently ("0917 123 4567" vs "09171234567") still matches. */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/** Customers who are the same person by phone or email. */
async function matchingCustomerIds(db: Db, phone: string, email: string): Promise<{ ids: string[]; blocked: boolean }> {
  const digits = phoneDigits(phone);
  const rows = await db.$queryRaw<{ id: string; blocked: boolean }[]>`
    SELECT "id", "blocked" FROM "Customer"
    WHERE lower("email") = lower(${email})
       OR (length(${digits}) >= 5 AND regexp_replace("phone", '[^0-9]', '', 'g') = ${digits})`;
  return { ids: rows.map((r) => r.id), blocked: rows.some((r) => r.blocked) };
}

/**
 * A guest's booking request from the website. A specific free unit is held
 * automatically (status "pending" with a hold that runs out), and staff confirm it.
 */
export async function createOnlineRequest(
  db: Db,
  settings: OnlineSettings,
  input: OnlineRequestInput,
  now = new Date(),
): Promise<{ ok: true; booking: { id: string; ref: string; accessToken: string } } | Fail> {
  if (!settings.onlineRequests) return { ok: false, error: CALL_US };

  const type = await db.unitType.findFirst({
    where: {
      id: input.unitTypeId,
      propertyId: input.propertyId,
      isActive: true,
      archivedAt: null,
      property: { isPublished: true, archivedAt: null },
    },
    include: { property: true },
  });
  if (!type) return { ok: false, error: "This is no longer available to book online." };
  if (type.bookingMode !== input.request.mode) return { ok: false, error: "The dates don't match how this is booked." };

  const email = input.customer.email.trim().toLowerCase();
  const phone = input.customer.phone.trim();
  const same = await matchingCustomerIds(db, phone, email);
  if (same.blocked) return { ok: false, error: CALL_US };
  if (same.ids.length > 0) {
    const open = await db.booking.count({
      where: {
        customerId: { in: same.ids },
        source: "ONLINE",
        status: "PENDING",
        OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
      },
    });
    if (open >= settings.maxOpenRequests) {
      return {
        ok: false,
        error: `You already have ${open} request${open === 1 ? "" : "s"} waiting for an answer. Please wait for us to reply, or call us.`,
      };
    }
  }

  const quantity = Math.max(1, Math.min(10, Math.floor(input.quantity)));
  let range;
  try {
    range = computeRange(
      input.request,
      {
        checkInMinutes: type.property.checkInMinutes,
        checkOutMinutes: type.property.checkOutMinutes,
        openMinutes: type.openMinutes,
        closeMinutes: type.closeMinutes,
      },
      settings.timeZone,
    );
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  const blockedUntil = new Date(range.endAt.getTime() + type.bufferMinutes * 60_000);

  // Someone else may take a unit between the search and the save; then try the next free one.
  for (let attempt = 0; attempt < 3; attempt++) {
    await db.$transaction((tx) => releaseExpiredHolds(tx, now));
    const free = await db.unit.findMany({
      where: { unitTypeId: type.id, isActive: true, archivedAt: null, items: { none: overlapWhere(range.startAt, blockedUntil, now) } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true },
      take: quantity,
    });
    if (free.length < quantity) {
      return {
        ok: false,
        error: free.length === 0 ? "Sorry, this is no longer free for those dates." : `Sorry, only ${free.length} left for those dates.`,
      };
    }
    const result = await createBooking(
      db,
      settings,
      {
        propertyId: input.propertyId,
        unitIds: free.map((u) => u.id),
        request: input.request,
        guests: input.guests,
        customer: { name: input.customer.name.trim(), phone, email },
        source: "ONLINE",
        status: "PENDING",
        holdUntil: new Date(now.getTime() + settings.holdHours * 3_600_000),
        notes: input.notes,
        eventType: input.eventType,
        addOns: input.addOns,
      },
      null,
      now,
    );
    if (result.ok) {
      const booking = await db.booking.findUniqueOrThrow({ where: { id: result.booking.id }, select: { accessToken: true } });
      return { ok: true, booking: { ...result.booking, accessToken: booking.accessToken } };
    }
    if (!result.error.startsWith("Sorry, that unit was just booked")) return { ok: false, error: result.error };
  }
  return { ok: false, error: "Sorry, this was just booked by someone else. Please search again." };
}

/** First moment of the booking: guests can cancel online until the cut-off before it. */
export function cancelDeadline(firstStart: Date, cancelCutoffHours: number): Date {
  return new Date(firstStart.getTime() - cancelCutoffHours * 3_600_000);
}

export async function cancelByGuest(
  db: Db,
  token: string,
  settings: Pick<OnlineSettings, "cancelCutoffHours" | "currency" | "locale">,
  now = new Date(),
): Promise<{ ok: true; bookingId: string } | Fail> {
  const booking = await db.booking.findUnique({
    where: { accessToken: token },
    include: { items: { orderBy: { startAt: "asc" }, take: 1 } },
  });
  if (!booking) return { ok: false, error: "This booking no longer exists." };
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
    return { ok: false, error: "This booking can't be cancelled online any more." };
  }
  const first = booking.items[0];
  if (!first || now > cancelDeadline(first.startAt, settings.cancelCutoffHours)) {
    return { ok: false, error: "It's too late to cancel online. Please contact us." };
  }
  const result = await changeStatus(db, booking.id, "CANCELLED", {
    actor: null,
    reason: "Cancelled by the guest online",
    currency: settings.currency,
    locale: settings.locale,
    now,
  });
  return result.ok ? { ok: true, bookingId: booking.id } : result;
}

/** Staff give a pending booking more time before its hold runs out. */
export async function extendHold(db: Db, bookingId: string, until: Date, actor: Actor, now = new Date()): Promise<{ ok: true } | Fail> {
  if (until <= now) return { ok: false, error: "The new end of the hold must be in the future." };
  const booking = await db.booking.findUnique({ where: { id: bookingId }, include: { items: true } });
  if (!booking) return { ok: false, error: "This booking no longer exists." };
  if (booking.status !== "PENDING") return { ok: false, error: "Only pending bookings have a hold." };
  if (booking.items.some((i) => !i.blocksCalendar) || (booking.holdExpiresAt && booking.holdExpiresAt <= now)) {
    return { ok: false, error: "The hold has already run out and the dates were released." };
  }
  await db.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: bookingId }, data: { holdExpiresAt: until, holdReminderSentAt: null } });
    await tx.bookingItem.updateMany({ where: { bookingId }, data: { holdExpiresAt: until } });
    await writeAudit(actor, {
      action: "booking.extendHold",
      entityType: "Booking",
      entityId: bookingId,
      summary: `${booking.ref}: hold extended to ${until.toISOString()}`,
    }, tx);
  });
  return { ok: true };
}

/** Declines a pending request and stops this guest sending more online requests. */
export async function declineAndBlock(
  db: Db,
  bookingId: string,
  options: { actor: Actor; reason: string; currency: string; locale: string },
): Promise<{ ok: true } | Fail> {
  const booking = await db.booking.findUnique({ where: { id: bookingId }, include: { customer: true } });
  if (!booking) return { ok: false, error: "This booking no longer exists." };
  if (booking.status === "PENDING") {
    const declined = await changeStatus(db, bookingId, "DECLINED", { ...options, reason: options.reason || "Blocked sender" });
    if (!declined.ok) return declined;
  }
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.customer.update({ where: { id: booking.customerId }, data: { blocked: true } });
    await writeAudit(options.actor, {
      action: "customer.block",
      entityType: "Customer",
      entityId: booking.customerId,
      summary: `Blocked ${booking.customer.name} (${booking.customer.phone}) from online requests`,
    }, tx);
  });
  return { ok: true };
}

export type { LocalDate };
