import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { ac, roles } from "@/lib/auth-roles";
import { prisma } from "@/lib/db";

export const STAFF_COOKIE_PREFIX = "staff";

/**
 * Staff login system. Logins are stored in the database (not only in the
 * browser), so deactivating a staff member signs them out immediately.
 * Guest accounts (build step 4) will use a separate instance and tables.
 */
export const auth = betterAuth({
  appName: process.env.APP_NAME ?? "Booking System",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  basePath: "/api/auth",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  user: { modelName: "staffUser" },
  account: { modelName: "staffAccount" },
  verification: { modelName: "staffVerification" },
  session: {
    modelName: "staffSession",
    // Signed out after 1 day without activity; activity extends it (checked hourly).
    expiresIn: 60 * 60 * 24,
    updateAge: 60 * 60,
  },
  emailAndPassword: {
    enabled: true,
    // Staff accounts are created by an admin, never by public sign-up.
    disableSignUp: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: false,
  },
  advanced: {
    cookiePrefix: STAFF_COOKIE_PREFIX,
  },
  rateLimit: {
    // Active in production. Limits guessing passwords and 2-step codes.
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
    },
  },
  plugins: [
    admin({
      ac,
      roles,
      defaultRole: "frontdesk",
      adminRoles: ["admin"],
      bannedUserMessage: "This account has been deactivated. Please contact your administrator.",
    }),
    twoFactor({
      issuer: process.env.APP_NAME ?? "Booking System",
      schema: { twoFactor: { modelName: "staffTwoFactor" } },
    }),
    // Must be last: lets server actions set login cookies.
    nextCookies(),
  ],
});

export type StaffSession = typeof auth.$Infer.Session;
