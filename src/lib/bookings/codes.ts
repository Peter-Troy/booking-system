import { randomBytes } from "node:crypto";

// No 0/O, 1/I/L: easy to read out over the phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A random booking reference like "BK-7KQ2M9" (about 900 million possibilities). */
export function newBookingRef(): string {
  const bytes = randomBytes(6);
  let code = "";
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return `BK-${code}`;
}

/** A long random secret for the guest's private booking link. */
export function newAccessToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Normalises what someone typed when searching for a reference. */
export function normaliseRef(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, "");
  return cleaned.startsWith("BK-") ? cleaned : cleaned.startsWith("BK") ? `BK-${cleaned.slice(2)}` : cleaned;
}

/** True when a database error is the "no double bookings" rule refusing an overlap. */
export function isOverlapError(error: unknown): boolean {
  const seen = new Set<unknown>();
  const visit = (value: unknown, depth: number): boolean => {
    if (!value || depth > 6 || seen.has(value)) return false;
    seen.add(value);
    if (typeof value === "string") return value.includes("BookingItem_no_overlap") || value === "23P01";
    if (typeof value !== "object") return false;
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (visit(v, depth + 1)) return true;
    }
    if (value instanceof Error && (visit(value.message, depth + 1) || visit(value.cause, depth + 1))) return true;
    return false;
  };
  return visit(error, 0);
}
