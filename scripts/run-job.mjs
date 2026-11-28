// Runs a timed job by hand against the running app:
//   npm run job -- daily      (send the "next 7 days" emails now)
//   npm run job -- frequent   (release expired pencil bookings now)
import "dotenv/config";

const job = process.argv[2];
if (!["daily", "frequent"].includes(job)) {
  console.error("Usage: npm run job -- daily | frequent");
  process.exit(1);
}
const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const response = await fetch(`${base}/api/jobs/${job}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
});
console.log(response.status, await response.text());
process.exit(response.ok ? 0 : 1);
