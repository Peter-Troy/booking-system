"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

export const guestAuthClient = createAuthClient({
  basePath: "/api/guest-auth",
  plugins: [inferAdditionalFields({ user: { phone: { type: "string", required: false } } })],
});
