// Reading spreadsheets saved as CSV (from Excel, Google Sheets or Numbers).
import { isLocalDate, type LocalDate } from "@/lib/bookings/time";

/** File contents → text. Excel's plain "CSV" format isn't UTF-8; reading it as such would break names like Peña. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** One spreadsheet row; `line` is its row number in the spreadsheet (from 1). */
export type CsvRow = { line: number; cells: string[] };

/** Rows that aren't empty. Handles quotes, line breaks inside quotes, and comma, semicolon or tab separators. */
export function parseCsv(text: string): CsvRow[] {
  const input = text.replace(/^﻿/, "");
  const firstLine = input.slice(0, input.search(/\r?\n|$/));
  const outside = firstLine.replace(/"[^"]*"/g, "");
  const counts = { ",": outside.split(",").length, ";": outside.split(";").length, "\t": outside.split("\t").length };
  // Excel in many countries saves with semicolons; pick whichever separator the header uses most.
  const sep = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as "," | ";" | "\t";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map((r, index) => ({ line: index + 1, cells: r.map((c) => c.trim()) }))
    .filter((r) => r.cells.some((c) => c !== ""));
}

/** Our own CSV files put a ' before text like "+63 917…" so it can't run as a formula (see csv.ts). */
export function cleanCellText(value: string): string {
  return value.trim().replace(/^'(?=[=+\-@])/, "");
}

export const IMPORT_FIELDS = [
  "property",
  "unitType",
  "unit",
  "startDate",
  "endDate",
  "startTime",
  "endTime",
  "guestName",
  "phone",
  "email",
  "guests",
  "status",
  "source",
  "total",
  "paid",
  "paidOn",
  "paymentMethod",
  "eventType",
  "notes",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Column titles in the template, in order. */
export const TEMPLATE_HEADERS: Record<ImportField, string> = {
  property: "Property",
  unitType: "Unit type",
  unit: "Unit",
  startDate: "Start date",
  endDate: "End date",
  startTime: "Start time",
  endTime: "End time",
  guestName: "Guest name",
  phone: "Phone",
  email: "Email",
  guests: "Guests",
  status: "Status",
  source: "Source",
  total: "Total",
  paid: "Paid",
  paidOn: "Paid on",
  paymentMethod: "Payment method",
  eventType: "Event type",
  notes: "Notes",
};

const ALIASES: Record<string, ImportField> = {
  property: "property", resort: "property", place: "property", venue: "property",
  unittype: "unitType", type: "unitType", roomtype: "unitType",
  unit: "unit", room: "unit", roomno: "unit", roomnumber: "unit", cottage: "unit", space: "unit", hall: "unit",
  startdate: "startDate", checkin: "startDate", checkindate: "startDate", arrival: "startDate", date: "startDate", from: "startDate",
  enddate: "endDate", checkout: "endDate", checkoutdate: "endDate", departure: "endDate", to: "endDate", lastday: "endDate",
  starttime: "startTime", timefrom: "startTime",
  endtime: "endTime", timeto: "endTime",
  guestname: "guestName", guest: "guestName", name: "guestName", customer: "guestName",
  phone: "phone", phonenumber: "phone", mobile: "phone", contact: "phone", contactnumber: "phone",
  email: "email", emailaddress: "email",
  guests: "guests", pax: "guests", people: "guests", numberofguests: "guests",
  status: "status",
  source: "source", bookedvia: "source",
  total: "total", price: "total", amount: "total", totalprice: "total", rate: "total",
  paid: "paid", amountpaid: "paid", deposit: "paid", downpayment: "paid",
  paidon: "paidOn", paymentdate: "paidOn", datepaid: "paidOn",
  paymentmethod: "paymentMethod", paidby: "paymentMethod", method: "paymentMethod",
  eventtype: "eventType", event: "eventType", occasion: "eventType",
  notes: "notes", note: "notes", remarks: "notes", comments: "notes",
};

export function headerKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z]/g, "");
}

/** Which column holds which field. Unknown columns are reported so a typo doesn't go unnoticed. */
export function mapHeaders(header: string[]): { columns: Partial<Record<ImportField, number>>; unknown: string[]; duplicate: string[] } {
  const columns: Partial<Record<ImportField, number>> = {};
  const unknown: string[] = [];
  const duplicate: string[] = [];
  header.forEach((title, index) => {
    if (!title) return;
    const field = ALIASES[headerKey(title)];
    if (!field) unknown.push(title);
    else if (columns[field] !== undefined) duplicate.push(title);
    else columns[field] = index;
  });
  return { columns, unknown, duplicate };
}

export type DateOrder = "DMY" | "MDY";

/** Whether the business's number format writes the day or the month first (e.g. 20/12/2026 vs 12/20/2026). */
export function dateOrderFor(locale: string): DateOrder {
  try {
    const parts = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" }).formatToParts(new Date(Date.UTC(2000, 11, 20)));
    const day = parts.findIndex((p) => p.type === "day");
    const month = parts.findIndex((p) => p.type === "month");
    return day < month ? "DMY" : "MDY";
  } catch {
    return "MDY";
  }
}

/** "2026-12-20", "2026/12/20", or "20/12/2026" / "12/20/2026" (by the business's format). Null if not a real date. */
export function parseImportDate(value: string, order: DateOrder): LocalDate | null {
  const v = value.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v);
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (local) {
    const [a, b] = [Number(local[1]), Number(local[2])];
    y = Number(local[3]);
    [d, m] = order === "DMY" ? [a, b] : [b, a];
  } else {
    return null;
  }
  const text = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isLocalDate(text) ? text : null;
}

/** "05/06/2027" is 5 June or May 6, depending on the country: worth pointing out to the person importing. */
export function isAmbiguousDate(value: string): boolean {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}$/.exec(value.trim());
  return m !== null && Number(m[1]) <= 12 && Number(m[2]) <= 12 && Number(m[1]) !== Number(m[2]);
}

/** "14:00", "9:30", "2 PM", "2:30pm", "14.00", "2:00:00 PM" → minutes after midnight. Null if not a time. */
export function parseImportTime(value: string): number | null {
  const m = /^(\d{1,2})(?:[:.](\d{2})(?::\d{2})?)?\s*([ap]\.?m\.?)?$/i.exec(value.trim());
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = m[2] ? Number(m[2]) : 0;
  const half = m[3]?.[0].toLowerCase();
  if (!m[2] && !half) return null; // a bare "14" is too ambiguous
  if (minutes > 59) return null;
  if (half) {
    if (hours < 1 || hours > 12) return null;
    if (half === "a" && hours === 12) hours = 0;
    if (half === "p" && hours !== 12) hours += 12;
  } else if (hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Money as typed in a spreadsheet, without the currency name or symbol, spaces and thousands commas.
 * Returns "" (not an amount) for anything that could be misread, like "1500,50", "25k" or "1500 + 500".
 */
export function cleanMoneyText(value: string): string {
  const amount = value
    .trim()
    .replace(/^\p{L}*\.?\p{Sc}?/u, "")
    .replace(/(\p{Sc}|\b[A-Z]{3}|(?<=\d)[A-Z]{3})$/u, "")
    .replace(/\s/g, "");
  return /^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/.test(amount) ? amount.replaceAll(",", "") : "";
}
