// Runs once when the server starts (not during the build).
// Stops the server early with a clear message if required settings are missing.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const problems: string[] = [];
  if (!process.env.DATABASE_URL) problems.push("DATABASE_URL is missing.");
  if (!process.env.BETTER_AUTH_URL) problems.push("BETTER_AUTH_URL is missing.");
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 32) problems.push("BETTER_AUTH_SECRET must be at least 32 characters.");

  if (problems.length > 0) {
    throw new Error(`Server settings problem:\n- ${problems.join("\n- ")}\nSee .env.example.`);
  }
}
