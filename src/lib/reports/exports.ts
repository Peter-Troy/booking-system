import type { PrismaClient } from "@/generated/prisma/client";
import { instantToLocal } from "@/lib/bookings/time";
import { STATUS_LABELS } from "@/lib/bookings/status";
import type { CsvCell } from "@/lib/csv";
import { currencyDecimals, moneyToInput } from "@/lib/money";
import { timeToInput } from "@/lib/time";
import type { Period } from "./period";
import { bookingScopeWhere, buildReport, periodInstants, type ReportScope } from "./report";

type ExportSettings = { timeZone: string; currency: string };

export const EXPORT_KINDS = ["bookings", "payments", "occupancy"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

const SOURCE_LABELS = { PHONE: "Phone", WALK_IN: "Walk-in", ONLINE: "Online" } as const;
const METHOD_LABELS = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", EWALLET: "E-wallet", CARD: "Card", OTHER: "Other" } as const;

/** "2026-12-20 14:00" in the business's time zone. */
export function localStamp(date: Date | null | undefined, timeZone: string): string {
  if (!date) return "";
  const { date: day, minutes } = instantToLocal(date, timeZone);
  return `${day} ${timeToInput(minutes)}`;
}

function moneyText(currency: string) {
  const decimals = currencyDecimals(currency);
  return (amount: bigint) => moneyToInput(amount, decimals);
}

/** One row per booking whose stay starts in the period. */
export async function bookingRows(db: PrismaClient, scope: ReportScope, period: Period, s: ExportSettings): Promise<CsvCell[][]> {
  const { fromAt, toAt } = periodInstants(period, s.timeZone);
  const money = moneyText(s.currency);
  const bookings = await db.booking.findMany({
    where: { ...bookingScopeWhere(scope), items: { some: { startAt: { gte: fromAt, lt: toAt } } } },
    include: {
      property: { select: { name: true } },
      customer: { select: { name: true, phone: true, email: true } },
      items: { orderBy: { startAt: "asc" }, include: { unit: { include: { unitType: { select: { name: true } } } } } },
      payments: { where: { voidedAt: null }, select: { amount: true } },
    },
  });
  bookings.sort((a, b) => (a.items[0]?.startAt.getTime() ?? 0) - (b.items[0]?.startAt.getTime() ?? 0));

  const header = [
    "Reference", "Property", "Status", "Source", "Start", "End", "Units", "Unit types", "Guests", "Event type",
    "Guest name", "Phone", "Email", `Subtotal (${s.currency})`, "Discount", "Tax & charges", "Total", "Paid", "Balance",
    "Created", "Created by",
  ];
  return [
    header,
    ...bookings.map((b) => {
      const paid = b.payments.reduce((sum, p) => sum + p.amount, 0n);
      return [
        b.ref,
        b.property.name,
        STATUS_LABELS[b.status],
        SOURCE_LABELS[b.source],
        localStamp(b.items[0]?.startAt, s.timeZone),
        localStamp(b.items[0]?.endAt, s.timeZone),
        b.items.map((i) => i.unit.name).join(", "),
        [...new Set(b.items.map((i) => i.unit.unitType.name))].join(", "),
        b.guests,
        b.eventType,
        b.customer.name,
        b.customer.phone,
        b.customer.email,
        money(b.subtotal),
        money(b.discount),
        money(b.feesTotal),
        money(b.total),
        money(paid),
        money(b.total - paid),
        localStamp(b.createdAt, s.timeZone),
        b.createdByName ?? (b.source === "ONLINE" ? "Website" : ""),
      ];
    }),
  ];
}

/** Every payment dated in the period, including voided ones (marked as such). */
export async function paymentRows(db: PrismaClient, scope: ReportScope, period: Period, s: ExportSettings): Promise<CsvCell[][]> {
  const { fromAt, toAt } = periodInstants(period, s.timeZone);
  const money = moneyText(s.currency);
  const payments = await db.payment.findMany({
    where: { paidAt: { gte: fromAt, lt: toAt }, booking: bookingScopeWhere(scope) },
    include: { booking: { select: { ref: true, property: { select: { name: true } }, customer: { select: { name: true } } } } },
    orderBy: { paidAt: "asc" },
  });
  return [
    ["Paid on", "Booking", "Property", "Guest", `Amount (${s.currency})`, "Method", "Reference", "Note", "Recorded by", "Voided", "Void reason"],
    ...payments.map((p) => [
      localStamp(p.paidAt, s.timeZone),
      p.booking.ref,
      p.booking.property.name,
      p.booking.customer.name,
      money(p.amount),
      METHOD_LABELS[p.method],
      p.reference,
      p.note,
      p.recordedByName,
      p.voidedAt ? "Yes" : "No",
      p.voidReason,
    ]),
  ];
}

const MEASURE = { NIGHT: "Nights", DAY: "Days", HOUR: "Hours" } as const;

export async function occupancyRows(db: PrismaClient, scope: ReportScope, period: Period, s: ExportSettings): Promise<CsvCell[][]> {
  const report = await buildReport(db, scope, period, s.timeZone);
  const round = (n: number | null) => (n === null ? "" : Number.isInteger(n) ? n : n.toFixed(1));
  return [
    ["Property", "Unit type", "Counted in", "Units", "Available", "Booked", "Waiting for confirmation", "Blocked", "Occupancy %"],
    ...report.occupancy.map((r) => [
      r.propertyName,
      r.unitTypeName,
      MEASURE[r.mode],
      r.units,
      round(r.capacity),
      round(r.sold),
      round(r.pending),
      round(r.blocked),
      r.rate === null ? "" : (r.rate * 100).toFixed(1),
    ]),
  ];
}

export async function exportRows(kind: ExportKind, db: PrismaClient, scope: ReportScope, period: Period, s: ExportSettings) {
  if (kind === "bookings") return bookingRows(db, scope, period, s);
  if (kind === "payments") return paymentRows(db, scope, period, s);
  return occupancyRows(db, scope, period, s);
}
