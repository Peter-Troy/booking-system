import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { getCurrentStaff } from "@/lib/dal/staff";
import { exportEverything, toJsonText } from "@/lib/export-all";
import { can } from "@/lib/permissions";
import { getSettingsNow } from "@/lib/settings";
import { todayLocal } from "@/lib/bookings/time";
import { EXPORT_KINDS, exportRows, type ExportKind } from "@/lib/reports/exports";
import { readPeriod } from "@/lib/reports/period";

// Downloads for the owner app:
//   /api/manage/export/bookings|payments|occupancy?from=YYYY-MM-DD&to=YYYY-MM-DD&propertyId=…  (CSV, managers and admins)
//   /api/manage/export/everything                                                         (JSON, admins only)

function download(body: string, filename: string, type: string) {
  return new Response(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request, ctx: RouteContext<"/api/manage/export/[kind]">) {
  const staff = await getCurrentStaff();
  if (!staff) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { kind } = await ctx.params;
  const settings = await getSettingsNow();
  const today = todayLocal(settings.timeZone);

  if (kind === "everything") {
    if (!can(staff, "data.export")) return Response.json({ error: "Only admins can export everything" }, { status: 403 });
    const body = toJsonText(await exportEverything(prisma));
    await writeAudit(staff, { action: "data.export", entityType: "Setting", summary: "Downloaded a full data export" });
    return download(body, `full-export-${today}.json`, "application/json");
  }

  if (!(EXPORT_KINDS as readonly string[]).includes(kind)) return Response.json({ error: "Unknown export" }, { status: 404 });
  if (!can(staff, "report.view")) return Response.json({ error: "Not allowed" }, { status: 403 });

  const url = new URL(request.url);
  const period = readPeriod({ from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined }, today);
  const propertyId = url.searchParams.get("propertyId") || "";
  if (propertyId && !can(staff, "report.view", propertyId)) return Response.json({ error: "Not found" }, { status: 404 });
  const scope = propertyId ? [propertyId] : staff.role === "admin" ? "all" : staff.propertyIds;

  const rows = await exportRows(kind as ExportKind, prisma, scope, period, settings);
  return download(toCsv(rows), `${kind}-${period.from}-to-${period.to}.csv`, "text/csv");
}
