"use server";

import { timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { errorState, formValues, requiredText, validationErrorState, type FormState } from "@/lib/form";
import { SETTINGS_TAG } from "@/lib/settings";
import { createStaffAccount, StaffAccountError } from "@/lib/staff-accounts";
import { regionalSchema } from "@/lib/validation/settings";

const setupSchema = z
  .object({
    token: z.string(),
    businessName: requiredText("Business name", 120),
    name: requiredText("Your name", 100),
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    password: z.string().min(10, "Use at least 10 characters.").max(128),
  })
  .and(regionalSchema);

function tokenMatches(given: string) {
  const expected = process.env.SETUP_TOKEN ?? "";
  if (expected.length < 16) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Creates the first admin of a brand-new copy. Refuses once any staff account exists. */
export async function createFirstAdmin(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  if ((await prisma.staffUser.count()) > 0) return errorState("Setup has already been done. Sign in instead.");
  if (!tokenMatches(values.token ?? "")) return errorState("The setup code is not right.", { ...values, token: "" });

  const parsed = setupSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, { ...values, password: "" });
  const d = parsed.data;

  try {
    const user = await createStaffAccount({ name: d.name, email: d.email, password: d.password, role: "admin" });
    await prisma.setting.upsert({
      where: { id: 1 },
      create: { id: 1, businessName: d.businessName, currency: d.currency, locale: d.locale, timeZone: d.timeZone, setupCompletedAt: new Date() },
      update: { businessName: d.businessName, currency: d.currency, locale: d.locale, timeZone: d.timeZone, setupCompletedAt: new Date() },
    });
    await writeAudit({ id: user.id, name: user.name }, { action: "setup.complete", entityType: "Setting", entityId: "1", summary: "First-time setup" });
  } catch (error) {
    if (error instanceof StaffAccountError) return errorState(error.message, { ...values, password: "" });
    throw error;
  }
  updateTag(SETTINGS_TAG);
  redirect("/manage/login?setup=done");
}
