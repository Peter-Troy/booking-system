import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { needsEmailConfirmation } from "@/lib/email-confirmation";
import { escapeHtml, sendMail } from "@/lib/mail";
import { emailLayout } from "@/lib/notify";
import { getSettingsNow } from "@/lib/settings";

export const GUEST_COOKIE_PREFIX = "guest";

async function sendAccountEmail(to: string, subject: string, heading: string, intro: string, url: string, label: string) {
  const settings = await getSettingsNow();
  const html = emailLayout(
    settings,
    heading,
    `<p style="line-height:1.5">${escapeHtml(intro)}</p><p style="margin:20px 0"><a href="${escapeHtml(url)}" style="background:${settings.primaryColor};color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(label)}</a></p><p style="color:#666;font-size:13px">If you didn't ask for this, you can ignore this email.</p>`,
  );
  await sendMail({ to, subject: `${subject} · ${settings.businessName}`, html, text: `${heading}\n\n${intro}\n\n${label}: ${url}\n` });
}

/**
 * Optional guest accounts, kept fully separate from staff logins (own tables,
 * own cookies, own address /api/guest-auth). A guest sees the bookings made
 * with their verified email address.
 */
export const guestAuth = betterAuth({
  appName: process.env.APP_NAME ?? "Booking System",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  basePath: "/api/guest-auth",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  user: {
    modelName: "guestUser",
    additionalFields: { phone: { type: "string", required: false } },
  },
  account: { modelName: "guestAccount" },
  verification: { modelName: "guestVerification" },
  session: {
    modelName: "guestSession",
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: needsEmailConfirmation(),
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      await sendAccountEmail(user.email, "Reset your password", "Reset your password", `Hello ${user.name}, use the button below to choose a new password. The link works for 1 hour.`, url, "Choose a new password");
    },
  },
  emailVerification: {
    sendOnSignUp: needsEmailConfirmation(),
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    async sendVerificationEmail({ user, url }) {
      await sendAccountEmail(user.email, "Confirm your email", "Confirm your email address", `Hello ${user.name}, please confirm your email address to finish creating your account. You'll then see all your bookings in one place.`, url, "Confirm my email");
    },
  },
  advanced: { cookiePrefix: GUEST_COOKIE_PREFIX },
  rateLimit: {
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 3600, max: 5 },
      "/request-password-reset": { window: 3600, max: 5 },
      "/send-verification-email": { window: 3600, max: 5 },
    },
  },
  plugins: [nextCookies()],
});

export type GuestSession = typeof guestAuth.$Infer.Session;
