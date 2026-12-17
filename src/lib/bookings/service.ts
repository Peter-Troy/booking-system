import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { formatMoney } from "@/lib/money";
import { isOverlapError, newAccessToken, newBookingRef } from "./codes";
import {
  applyFees,
  depositFor,
  mulDivRound,
  quoteUnit,
  type FeeRule,
  type PriceLine,
  type SeasonalPrice,
  type UnitPricing,
} from "./pricing";
import { checkRules, type RuleProblem } from "./rules";
import { canMoveTo, HOLDS_CALENDAR, STATUS_LABELS, type BookingStatusValue } from "./status";
import { addDays, computeRange, localToInstant, RangeError, type BookingRange, type LocalDate, type RangeRequest } from "./time";

type Db = PrismaClient;
type Tx = Prisma.TransactionClient;
type Actor = { id: string; name: string } | null;

export type BookingSettings = {
  timeZone: string;
  currency: string;
  locale: string;
  weekendNights: number[];
  weekendDays: number[];
  holdHours: number;
};

type Fail = { ok: false; error: string; problems?: RuleProblem[] };

const dateOnly = (d: Date): LocalDate => d.toISOString().slice(0, 10);

/** Calendar entries that hold a unit between `start` and `end` right now. */
export function overlapWhere(start: Date, end: Date, now: Date): Prisma.BookingItemWhereInput {
  return {
    blocksCalendar: true,
    startAt: { lt: end },
    blockedUntil: { gt: start },
    OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
  };
}

const unitTypeInclude = {
  property: true,
  seasonalRates: true,
} satisfies Prisma.UnitTypeInclude;

type LoadedUnitType = Prisma.UnitTypeGetPayload<{ include: typeof unitTypeInclude }>;

function pricingOf(type: LoadedUnitType): UnitPricing {
  return {
    mode: type.bookingMode,
    baseRate: type.baseRate,
    weekendRate: type.weekendRate,
    extraPersonFee: type.extraPersonFee,
    baseCapacity: type.baseCapacity,
    seasonalRates: type.seasonalRates.map(
      (s): SeasonalPrice => ({
        name: s.name,
        startDate: dateOnly(s.startDate),
        endDate: dateOnly(s.endDate),
        rate: s.rate,
        weekendRate: s.weekendRate,
      }),
    ),
  };
}

function rangeFor(type: LoadedUnitType, request: RangeRequest, settings: BookingSettings): BookingRange {
  return computeRange(
    request,
    {
      checkInMinutes: type.property.checkInMinutes,
      checkOutMinutes: type.property.checkOutMinutes,
      openMinutes: type.openMinutes,
      closeMinutes: type.closeMinutes,
    },
    settings.timeZone,
  );
}

function rulesOf(type: LoadedUnitType) {
  return {
    mode: type.bookingMode,
    maxCapacity: type.maxCapacity,
    minDuration: type.minDuration,
    maxDuration: type.maxDuration,
    openMinutes: type.openMinutes,
    closeMinutes: type.closeMinutes,
    advanceNoticeHours: type.advanceNoticeHours,
    bookingWindowDays: type.bookingWindowDays,
  };
}

const blockedUntilOf = (range: BookingRange, bufferMinutes: number) =>
  new Date(range.endAt.getTime() + bufferMinutes * 60_000);

// ─── Search ──────────────────────────────────────────────────

export type SearchResult = {
  property: { id: string; name: string };
  unitType: { id: string; name: string; label: string; baseCapacity: number; maxCapacity: number };
  problems: RuleProblem[];
  freeUnits: { id: string; name: string }[];
  quote: { lines: PriceLine[]; total: bigint } | null;
  error?: string;
};

