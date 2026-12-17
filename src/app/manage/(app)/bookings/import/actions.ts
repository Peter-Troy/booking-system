"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { staffWithPermission } from "@/lib/dal/staff";
import { checkImport, MAX_IMPORT_CHARS, runImport, type CheckedRow } from "@/lib/import/bookings";
import { decodeCsv } from "@/lib/import/parse";
import { getSettings } from "@/lib/settings";

export type PreviewRow = Omit<CheckedRow, "plan"> & { ready: boolean };

export type ImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "preview"; text: string; fileName: string; rows: PreviewRow[]; ready: number; unknownColumns: string[] }
  | { status: "done"; imported: { line: number; id: string; ref: string }[]; failed: { line: number; error: string }[]; skipped: number };

const error = (message: string): ImportState => ({ status: "error", message });

/** One action for the whole import: "preview" reads the uploaded file, "import" saves it, "reset" starts over. */
export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const intent = formData.get("intent");
  if (intent === "reset") return { status: "idle" };

  const staff = await staffWithPermission("data.import");
  if (!staff) return error("Only managers and admins can import bookings.");
  const settings = await getSettings();

  if (intent === "import") {
    const text = String(formData.get("csv") ?? "");
    const result = await runImport(prisma, staff, settings, text);
    if (!result.ok) return error(result.error);
    refresh();
    return { status: "done", imported: result.imported, failed: result.failed, skipped: result.skipped };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return error("Choose a CSV file first.");
  if (file.size > MAX_IMPORT_CHARS * 2) return error("The file is too big. Split it into smaller files (up to 1,000 rows each).");
  if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) {
    return error("This is a spreadsheet file, not CSV. In Excel or Google Sheets choose File → Save as / Download → CSV, then upload that.");
  }
  const text = decodeCsv(new Uint8Array(await file.arrayBuffer()));
  const check = await checkImport(prisma, staff, settings, text);
  if (!check.ok) return error(check.error);
  const rows = check.rows.map(({ plan, ...row }) => ({ ...row, ready: Boolean(plan) }));
  return { status: "preview", text, fileName: file.name, rows, ready: rows.filter((r) => r.ready).length, unknownColumns: check.unknownColumns };
}
