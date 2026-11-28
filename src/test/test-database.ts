/**
 * Safety check for tests that clear data: the database must be a separate test
 * database (its name contains "test") and must not be the app's main database.
 */
export function assertTestDatabase(url: string | undefined): string {
  if (!url) throw new Error("TEST_DATABASE_URL is not set. See .env.example.");
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!/test/i.test(name)) {
    throw new Error(`Refusing to use database "${name}" for tests: its name must contain "test".`);
  }
  if (process.env.DATABASE_URL_MAIN && url === process.env.DATABASE_URL_MAIN) {
    throw new Error("TEST_DATABASE_URL must differ from the main database.");
  }
  return url;
}
