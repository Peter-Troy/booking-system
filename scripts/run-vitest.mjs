// Starts Vitest from the project's real path.
// Windows Git Bash reports the drive in lowercase ("c:\") while the real path is
// uppercase ("C:\"); Vitest then loads itself twice and every test fails with
// "Cannot read properties of undefined (reading 'config')". This launcher fixes
// the path first. On macOS/Linux it simply runs Vitest.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

const root = realpathSync.native(path.resolve(import.meta.dirname, ".."));
const vitest = realpathSync.native(path.join(root, "node_modules", "vitest", "vitest.mjs"));

const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
