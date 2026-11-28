// Runs a timed job inside the container (for Coolify scheduled tasks):
//   node job.mjs frequent    every 5 minutes
//   node job.mjs daily       every morning
const job = process.argv[2];
if (!["daily", "frequent"].includes(job)) {
  console.error("Usage: node job.mjs daily | frequent");
  process.exit(1);
}
const response = await fetch(`http://localhost:${process.env.PORT ?? 3000}/api/jobs/${job}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
});
console.log(response.status, await response.text());
process.exit(response.ok ? 0 : 1);
