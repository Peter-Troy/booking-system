import { getCurrentStaff } from "@/lib/dal/staff";
import { waitingRequestSummary } from "@/lib/dal/requests";

// Polled by the owner app every 30 seconds to show new online requests (pop-up and sound).
export async function GET() {
  const staff = await getCurrentStaff();
  if (!staff) return Response.json({ error: "Not signed in" }, { status: 401 });
  return Response.json(await waitingRequestSummary(staff), { headers: { "Cache-Control": "no-store" } });
}