/** Free units of every matching type, with a price for one unit. */
export async function searchAvailability(
  db: Db,
  settings: BookingSettings,
  propertyIds: string[] | "all",
  request: RangeRequest,
  guests: number,
  now = new Date(),
  options: { online?: boolean; unitTypeId?: string } = {},
): Promise<SearchResult[]> {
  const types = await db.unitType.findMany({
    where: {
      bookingMode: request.mode,
      isActive: true,
      archivedAt: null,
      ...(options.unitTypeId ? { id: options.unitTypeId } : {}),
      property: {
        archivedAt: null,
        ...(options.online ? { isPublished: true } : {}),
        ...(propertyIds === "all" ? {} : { id: { in: propertyIds } }),
      },
    },
    include: unitTypeInclude,
    orderBy: [{ property: { name: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
  });
  const format = (a: bigint) => formatMoney(a, settings.currency, settings.locale);

  const results: SearchResult[] = [];
  for (const type of types) {
    const base = {
      property: { id: type.property.id, name: type.property.name },
      unitType: { id: type.id, name: type.name, label: type.label, baseCapacity: type.baseCapacity, maxCapacity: type.maxCapacity },
    };
    let range: BookingRange;
    try {
      range = rangeFor(type, request, settings);
    } catch (error) {
      results.push({ ...base, problems: [], freeUnits: [], quote: null, error: (error as Error).message });
      continue;
    }
    const freeUnits = await db.unit.findMany({
      where: {
        unitTypeId: type.id,
        isActive: true,
        archivedAt: null,
        items: { none: overlapWhere(range.startAt, blockedUntilOf(range, type.bufferMinutes), now) },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    });
    const problems = checkRules(rulesOf(type), request, range, guests, { online: Boolean(options.online), now });
    const extra = Math.max(0, guests - type.baseCapacity);
    const quote = quoteUnit(pricingOf(type), range.chargedDates, range.durationMinutes, extra, settings, format);
    results.push({ ...base, problems, freeUnits, quote });
  }
  return results;
}

// ─── Create ──────────────────────────────────────────────────

export type CustomerInput = { id?: string | null; name?: string; phone?: string; email?: string | null };

export type CreateBookingInput = {
  propertyId: string;
  unitIds: string[];
  request: RangeRequest;
  guests: number;
  customer: CustomerInput;
  source: "PHONE" | "WALK_IN" | "ONLINE";
  status: "CONFIRMED" | "PENDING";
  holdUntil?: Date | null;
  notes?: string | null;
  eventType?: string | null;
  addOns?: { addOnId: string; quantity: number }[];
  discount?: bigint;
  discountReason?: string | null;
  /** Staff may knowingly go outside the booking rules (recorded in the change log). */
  ignoreRules?: boolean;
  /**
   * The booking was made before this system was used: no deposit is asked and the guest isn't
   * emailed about it. `agreedTotal` (if known) replaces today's price.
   */
  imported?: { agreedTotal: bigint | null };
};

export type PreparedBooking = {
  type: LoadedUnitType;
  units: { id: string; name: string }[];
  range: BookingRange;
  blockedUntil: Date;
  problems: RuleProblem[];
  unitPrices: bigint[];
  addOns: { addOnId: string; name: string; pricing: "PER_BOOKING" | "PER_DURATION" | "PER_GUEST"; unitPrice: bigint; quantity: number; total: bigint }[];
  subtotal: bigint;
  discount: bigint;
  feesTotal: bigint;
  total: bigint;
  depositRequired: bigint;
  depositDueAt: Date | null;
  breakdown: {
    lines: { label: string; amount: string }[];
    subtotal: string;
    discount: string;
    fees: { label: string; amount: string; inclusive: boolean }[];
    total: string;
  };
};

/** An imported booking keeps the price agreed back then, and its deposit was settled outside the system. */
function withImportedTerms(p: PreparedBooking, agreedTotal: bigint | null): PreparedBooking {
  const terms = { ...p, depositRequired: 0n, depositDueAt: null };
  if (agreedTotal === null) return terms;
  const total = agreedTotal.toString();
  const count = BigInt(p.units.length);
  return {
    ...terms,
    // Split over the units; the first one takes what doesn't divide evenly.
    unitPrices: p.units.map((_, i) => agreedTotal / count + (i === 0 ? agreedTotal % count : 0n)),
    subtotal: agreedTotal,
    discount: 0n,
    feesTotal: 0n,
    total: agreedTotal,
    breakdown: { lines: [{ label: "Agreed price (imported)", amount: total }], subtotal: total, discount: "0", fees: [], total },
  };
}

/** Works out everything about a booking without saving it (also used for the price preview). */
export async function prepareBooking(
  db: Db | Tx,
  settings: BookingSettings,
  input: CreateBookingInput,
  now = new Date(),
): Promise<{ ok: true; prepared: PreparedBooking } | Fail> {
  const unitIds = [...new Set(input.unitIds)];
  if (unitIds.length === 0) return { ok: false, error: "Choose at least one unit." };

  const units = await db.unit.findMany({
    where: { id: { in: unitIds }, archivedAt: null },
    include: { unitType: { include: unitTypeInclude } },
  });
  if (units.length !== unitIds.length) return { ok: false, error: "One of the chosen units no longer exists." };
  const type = units[0].unitType;
  if (units.some((u) => u.unitTypeId !== type.id)) {
    return { ok: false, error: "All units in one booking must be the same type." };
  }
  if (type.propertyId !== input.propertyId || type.property.archivedAt || type.archivedAt) {
    return { ok: false, error: "These units don't belong to this property." };
  }
  if (!type.isActive || units.some((u) => !u.isActive)) {
    return { ok: false, error: "One of the chosen units is not available for booking." };
  }
  if (type.bookingMode !== input.request.mode) return { ok: false, error: "The dates don't match how this is booked." };

  let range: BookingRange;
  try {
    range = rangeFor(type, input.request, settings);
  } catch (error) {
    if (error instanceof RangeError) return { ok: false, error: error.message };
    throw error;
  }

  const problems = checkRules(rulesOf(type), input.request, range, input.guests, {
    online: input.source === "ONLINE",
    now,
    capacityOverride: type.maxCapacity * units.length,
  });
  if (problems.length > 0 && (!input.ignoreRules || input.source === "ONLINE")) {
    return { ok: false, error: problems.map((p) => p.message).join(" "), problems };
  }

  const format = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const pricing = pricingOf(type);
  const ordered = unitIds.map((id) => units.find((u) => u.id === id)!);
  let extraLeft = Math.max(0, input.guests - type.baseCapacity * units.length);
  const lines: PriceLine[] = [];
  const unitPrices: bigint[] = [];
  for (const unit of ordered) {
    const quote = quoteUnit(pricing, range.chargedDates, range.durationMinutes, extraLeft, settings, format);
    extraLeft = 0;
    unitPrices.push(quote.total);
    for (const line of quote.lines) {
      lines.push({ label: units.length > 1 ? `${type.label} ${unit.name}: ${line.label}` : line.label, amount: line.amount });
    }
  }

  const addOnRequests = (input.addOns ?? []).filter((a) => a.quantity > 0);
  const addOnRows = addOnRequests.length
    ? await db.addOn.findMany({
        where: { id: { in: addOnRequests.map((a) => a.addOnId) }, isActive: true, OR: [{ propertyId: input.propertyId }, { propertyId: null }] },
      })
    : [];
  const addOns: PreparedBooking["addOns"] = [];
  for (const req of addOnRequests) {
    const row = addOnRows.find((r) => r.id === req.addOnId);
    if (!row) return { ok: false, error: "One of the chosen extras is no longer available." };
    const quantity = Math.min(Math.max(1, Math.floor(req.quantity)), 100);
    const multiplier =
      row.pricing === "PER_BOOKING"
        ? 1n
        : row.pricing === "PER_GUEST"
          ? BigInt(input.guests)
          : null;
    const total =
      multiplier === null
        ? type.bookingMode === "HOUR"
          ? mulDivRound(row.price * BigInt(quantity), BigInt(range.durationMinutes), 60n)
          : row.price * BigInt(quantity) * BigInt(range.units)
        : row.price * BigInt(quantity) * multiplier;
    addOns.push({ addOnId: row.id, name: row.name, pricing: row.pricing, unitPrice: row.price, quantity, total });
    lines.push({ label: `${row.name}${quantity > 1 ? ` × ${quantity}` : ""}`, amount: total });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0n);
  const discount = input.discount && input.discount > 0n ? input.discount : 0n;
  if (discount > subtotal) return { ok: false, error: "The discount can't be more than the price." };
  if (discount > 0n && !input.discountReason?.trim()) return { ok: false, error: "Give a reason for the discount." };
  const base = subtotal - discount;

  const feeRows = await db.fee.findMany({
    where: { isActive: true, OR: [{ propertyId: null }, { propertyId: input.propertyId }] },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const fees = applyFees(base, feeRows.map((f): FeeRule => ({ name: f.name, type: f.type, amount: f.amount, inclusive: f.inclusive })));
  const total = base + fees.added;

  const depositRequired = unitPrices.reduce((sum, p) => sum + depositFor(p, type.depositBasisPoints), 0n);
  const depositDueAt = depositRequired > 0n ? new Date(now.getTime() + type.depositDueDays * 86_400_000) : null;

  return {
    ok: true,
    prepared: {
      type,
      units: ordered.map((u) => ({ id: u.id, name: u.name })),
      range,
      blockedUntil: blockedUntilOf(range, type.bufferMinutes),
      problems,
      unitPrices,
      addOns,
      subtotal,
      discount,
      feesTotal: fees.added,
      total,
      depositRequired,
      depositDueAt,
      breakdown: {
        lines: lines.map((l) => ({ label: l.label, amount: l.amount.toString() })),
        subtotal: subtotal.toString(),
        discount: discount.toString(),
        fees: fees.lines.map((f) => ({ label: f.label, amount: f.amount.toString(), inclusive: f.inclusive })),
        total: total.toString(),
      },
    },
  };
}

/**
 * Pending bookings whose hold has run out stop holding their dates.
 * Runs inside the same transaction as a new booking, so it never depends on a timer.
 */
export async function releaseExpiredHolds(tx: Tx, now: Date, unitIds?: string[]) {
  const expired = await tx.bookingItem.findMany({
    where: {
      blocksCalendar: true,
      holdExpiresAt: { lte: now },
      ...(unitIds ? { unitId: { in: unitIds } } : {}),
    },
    select: { id: true, bookingId: true },
  });
  if (expired.length === 0) return [];
  const bookingIds = [...new Set(expired.map((e) => e.bookingId).filter((id): id is string => Boolean(id)))];
  await tx.bookingItem.updateMany({
    where: { bookingId: { in: bookingIds } },
    data: { blocksCalendar: false },
  });
  await tx.booking.updateMany({ where: { id: { in: bookingIds }, status: "PENDING" }, data: { status: "EXPIRED" } });
  return bookingIds;
}

async function resolveCustomer(tx: Tx, input: CustomerInput) {
  if (input.id) {
    const existing = await tx.customer.findUnique({ where: { id: input.id } });
    if (existing) return existing;
  }
  const name = input.name?.trim();
  const phone = input.phone?.trim();
  if (!name || !phone) return null;
  const email = input.email?.trim().toLowerCase() || null;
  const same = await tx.customer.findFirst({ where: { phone, name: { equals: name, mode: "insensitive" } } });
  if (same) {
    if (email && !same.email) return tx.customer.update({ where: { id: same.id }, data: { email } });
    return same;
  }
  return tx.customer.create({ data: { name, phone, email } });
}

export async function createBooking(
  db: Db,
  settings: BookingSettings,
  input: CreateBookingInput,
  actor: Actor,
  now = new Date(),
): Promise<{ ok: true; booking: { id: string; ref: string } } | Fail> {
  const holdExpiresAt =
    input.status === "PENDING"
      ? (input.holdUntil ?? new Date(now.getTime() + settings.holdHours * 3_600_000))
      : null;
  if (holdExpiresAt && holdExpiresAt <= now) return { ok: false, error: "The hold must end in the future." };

  try {
    return await db.$transaction(async (tx) => {
      await releaseExpiredHolds(tx, now, input.unitIds);
      const result = await prepareBooking(tx, settings, input, now);
      if (!result.ok) return result;
      const p = input.imported ? withImportedTerms(result.prepared, input.imported.agreedTotal) : result.prepared;

      const customer = await resolveCustomer(tx, input.customer);
      if (!customer) return { ok: false, error: "Enter the guest's name and phone number." } as Fail;

      let ref = newBookingRef();
      while (await tx.booking.findUnique({ where: { ref }, select: { id: true } })) ref = newBookingRef();

      const booking = await tx.booking.create({
        data: {
          ref,
          accessToken: newAccessToken(),
          propertyId: input.propertyId,
          customerId: customer.id,
          status: input.status,
          source: input.source,
          guests: input.guests,
          eventType: input.eventType?.trim() || null,
          notes: input.notes?.trim() || null,
          holdExpiresAt,
          subtotal: p.subtotal,
          discount: p.discount,
          discountReason: p.discount > 0n ? input.discountReason?.trim() || null : null,
          feesTotal: p.feesTotal,
          total: p.total,
          priceBreakdown: p.breakdown,
          depositRequired: p.depositRequired,
          depositDueAt: p.depositDueAt,
          ruleOverride: p.problems.length ? p.problems.map((x) => x.message).join(" ") : null,
          createdById: actor?.id ?? null,
          createdByName: actor?.name ?? null,
          confirmedAt: input.status === "CONFIRMED" ? now : null,
          // Counts as already told, so the timed job doesn't email guests about an import.
          guestNotifiedStatus: input.imported ? input.status : null,
          items: {
            create: p.units.map((unit, i) => ({
              unitId: unit.id,
              startAt: p.range.startAt,
              endAt: p.range.endAt,
              blockedUntil: p.blockedUntil,
              holdExpiresAt,
              price: p.unitPrices[i],
              createdById: actor?.id ?? null,
            })),
          },
          addOns: {
            create: p.addOns.map((a) => ({
              addOnId: a.addOnId,
              name: a.name,
              pricing: a.pricing,
              unitPrice: a.unitPrice,
              quantity: a.quantity,
              total: a.total,
            })),
          },
        },
      });

      await writeAudit(actor, {
        action: "booking.create",
        entityType: "Booking",
        entityId: booking.id,
        summary: `Created booking ${ref} for ${customer.name} (${p.units.map((u) => u.name).join(", ")})${p.problems.length ? " outside the booking rules" : ""}`,
        after: { ref, status: input.status, total: p.total, units: p.units, startAt: p.range.startAt, endAt: p.range.endAt },
      }, tx);

      return { ok: true as const, booking: { id: booking.id, ref } };
    });
  } catch (error) {
    if (isOverlapError(error)) {
      return {
        ok: false,
        error: "Sorry, that unit was just booked for an overlapping time by someone else. Please search again.",
      };
    }
    throw error;
  }
}

// ─── Status changes ──────────────────────────────────────────

export async function paidAmount(db: Db | Tx, bookingId: string): Promise<bigint> {
  const result = await db.payment.aggregate({ where: { bookingId, voidedAt: null }, _sum: { amount: true } });
  return result._sum.amount ?? 0n;
}

export async function changeStatus(
  db: Db,
  bookingId: string,
  to: BookingStatusValue,
  options: { actor: Actor; reason?: string | null; currency: string; locale: string; now?: Date },
): Promise<{ ok: true } | Fail> {
  const now = options.now ?? new Date();
  const booking = await db.booking.findUnique({ where: { id: bookingId }, include: { customer: true } });
  if (!booking) return { ok: false, error: "This booking no longer exists." };
  if (!canMoveTo(booking.status, to)) {
    return { ok: false, error: `A ${STATUS_LABELS[booking.status].toLowerCase()} booking can't be changed to ${STATUS_LABELS[to].toLowerCase()}.` };
  }
  if ((to === "CANCELLED" || to === "DECLINED") && !options.reason?.trim()) {
    return { ok: false, error: "Give a reason." };
  }
  if (to === "CONFIRMED" && booking.depositRequired > 0n) {
    const paid = await paidAmount(db, bookingId);
    if (paid < booking.depositRequired) {
      const due = formatMoney(booking.depositRequired - paid, options.currency, options.locale);
      return { ok: false, error: `Record the deposit first: ${due} still due. (A manager can waive it.)` };
    }
  }
  if (to === "CONFIRMED" && booking.holdExpiresAt && booking.holdExpiresAt <= now) {
    // The hold ran out; it only stays valid if nobody else has taken the dates since.
    const items = await db.bookingItem.findMany({ where: { bookingId } });
    if (items.some((i) => !i.blocksCalendar)) {
      return { ok: false, error: "The hold has run out and the dates were released. Make a new booking." };
    }
  }

  const releases = !HOLDS_CALENDAR.has(to);
  try {
    await db.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: to,
          ...(to === "CONFIRMED" ? { confirmedAt: now, holdExpiresAt: null } : {}),
          ...(to === "CHECKED_IN" ? { checkedInAt: now } : {}),
          ...(to === "COMPLETED" ? { completedAt: now } : {}),
          ...(to === "CANCELLED" || to === "DECLINED" ? { cancelledAt: now, cancelReason: options.reason?.trim() } : {}),
        },
      });
      await tx.bookingItem.updateMany({
        where: { bookingId },
        data: releases ? { blocksCalendar: false } : to === "CONFIRMED" ? { holdExpiresAt: null } : {},
      });
      if (to === "NO_SHOW") {
        await tx.customer.update({ where: { id: booking.customerId }, data: { noShowCount: { increment: 1 } } });
      }
      await writeAudit(options.actor, {
        action: `booking.${to.toLowerCase()}`,
        entityType: "Booking",
        entityId: bookingId,
        summary: `${booking.ref}: ${STATUS_LABELS[booking.status]} → ${STATUS_LABELS[to]}${options.reason ? ` (${options.reason.trim()})` : ""}`,
      }, tx);
    });
  } catch (error) {
    if (isOverlapError(error)) return { ok: false, error: "Those dates have been taken in the meantime." };
    throw error;
  }
  return { ok: true };
}

// ─── Payments ────────────────────────────────────────────────

export async function recordPayment(
  db: Db,
  bookingId: string,
  payment: { amount: bigint; method: "CASH" | "BANK_TRANSFER" | "EWALLET" | "CARD" | "OTHER"; reference?: string | null; note?: string | null; paidAt: Date },
  options: { actor: Actor; currency: string; locale: string },
): Promise<{ ok: true } | Fail> {
  if (payment.amount <= 0n) return { ok: false, error: "The amount must be more than zero." };
  return db.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!booking) return { ok: false, error: "This booking no longer exists." } as Fail;
    if (booking.status === "DECLINED" || booking.status === "EXPIRED") {
      return { ok: false, error: "Payments can't be recorded on a declined or expired booking." } as Fail;
    }
    const balance = booking.total - (await paidAmount(tx, bookingId));
    if (payment.amount > balance) {
      return { ok: false, error: `That's more than the balance due (${formatMoney(balance, options.currency, options.locale)}).` } as Fail;
    }
    const created = await tx.payment.create({
      data: {
        bookingId,
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference?.trim() || null,
        note: payment.note?.trim() || null,
        paidAt: payment.paidAt,
        recordedById: options.actor?.id ?? null,
        recordedByName: options.actor?.name ?? null,
      },
    });
    await writeAudit(options.actor, {
      action: "payment.record",
      entityType: "Booking",
      entityId: bookingId,
      summary: `${booking.ref}: recorded payment of ${formatMoney(payment.amount, options.currency, options.locale)} (${payment.method.replace("_", " ").toLowerCase()})`,
      after: created,
    }, tx);
    return { ok: true as const };
  });
}

