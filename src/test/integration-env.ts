// Points the app's database client at the test database before any test code loads.
import "dotenv/config";
import { assertTestDatabase } from "./test-database";

process.env.DATABASE_URL_MAIN = process.env.DATABASE_URL;
const testUrl = assertTestDatabase(process.env.TEST_DATABASE_URL);
if (testUrl === process.env.DATABASE_URL) throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL.");
process.env.DATABASE_URL = testUrl;
