import type { PaymentMethod, PrismaClient } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { formatPeriod } from "@/lib/bookings/format";
import { changeStatus, createBooking, prepareBooking, recordPayment, type BookingSettings, type CreateBookingInput } from "@/lib/bookings/service";
import { localToInstant, todayLocal, type LocalDate, type RangeRequest } from "@/lib/bookings/time";
import { currencyDecimals, formatMoney, parseMoney } from "@/lib/money";
import type { Actor } from "@/lib/permissions";
import {
  cleanCellText,
  cleanMoneyText,
  dateOrderFor,
  headerKey,
  isAmbiguousDate,
  mapHeaders,
  parseCsv,
  parseImportDate,
  parseImportTime,
  TEMPLATE_HEADERS,
  type ImportField,
} from "./parse";

// Importing existing bookings (from a notebook or another system) from a spreadsheet.
// Two steps: checkImport shows what would happen without saving; runImport checks again and saves.
// Every row goes through the normal booking code, so the no-double-booking rule always applies,
// and importing the same file twice can't create duplicates (the second copy clashes with the first).

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_CHARS = 1_000_000;
const REQUIRED: ImportField[] = ["property", "unit", "startDate", "guestName", "phone"];

type Staff = Actor & { name: string };

type RowPlan = {
  input: CreateBookingInput;
  checkIn: boolean;
  paid: bigint | null;
  paidAt: Date;
  method: PaymentMethod;
};

export type CheckedRow = {
  line: number;
  property: string;
  unit: string;
  when: string;
  guest: string;
  total: string;
  paid: string;
  status: string;
  errors: string[];
  warnings: string[];
  plan?: RowPlan;
};

export type ImportCheck = { ok: false; error: string } | { ok: true; rows: CheckedRow[]; unknownColumns: string[] };

const METHODS: Record<string, PaymentMethod> = {
  cash: "CASH",
  banktransfer: "BANK_TRANSFER", bank: "BANK_TRANSFER", transfer: "BANK_TRANSFER", deposit: "BANK_TRANSFER",
  ewallet: "EWALLET", gcash: "EWALLET", maya: "EWALLET", paymaya: "EWALLET", paypal: "EWALLET",
  card: "CARD", creditcard: "CARD", debitcard: "CARD",
  other: "OTHER", cheque: "OTHER", check: "OTHER",
};

