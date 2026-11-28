"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { after } from "next/server";
import { notifyGuest, safely } from "@/lib/notify";
import { declineAndBlock, extendHold } from "@/lib/bookings/online";
import { isLocalDate } from "@/lib/bookings/time";
import { parseTimeOfDay } from "@/lib/time";
import { prisma } from "@/lib/db";
import { staffWithPermission, getCurrentStaff, type CurrentStaff } from "@/lib/dal/staff";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { currencyDecimals, formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { localToInstant } from "@/lib/bookings/time";
import {
  changeStatus,
  createBooking,
  moveItem,
  prepareBooking,
  recordPayment,
  searchAvailability,
  voidPayment,
  waiveDeposit,
  type BookingSettings,
  type CreateBookingInput,
} from "@/lib/bookings/service";
import { BOOKING_STATUSES, type BookingStatusValue } from "@/lib/bookings/status";
import { bookingDetailsSchema, paymentSchema, searchSchema, toRangeRequest } from "@/lib/validation/booking";
import { ADD_ON_PRICING_LABELS } from "@/lib/validation/property";

const NO_PERMISSION = "You don't have permission to do this at this property.";

async function bookingSettings(): Promise<BookingSettings & { setting: Awaited<ReturnType<typeof getSettings>> }> {
  const s = await getSettings();
  return {
    setting: s,
    timeZone: s.timeZone,
    currency: s.currency,
    locale: s.locale,
    weekendNights: s.weekendNights,
    weekendDays: s.weekendDays,
    holdHours: s.holdHours,
  };
}

// ─── Search ──────────────────────────────────────────────────

export type SearchResultView = {
  propertyId: string;
  propertyName: string;
  unitTypeId: string;
  unitTypeName: string;
  label: string;
  baseCapacity: number;
  maxCapacity: number;
  freeUnits: { id: string; name: string }[];
  price: string | null;
  priceLines: { label: string; amount: string }[];
  problems: string[];
  error?: string;
  addOns: { id: string; name: string; price: string; pricing: string }[];
};

export type SearchState = FormState & {
  query?: Record<string, string>;
  results?: SearchResultView[];
};

export async function searchAction(_prev: SearchState, formData: FormData): Promise<SearchState> {
  const values = formValues(formData);
  const staff = await getCurrentStaff();
  if (!staff) return errorState("Please sign in again.", values);

  const parsed = searchSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const visible = staff.role === "admin" ? "all" : staff.propertyIds;
  const chosen = values.propertyId && values.propertyId !== "all" ? values.propertyId : null;
  if (chosen && visible !== "all" && !visible.includes(chosen)) return errorState(NO_PERMISSION, values);
  const propertyIds = chosen ? [chosen] : visible;

  const settings = await bookingSettings();
  const format = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const results = await searchAvailability(prisma, settings, propertyIds, toRangeRequest(parsed.data), parsed.data.guests);

  const addOns = await prisma.addOn.findMany({
    where: { isActive: true, propertyId: { in: [...new Set(results.map((r) => r.property.id))] } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return {
    status: "success",
    values,
    query: values,
    results: results.map((r) => ({
      propertyId: r.property.id,
      propertyName: r.property.name,
      unitTypeId: r.unitType.id,
      unitTypeName: r.unitType.name,
      label: r.unitType.label,
      baseCapacity: r.unitType.baseCapacity,
      maxCapacity: r.unitType.maxCapacity,
      freeUnits: r.freeUnits,
      price: r.quote ? format(r.quote.total) : null,
      priceLines: r.quote?.lines.map((l) => ({ label: l.label, amount: format(l.amount) })) ?? [],
      problems: r.problems.map((p) => p.message),
      error: r.error,
      addOns: addOns
        .filter((a) => a.propertyId === r.property.id)
        .map((a) => ({ id: a.id, name: a.name, price: format(a.price), pricing: ADD_ON_PRICING_LABELS[a.pricing].toLowerCase() })),
    })),
  };
}

// ─── Preview & create ────────────────────────────────────────

/** Reads the search, chosen units, guest details and extras from the booking form. */
async function readBookingForm(formData: FormData, staff: CurrentStaff) {
  const values = formValues(formData);
  const settings = await bookingSettings();
  const search = searchSchema.safeParse(values);
  if (!search.success) return { error: validationErrorState(search.error, values) };

  const details = bookingDetailsSchema(currencyDecimals(settings.currency), settings.timeZone).safeParse(values);
  if (!details.success) return { error: validationErrorState(details.error, values) };

  const propertyId = values.propertyIdForBooking ?? "";
  const permitted = await staffWithPermission("booking.manage", propertyId);
  if (!permitted || permitted.id !== staff.id) return { error: errorState(NO_PERMISSION, values) };

  const unitIds = formData.getAll("unitIds").map(String).filter(Boolean);
  const addOns = Object.entries(values)
    .filter(([key, qty]) => key.startsWith("addon_") && Number(qty) > 0)
    .map(([key, qty]) => ({ addOnId: key.slice("addon_".length), quantity: Number(qty) }));

  const d = details.data;
  const input: CreateBookingInput = {
    propertyId,
    unitIds,
    request: toRangeRequest(search.data),
    guests: search.data.guests,
    customer: d.customerId
      ? { id: d.customerId }
      : { name: d.customerName, phone: d.customerPhone, email: d.customerEmail },
    source: d.source,
    status: d.status,
    holdUntil: d.holdUntil,
    notes: d.notes,
    eventType: d.eventType,
    addOns,
    discount: d.discount,
    discountReason: d.discountReason,
    ignoreRules: d.ignoreRules,
  };
  return { input, settings, values };
}

export type PreviewState = FormState & {
  preview?: {
    lines: { label: string; amount: string }[];
    subtotal: string;
    discount: string | null;
    fees: { label: string; amount: string; inclusive: boolean }[];
    total: string;
    deposit: string | null;
    problems: string[];
  };
};

export async function previewBookingAction(_prev: PreviewState, formData: FormData): Promise<PreviewState> {
  const staff = await getCurrentStaff();
  if (!staff) return errorState("Please sign in again.");
  const form = await readBookingForm(formData, staff);
  if ("error" in form) return form.error as PreviewState;

  const result = await prepareBooking(prisma, form.settings, { ...form.input, ignoreRules: true });
  if (!result.ok) return errorState(result.error, form.values);
  const p = result.prepared;
  const format = (a: bigint) => formatMoney(a, form.settings.currency, form.settings.locale);
  return {
    status: "idle",
    values: form.values,
    preview: {
      lines: p.breakdown.lines.map((l) => ({ label: l.label, amount: format(BigInt(l.amount)) })),
      subtotal: format(p.subtotal),
      discount: p.discount > 0n ? format(p.discount) : null,
      fees: p.breakdown.fees.map((f) => ({ label: f.label, amount: format(BigInt(f.amount)), inclusive: f.inclusive })),
      total: format(p.total),
      deposit: p.depositRequired > 0n ? format(p.depositRequired) : null,
      problems: p.problems.map((x) => x.message),
    },
  };
}

export async function createBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await getCurrentStaff();
  if (!staff) return errorState("Please sign in again.");
  const form = await readBookingForm(formData, staff);
  if ("error" in form) return form.error as FormState;

  const result = await createBooking(prisma, form.settings, form.input, staff);
  if (!result.ok) return errorState(result.error, form.values);
  const bookingId = result.booking.id;
  after(() => safely(() => notifyGuest(bookingId), "guest email"));
  redirect(`/manage/bookings/${result.booking.id}?created=1`);
}

// ─── Changes to an existing booking ──────────────────────────

/** The booking's property, checked against what this person may do. */
async function staffForBooking(bookingId: string, permission: "booking.manage" | "payment.void" = "booking.manage") {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, propertyId: true } });
  if (!booking) return null;
  return staffWithPermission(permission, booking.propertyId);
}