export async function voidPayment(
  db: Db,
  paymentId: string,
  reason: string,
  options: { actor: Actor; currency: string; locale: string },
): Promise<{ ok: true } | Fail> {
  if (!reason.trim()) return { ok: false, error: "Give a reason." };
  const payment = await db.payment.findUnique({ where: { id: paymentId }, include: { booking: true } });
  if (!payment) return { ok: false, error: "This payment no longer exists." };
  if (payment.voidedAt) return { ok: false, error: "This payment was already voided." };
  await db.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: paymentId },
      data: { voidedAt: new Date(), voidReason: reason.trim(), voidedByName: options.actor?.name ?? null },
    });
    await writeAudit(options.actor, {
      action: "payment.void",
      entityType: "Booking",
      entityId: payment.bookingId,
      summary: `${payment.booking.ref}: voided payment of ${formatMoney(payment.amount, options.currency, options.locale)} (${reason.trim()})`,
    }, tx);
  });
  return { ok: true };
}

export async function waiveDeposit(db: Db, bookingId: string, actor: Actor): Promise<{ ok: true } | Fail> {
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return { ok: false, error: "This booking no longer exists." };
  await db.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: bookingId }, data: { depositRequired: 0n, depositDueAt: null } });
    await writeAudit(actor, {
      action: "booking.waiveDeposit",
      entityType: "Booking",
      entityId: bookingId,
      summary: `${booking.ref}: deposit waived`,
    }, tx);
  });
  return { ok: true };
}

