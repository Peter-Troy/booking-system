import "server-only";
import { headers } from "next/headers";

// Simple in-memory limits per visitor. Each copy of the app runs as one server
// process, so memory is enough (it resets when the app restarts).
const hits = new Map<string, number[]>();

/** True if this key is still under `limit` hits in the last `windowMs`; records the hit. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  // Only on the live server, so testing on your PC isn't blocked (same as the login limits).
  if (process.env.NODE_ENV !== "production") return true;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= windowMs)) hits.delete(k);
  }
  return true;
}

export async function visitorIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
