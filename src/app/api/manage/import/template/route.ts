import { prisma } from "@/lib/db";
import { toCsv, type CsvCell } from "@/lib/csv";
import { getCurrentStaff } from "@/lib/dal/staff";
import { can } from "@/lib/permissions";
import { getSettingsNow } from "@/lib/settings";
import { addDays, todayLocal } from "@/lib/bookings/time";
import { IMPORT_FIELDS, TEMPLATE_HEADERS, type ImportField } from "@/lib/import/parse";

// A ready-to-fill import template, with example rows that use the business's own properties and units.
export async function GET() {
  const staff = await getCurrentStaff();
  if (!staff) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (!can(staff, "data.import")) return Response.json({ error: "Not allowed" }, { status: 403 });

  const settings = await getSettingsNow();
  const today = todayLocal(settings.timeZone);
  const types = await prisma.unitType.findMany({
    where: { archivedAt: null, property: { archivedAt: null, ...(staff.role === "admin" ? {} : { id: { in: staff.propertyIds } }) } },
    include: { property: { select: { name: true } }, units: { where: { archivedAt: null }, orderBy: { sortOrder: "asc" }, take: 1 } },
    orderBy: [{ property: { name: "asc" } }, { sortOrder: "asc" }],
  });
  const withUnits = types.filter((t) => t.units.length);
  const byNight = withUnits.find((t) => t.bookingMode === "NIGHT");
  const byHour = withUnits.find((t) => t.bookingMode === "HOUR");
  const byDay = withUnits.find((t) => t.bookingMode === "DAY");

  const example = (values: Partial<Record<ImportField, string>>): CsvCell[] => IMPORT_FIELDS.map((f) => values[f] ?? "");
  const rows: CsvCell[][] = [IMPORT_FIELDS.map((f) => TEMPLATE_HEADERS[f])];
  if (byNight) {
    rows.push(example({
      property: byNight.property.name, unitType: byNight.name, unit: byNight.units[0].name,
      startDate: addDays(today, 14), endDate: addDays(today, 16),
      guestName: "Example: Maria Santos", phone: "0917 123 4567", email: "maria@example.com", guests: "2",
      status: "Confirmed", source: "Phone", total: "", paid: "1000", paidOn: today, paymentMethod: "Bank transfer", notes: "Delete these example rows",
    }));
  }
  if (byDay) {
    rows.push(example({
      property: byDay.property.name, unitType: byDay.name, unit: byDay.units[0].name,
      startDate: addDays(today, 20), endDate: addDays(today, 20),
      guestName: "Example: Jun Reyes", phone: "0918 765 4321", guests: "6", source: "Walk-in",
    }));
  }
  if (byHour) {
    rows.push(example({
      property: byHour.property.name, unitType: byHour.name, unit: byHour.units[0].name,
      startDate: addDays(today, 30), startTime: "16:00", endTime: "22:00",
      guestName: "Example: Cruz family", phone: "0920 555 0101", guests: "80", total: "25000", eventType: "Wedding",
    }));
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="booking-import-template.csv"',
      "Cache-Control": "no-store",
    },
  });
}
