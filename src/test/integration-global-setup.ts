// Before integration tests: bring the TEST database up to date (non-destructive).
// Each test file then clears its own sample data in that database only.
import "dotenv/config";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { assertTestDatabase } from "./test-database";

export default function setup() {
  const testUrl = assertTestDatabase(process.env.TEST_DATABASE_URL);
  const prismaCli = path.resolve("node_modules", "prisma", "build", "index.js");
  const result = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testUrl },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`Could not prepare the test database:\n${result.stdout}\n${result.stderr}`);
  }
}
