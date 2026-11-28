import { timingSafeEqual } from "node:crypto";
import { runDailySummaries, runFrequentJobs } from "@/lib/jobs";

// Timed jobs, called by the server's scheduler (Coolify scheduled tasks):
//   every 5 minutes:  POST /api/jobs/frequent
//   every morning:    POST /api/jobs/daily
// Both need the header  Authorization: Bearer <CRON_SECRET>.

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 24) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request, ctx: RouteContext<"/api/jobs/[job]">) {
  if (!authorised(request)) return Response.json({ error: "Not allowed" }, { status: 401 });
  const { job } = await ctx.params;
  if (job === "frequent") return Response.json(await runFrequentJobs());
  if (job === "daily") return Response.json(await runDailySummaries());
  return Response.json({ error: "Unknown job" }, { status: 404 });
}
