"use client";

import { createAuthClient } from "better-auth/react";
import { adminClient, twoFactorClient } from "better-auth/client/plugins";
import { ac, roles } from "@/lib/auth-roles";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    adminClient({ ac, roles }),
    twoFactorClient({
      onTwoFactorRedirect() {
        // Runs outside React, so the Next.js router isn't available here.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = "/manage/login/two-factor";
      },
    }),
  ],
});