export async function changeStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const to = String(formData.get("to") ?? "") as BookingStatusValue;
  if (!BOOKING_STATUSES.includes(to)) return errorState("Unknown status.");
  const staff = await staffForBooking(bookingId);
  if (!staff) return errorState(NO_PERMISSION);

  const settings = await getSettings();
  const result = await changeStatus(prisma, bookingId, to, {
    actor: staff,
    reason: String(formData.get("reason") ?? "") || null,
    currency: settings.currency,
    locale: settings.locale,
  });
  if (!result.ok) return errorState(result.error);
  after(() => safely(() => notifyGuest(bookingId), "guest email"));
  refresh();
  return successState("Booking updated.");
}

export async function extendHoldAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const staff = await staffForBooking(bookingId);
  if (!staff) return errorState(NO_PERMISSION);
  const settings = await getSettings();
  const date = String(formData.get("holdDate") ?? "");
  const minutes = parseTimeOfDay(String(formData.get("holdTime") ?? "") || "18:00");
  if (!isLocalDate(date) || minutes === null) return errorState("Enter when the hold should end.");
  const result = await extendHold(prisma, bookingId, localToInstant(date, minutes, settings.timeZone), staff);
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("Hold extended.");
}

export async function declineAndBlockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const staff = await staffForBooking(bookingId);
  if (!staff) return errorState(NO_PERMISSION);
  const settings = await getSettings();
  const result = await declineAndBlock(prisma, bookingId, {
    actor: staff,
    reason: String(formData.get("reason") ?? "").trim(),
    currency: settings.currency,
    locale: settings.locale,
  });
  if (!result.ok) return errorState(result.error);
  after(() => safely(() => notifyGuest(bookingId), "guest email"));
  refresh();
  return successState("Request declined and sender blocked.");
}

