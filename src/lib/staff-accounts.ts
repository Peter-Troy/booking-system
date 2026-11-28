import { randomBytes } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { StaffRole } from "@/lib/permissions";

export class StaffAccountError extends Error {}

/** A random password that is easy to read out loud or type (no look-alike characters). */
export function generatePassword(length = 14): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/**
 * Creates a staff login. Used by the admin "Add staff" page and by the
 * create-admin script. Callers must check permissions first.
 */
export async function createStaffAccount(input: {
  name: string;
  email: string;
  password: string;
  role: StaffRole;
  propertyIds?: string[];
}) {
  const ctx = await auth.$context;
  const email = input.email.trim().toLowerCase();
  const { minPasswordLength, maxPasswordLength } = ctx.password.config;

  if (input.password.length < minPasswordLength) {
    throw new StaffAccountError(`The password must be at least ${minPasswordLength} characters.`);
  }
  if (input.password.length > maxPasswordLength) {
    throw new StaffAccountError(`The password must be at most ${maxPasswordLength} characters.`);
  }
  if (await ctx.internalAdapter.findUserByEmail(email)) {
    throw new StaffAccountError("A staff account with this email already exists.");
  }

  const user = await ctx.internalAdapter.createUser(
    { name: input.name.trim(), email, emailVerified: true, role: input.role },
    { method: "admin" },
  );
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await ctx.password.hash(input.password),
  });

  const propertyIds = input.role === "admin" ? [] : (input.propertyIds ?? []);
  if (propertyIds.length > 0) {
    await prisma.staffPropertyAccess.createMany({
      data: propertyIds.map((propertyId) => ({ staffUserId: user.id, propertyId })),
      skipDuplicates: true,
    });
  }
  return user;
}

/** Sets a new password and signs the person out everywhere. */
export async function resetStaffPassword(userId: string, newPassword: string) {
  const ctx = await auth.$context;
  if (newPassword.length < ctx.password.config.minPasswordLength) {
    throw new StaffAccountError(
      `The password must be at least ${ctx.password.config.minPasswordLength} characters.`,
    );
  }
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(newPassword));
  await prisma.staffSession.deleteMany({ where: { userId } });
}