export async function checkImport(db: PrismaClient, staff: Staff, settings: BookingSettings, text: string, now = new Date()): Promise<ImportCheck> {
  if (text.length > MAX_IMPORT_CHARS) return { ok: false, error: "The file is too big. Split it into smaller files (up to 1,000 rows each)." };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: "The file has no rows below the column titles." };
  const [header, ...body] = table;
  if (body.length > MAX_IMPORT_ROWS) return { ok: false, error: `The file has ${body.length} rows. Split it into files of up to ${MAX_IMPORT_ROWS} rows.` };

  const { columns, unknown, duplicate } = mapHeaders(header.cells);
  if (duplicate.length) return { ok: false, error: `These columns mean the same thing as another column: ${duplicate.join(", ")}. Keep only one.` };
  const missing = REQUIRED.filter((f) => columns[f] === undefined);
  if (missing.length) {
    return { ok: false, error: `Missing columns: ${missing.map((f) => TEMPLATE_HEADERS[f]).join(", ")}. Download the template to see the expected columns.` };
  }

  const properties = await db.property.findMany({
    where: { archivedAt: null, ...(staff.role === "admin" ? {} : { id: { in: staff.propertyIds } }) },
    include: { unitTypes: { where: { archivedAt: null }, include: { units: { where: { archivedAt: null } } } } },
  });
  const propertiesCalled = (text: string) => {
    const key = text.toLowerCase();
    const bySlug = properties.filter((p) => p.slug.toLowerCase() === key);
    return bySlug.length ? bySlug : properties.filter((p) => p.name.toLowerCase() === key);
  };

  const order = dateOrderFor(settings.locale);
  const decimals = currencyDecimals(settings.currency);
  const today = todayLocal(settings.timeZone, now);
  const longDate = (day: LocalDate) => new Intl.DateTimeFormat(settings.locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const taken = new Map<string, { startAt: Date; until: Date; line: number }[]>();
  const rows: CheckedRow[] = [];

  for (const { line, cells } of body) {
    const cell = (f: ImportField) => (columns[f] === undefined ? "" : cleanCellText(cells[columns[f]!] ?? ""));
    const errors: string[] = [];
    const warnings: string[] = [];
    const row: CheckedRow = {
      line,
      property: cell("property"),
      unit: [cell("unitType"), cell("unit")].filter(Boolean).join(" · "),
      when: [cell("startDate"), cell("endDate")].filter(Boolean).join(" → "),
      guest: cell("guestName"),
      total: cell("total") || "—",
      paid: cell("paid") || "—",
      status: "Confirmed",
      errors,
      warnings,
    };
    rows.push(row);

    // Where
    const matches = cell("property") ? propertiesCalled(cell("property")) : [];
    const property = matches.length === 1 ? matches[0] : undefined;
    if (!cell("property")) errors.push("Property is empty.");
    else if (matches.length > 1) errors.push(`Several properties are called “${cell("property")}”. Write the short name from the web address instead: ${matches.map((p) => p.slug).join(" or ")}.`);
    else if (!property) errors.push(`No property called “${cell("property")}”${staff.role === "admin" ? "" : " among the ones you manage"}.`);
    let found: { unit: { id: string; name: string }; type: (typeof properties)[number]["unitTypes"][number] } | null = null;
    if (property) {
      const typeName = cell("unitType").toLowerCase();
      const unitName = cell("unit").toLowerCase();
      const candidates = property.unitTypes
        .filter((t) => !typeName || t.name.toLowerCase() === typeName)
        .flatMap((t) => t.units.filter((u) => u.name.toLowerCase() === unitName).map((u) => ({ unit: u, type: t })));
      if (!unitName) errors.push("Unit is empty.");
      else if (typeName && !property.unitTypes.some((t) => t.name.toLowerCase() === typeName)) errors.push(`No unit type “${cell("unitType")}” at ${property.name}.`);
      else if (candidates.length === 0) errors.push(`No unit “${cell("unit")}” at ${property.name}.`);
      else if (candidates.length > 1) errors.push(`Several units at ${property.name} are called “${cell("unit")}”. Fill in the Unit type column.`);
      else {
        found = candidates[0];
        row.unit = `${found.type.name} · ${found.unit.name}`;
      }
    }

    // Who
    const name = cell("guestName");
    const phone = cell("phone");
    const email = cell("email");
    if (!name) errors.push("Guest name is empty.");
    else if (/^example\b/i.test(name)) errors.push("This is an example row from the template. Delete it.");
    if (/^\d([.,]\d+)?E\+?\d+$/i.test(phone)) errors.push(`The spreadsheet shortened the phone number to “${phone}”. Format that column as text and type the number again.`);
    else if (phone.replace(/\D/g, "").length < 5) errors.push("Phone needs at least 5 digits.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(`“${email}” doesn't look like an email address.`);

    const statusKey = headerKey(cell("status"));
    const checkIn = ["checkedin", "inhouse", "arrived"].includes(statusKey);
    if (!checkIn && !["", "confirmed"].includes(statusKey)) errors.push("Status must be “Confirmed” or “Checked in” (or empty).");
    row.status = checkIn ? "Checked in" : "Confirmed";

    const sourceKey = headerKey(cell("source"));
    const source = sourceKey === "walkin" ? "WALK_IN" : "PHONE";
    if (!["", "phone", "call", "walkin"].includes(sourceKey)) errors.push("Source must be “Phone” or “Walk-in” (or empty).");

    let guests = found?.type.baseCapacity ?? 1;
    if (cell("guests")) {
      guests = Number(cell("guests"));
      if (!Number.isInteger(guests) || guests < 1 || guests > 10_000) errors.push(`Guests “${cell("guests")}” must be a whole number.`);
    }

    // Money
    const amount = (field: "total" | "paid") => {
      if (!cell(field)) return null;
      const value = parseMoney(cleanMoneyText(cell(field)), decimals);
      if (value === null) errors.push(`${TEMPLATE_HEADERS[field]} “${cell(field)}” isn't an amount. Write it like 1500 or 1500.50.`);
      return value;
    };
    const total = amount("total");
    const paid = amount("paid");
    let paidAt = now;
    if (cell("paidOn")) {
      const day = parseImportDate(cell("paidOn"), order);
      if (!day) errors.push(`Paid on “${cell("paidOn")}” isn't a date. Write it like 2026-12-20.`);
      else if (day > today) errors.push(`Paid on is in the future (${longDate(day)}).`);
      else paidAt = localToInstant(day, 12 * 60, settings.timeZone);
    }
    const methodKey = headerKey(cell("paymentMethod"));
    const method = methodKey ? METHODS[methodKey] : "CASH";
    if (!method) errors.push(`Payment method “${cell("paymentMethod")}” isn't known. Use Cash, Bank transfer, E-wallet, Card or Other.`);

    // When
    const dateOf = (field: "startDate" | "endDate") => {
      if (!cell(field)) return null;
      const day = parseImportDate(cell(field), order);
      if (!day) errors.push(`${TEMPLATE_HEADERS[field]} “${cell(field)}” isn't a date. Write it like 2026-12-20.`);
      else if (isAmbiguousDate(cell(field))) warnings.push(`${TEMPLATE_HEADERS[field]} ${cell(field)} was read as ${longDate(day)}.`);
      return day;
    };
    const start = dateOf("startDate");
    const end = dateOf("endDate");
    if (!cell("startDate")) errors.push("Start date is empty.");
    let request: RangeRequest | null = null;
    if (found && start) {
      const mode = found.type.bookingMode;
      if (mode === "NIGHT") {
        if (!cell("endDate")) errors.push("End date (check-out) is empty.");
        else if (end) request = { mode, checkIn: start, checkOut: end };
      } else if (mode === "DAY") {
        if (!cell("endDate") || end) request = { mode, startDate: start, endDate: end ?? start };
      } else {
        const from = parseImportTime(cell("startTime"));
        const to = parseImportTime(cell("endTime"));
        if (from === null) errors.push(`${found.type.name} is booked by the hour: fill in Start time, like 14:00.`);
        if (to === null) errors.push(`${found.type.name} is booked by the hour: fill in End time, like 22:00.`);
        if (from !== null && to !== null) request = { mode, date: start, startMinutes: from, endMinutes: to };
      }
    }

    if (errors.length || !found || !property || !request) continue;

    const input: CreateBookingInput = {
      propertyId: property.id,
      unitIds: [found.unit.id],
      request,
      guests,
      customer: { name, phone, email: email || null },
      source,
      status: "CONFIRMED",
      notes: cell("notes") || null,
      eventType: cell("eventType") || null,
      ignoreRules: true,
      imported: { agreedTotal: total },
    };
    const prepared = await prepareBooking(db, settings, input, now);
    if (!prepared.ok) {
      errors.push(prepared.error);
      continue;
    }
    const p = prepared.prepared;
    row.when = formatPeriod(p.range.startAt, p.range.endAt, settings.timeZone, settings.locale);
    if (p.range.endAt <= now) errors.push("This booking is already over. Only current and future bookings can be imported.");
    if (checkIn && p.range.startAt > now) errors.push("“Checked in” is only for guests who have already arrived.");
    for (const problem of p.problems.filter((x) => x.rule !== "past")) warnings.push(`Outside the booking rules: ${problem.message}`);
    const finalTotal = total ?? p.total;
    if (total !== null && total !== p.total) warnings.push(`Uses the agreed price ${money(total)} (today's price would be ${money(p.total)}).`);
    row.total = money(finalTotal);
    row.paid = paid ? money(paid) : "—";
    if (paid !== null && paid > finalTotal) errors.push("Paid is more than the total.");

    const clash = (taken.get(found.unit.id) ?? []).find((r) => r.startAt < p.blockedUntil && r.until > p.range.startAt);
    if (clash) errors.push(`Clashes with row ${clash.line}: same unit at an overlapping time.`);
    const existing = await db.bookingItem.findFirst({
      where: {
        unitId: found.unit.id,
        blocksCalendar: true,
        startAt: { lt: p.blockedUntil },
        blockedUntil: { gt: p.range.startAt },
        OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
      },
      include: { booking: { select: { ref: true } } },
    });
    if (existing) {
      errors.push(
        existing.booking
          ? `${found.unit.name} already has booking ${existing.booking.ref} at that time (already imported?).`
          : `${found.unit.name} is blocked at that time (${existing.blockReason ?? "date block"}).`,
      );
    }
    if (errors.length) continue;

    taken.set(found.unit.id, [...(taken.get(found.unit.id) ?? []), { startAt: p.range.startAt, until: p.blockedUntil, line }]);
    row.plan = { input, checkIn, paid, paidAt, method };
  }

  return { ok: true, rows, unknownColumns: unknown };
}

export type ImportResult =
  | { ok: false; error: string }
  | { ok: true; imported: { line: number; id: string; ref: string }[]; failed: { line: number; error: string }[]; skipped: number };

/** Checks the file again (things may have changed since the preview) and saves every row without problems. */
export async function runImport(db: PrismaClient, staff: Staff, settings: BookingSettings, text: string, now = new Date()): Promise<ImportResult> {
  const check = await checkImport(db, staff, settings, text, now);
  if (!check.ok) return check;
  const options = { actor: staff, currency: settings.currency, locale: settings.locale };
  const imported: { line: number; id: string; ref: string }[] = [];
  const failed: { line: number; error: string }[] = [];
  let skipped = 0;

  for (const row of check.rows) {
    const plan = row.plan;
    if (!plan) {
      skipped++;
      continue;
    }
    let saved: { id: string; ref: string } | null = null;
    try {
      const created = await createBooking(db, settings, plan.input, staff, now);
      if (!created.ok) {
        failed.push({ line: row.line, error: created.error });
        continue;
      }
      saved = created.booking;
      imported.push({ line: row.line, ...saved });
      if (plan.paid) {
        const result = await recordPayment(db, saved.id, { amount: plan.paid, method: plan.method, note: "Paid before the booking was imported", paidAt: plan.paidAt }, options);
        if (!result.ok) failed.push({ line: row.line, error: `${saved.ref} was imported, but not its payment: ${result.error} Add the payment on the booking.` });
      }
      if (plan.checkIn) {
        const result = await changeStatus(db, saved.id, "CHECKED_IN", { ...options, now });
        if (!result.ok) failed.push({ line: row.line, error: `${saved.ref} was imported, but not checked in: ${result.error}` });
      }
    } catch (error) {
      // One bad row must not stop the rest, or hide which rows were already saved.
      console.error(`[import] row ${row.line} failed`, error);
      failed.push({
        line: row.line,
        error: saved
          ? `${saved.ref} was imported, but something went wrong after that. Open it and check its payment and status.`
          : "This row couldn't be saved. Check its values and try again.",
      });
    }
  }

  if (imported.length) {
    const refs = imported.slice(0, 20).map((i) => i.ref).join(", ") + (imported.length > 20 ? ", …" : "");
    await writeAudit(staff, {
      action: "booking.import",
      entityType: "Booking",
      summary: `Imported ${imported.length} booking${imported.length === 1 ? "" : "s"} from a spreadsheet (${refs})`,
    });
  }
  return { ok: true, imported, failed, skipped };
}