// ─── Moving to another unit ──────────────────────────────────

/** Other units of the same type that are free for this booking item's time. */
export async function freeUnitsForMove(db: Db, itemId: string, now = new Date()) {
  const item = await db.bookingItem.findUnique({ where: { id: itemId }, include: { unit: true } });
  if (!item) return [];
  return db.unit.findMany({
    where: {
      unitTypeId: item.unit.unitTypeId,
      id: { not: item.unitId },
      isActive: true,
      archivedAt: null,
      items: { none: overlapWhere(item.startAt, item.blockedUntil, now) },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
  });
}

export async function moveItem(db: Db, itemId: string, unitId: string, actor: Actor): Promise<{ ok: true } | Fail> {
  const item = await db.bookingItem.findUnique({ where: { id: itemId }, include: { unit: true, booking: true } });
  const target = await db.unit.findUnique({ where: { id: unitId } });
  if (!item || !item.booking) return { ok: false, error: "This booking no longer exists." };
  if (!target || target.archivedAt || !target.isActive || target.unitTypeId !== item.unit.unitTypeId) {
    return { ok: false, error: "Choose another unit of the same type." };
  }
  if (!item.blocksCalendar) return { ok: false, error: "This booking no longer holds its dates." };
  try {
    await db.$transaction(async (tx) => {
      await releaseExpiredHolds(tx, new Date(), [unitId]);
      await tx.bookingItem.update({ where: { id: itemId }, data: { unitId } });
      await writeAudit(actor, {
        action: "booking.move",
        entityType: "Booking",
        entityId: item.bookingId,
        summary: `${item.booking!.ref}: moved from ${item.unit.name} to ${target.name}`,
      }, tx);
    });
  } catch (error) {
    if (isOverlapError(error)) return { ok: false, error: `${target.name} was just taken for that time.` };
    throw error;
  }
  return { ok: true };
}

// ─── Date blocks ─────────────────────────────────────────────

export async function createBlock(
  db: Db,
  settings: BookingSettings,
  input: { unitId: string; startDate: LocalDate; endDate: LocalDate; reason: string },
  actor: Actor,
): Promise<{ ok: true } | Fail> {
  if (input.endDate < input.startDate) return { ok: false, error: "The last day can't be before the first day." };
  if (!input.reason.trim()) return { ok: false, error: "Give a reason, e.g. “Repairs” or “Owner staying”." };
  const unit = await db.unit.findUnique({ where: { id: input.unitId } });
  if (!unit || unit.archivedAt) return { ok: false, error: "This unit no longer exists." };

  const startAt = localToInstant(input.startDate, 0, settings.timeZone);
  const endAt = localToInstant(addDays(input.endDate, 1), 0, settings.timeZone);
  try {
    await db.$transaction(async (tx) => {
      await releaseExpiredHolds(tx, new Date(), [input.unitId]);
      const block = await tx.bookingItem.create({
        data: {
          kind: "BLOCK",
          unitId: input.unitId,
          startAt,
          endAt,
          blockedUntil: endAt,
          blockReason: input.reason.trim(),
          createdById: actor?.id ?? null,
        },
      });
      await writeAudit(actor, {
        action: "block.create",
        entityType: "Unit",
        entityId: input.unitId,
        summary: `Blocked ${unit.name} from ${input.startDate} to ${input.endDate}: ${input.reason.trim()}`,
        after: { blockId: block.id },
      }, tx);
    });
  } catch (error) {
    if (isOverlapError(error)) {
      return { ok: false, error: `${unit.name} already has a booking or block during these dates.` };
    }
    throw error;
  }
  return { ok: true };
}

export async function deleteBlock(db: Db, blockId: string, actor: Actor): Promise<{ ok: true } | Fail> {
  const block = await db.bookingItem.findUnique({ where: { id: blockId }, include: { unit: true } });
  if (!block || block.kind !== "BLOCK") return { ok: false, error: "This block no longer exists." };
  await db.$transaction(async (tx) => {
    await tx.bookingItem.delete({ where: { id: blockId } });
    await writeAudit(actor, {
      action: "block.delete",
      entityType: "Unit",
      entityId: block.unitId,
      summary: `Removed a block on ${block.unit.name} (${block.blockReason})`,
    }, tx);
  });
  return { ok: true };
}
