import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Run tests with `npm test` (see scripts/run-vitest.mjs for why on Windows).
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" throws outside Next.js; tests run plain Node.
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
