import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Produces a small self-contained server for Docker / Coolify.
  output: "standalone",
  experimental: {
    // Enables forbidden() for "no access" pages.
    authInterrupts: true,
    serverActions: {
      // Photos are limited to 8 MB in the app; this leaves room for form overhead.
      bodySizeLimit: "9mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