export async function recordPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const staff = await staffForBooking(values.bookingId ?? "");
  if (!staff) return errorState(NO_PERMISSION, values);

  const settings = await getSettings();
  const parsed = paymentSchema(currencyDecimals(settings.currency)).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const result = await recordPayment(
    prisma,
    values.bookingId,
    {
      amount: parsed.data.amount,
      method: parsed.data.method,
      reference: parsed.data.reference,
      note: parsed.data.note,
      paidAt: localToInstant(parsed.data.paidOn, 12 * 60, settings.timeZone),
    },
    { actor: staff, currency: settings.currency, locale: settings.locale },
  );
  if (!result.ok) return errorState(result.error, values);
  refresh();
  return successState("Payment recorded.");
}

export async function voidPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const payment = await prisma.payment.findUnique({ where: { id: String(formData.get("paymentId") ?? "") } });
  const staff = payment ? await staffForBooking(payment.bookingId, "payment.void") : null;
  if (!payment || !staff) return errorState("Only managers and admins can void payments.");

  const settings = await getSettings();
  const result = await voidPayment(prisma, payment.id, String(formData.get("reason") ?? ""), {
    actor: staff,
    currency: settings.currency,
    locale: settings.locale,
  });
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("Payment voided.");
}

export async function waiveDepositAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const staff = await staffForBooking(bookingId, "payment.void");
  if (!staff) return errorState("Only managers and admins can waive a deposit.");
  const result = await waiveDeposit(prisma, bookingId, staff);
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("Deposit waived.");
}

export async function moveItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const itemId = String(formData.get("itemId") ?? "");
  const item = await prisma.bookingItem.findUnique({ where: { id: itemId }, select: { bookingId: true } });
  const staff = item?.bookingId ? await staffForBooking(item.bookingId) : null;
  if (!staff) return errorState(NO_PERMISSION);

  const result = await moveItem(prisma, itemId, String(formData.get("unitId") ?? ""), staff);
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("Moved.");
}

// ─── Customer lookup ─────────────────────────────────────────

export type CustomerMatch = { id: string; name: string; phone: string; email: string | null; noShowCount: number; blocked: boolean; bookings: number };

/** Finds existing guests by phone, name or email, for staff taking a booking. */
export async function findCustomers(query: string): Promise<CustomerMatch[]> {
  const staff = await getCurrentStaff();
  const q = query.trim();
  if (!staff || q.length < 2) return [];
  const digits = q.replace(/\D/g, "");
  const rows = await prisma.customer.findMany({
    where: {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
        ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 8,
    include: { _count: { select: { bookings: true } } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    noShowCount: c.noShowCount,
    blocked: c.blocked,
    bookings: c._count.bookings,
  }));
}
