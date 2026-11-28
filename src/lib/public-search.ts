import { searchSchema, toRangeRequest, type SearchInput } from "@/lib/validation/booking";
import type { RangeRequest } from "@/lib/bookings/time";

export type PublicQuery = Record<string, string>;

/** Reads a search from the address bar (?mode=NIGHT&checkIn=…). Null when nothing valid was searched. */
export function readPublicSearch(params: Record<string, string | string[] | undefined>):
  | { ok: true; input: SearchInput; request: RangeRequest; query: PublicQuery }
  | { ok: false; errors: string[]; query: PublicQuery }
  | null {
  const query: PublicQuery = {};
  for (const key of ["mode", "checkIn", "checkOut", "startDate", "endDate", "date", "startTime", "endTime", "guests"]) {
    const v = params[key];
    const value = Array.isArray(v) ? v[0] : v;
    if (value) query[key] = value.slice(0, 20);
  }
  if (!query.mode || Object.keys(query).length <= 1) return null;
  const parsed = searchSchema.safeParse(query);
  if (!parsed.success) return { ok: false, errors: [...new Set(parsed.error.issues.map((i) => i.message))], query };
  return { ok: true, input: parsed.data, request: toRangeRequest(parsed.data), query };
}

export function searchQueryString(query: PublicQuery, extra: Record<string, string> = {}): string {
  return new URLSearchParams({ ...query, ...extra }).toString();
}
