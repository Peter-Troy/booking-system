"use server";

import { refresh, updateTag } from "next/cache";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { staffWithPermission, type CurrentStaff } from "@/lib/dal/staff";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { PhotoError, storePhoto } from "@/lib/images";
import { currencyDecimals } from "@/lib/money";
import { DEFAULT_SETTINGS, getSettings, SETTINGS_TAG } from "@/lib/settings";
import { deleteStoredFile } from "@/lib/storage";
import {
  businessSchema,
  feeSchema,
  onlineBookingSchema,
  pricingSchema,
  regionalSchema,
} from "@/lib/validation/settings";

const NO_PERMISSION = "Only admins can change business settings.";

type SettingsPatch = Partial<Omit<typeof DEFAULT_SETTINGS, "id" | "updatedAt">>;

async function saveSettings(admin: CurrentStaff, patch: SettingsPatch, summary: string) {
  await prisma.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { id: 1 } });
    const after = await tx.setting.upsert({ where: { id: 1 }, create: { id: 1, ...patch }, update: patch });
    await writeAudit(admin, { action: "settings.update", entityType: "Setting", entityId: "1", summary, before, after }, tx);
  });
  updateTag(SETTINGS_TAG);
  refresh();
}

async function updateSection<S extends z.ZodType>(
  formData: FormData,
  schema: S,
  build: (data: z.output<S>) => SettingsPatch,
  summary: string,
  success: string,
  extra: Record<string, unknown> = {},
): Promise<FormState> {
  const values = formValues(formData);
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION, values);

  const parsed = schema.safeParse({ ...values, ...extra });
  if (!parsed.success) return validationErrorState(parsed.error, values);

  await saveSettings(admin, build(parsed.data), summary);
  return successState(success);
}

export async function updateBusinessSettings(_prev: FormState, formData: FormData) {
  return updateSection(formData, businessSchema, (d) => d, "Updated business details", "Business details saved.");
}

export async function updateRegionalSettings(_prev: FormState, formData: FormData) {
  return updateSection(
    formData,
    regionalSchema,
    (d) => ({ ...d, setupCompletedAt: new Date() }),
    "Updated currency, format and time zone",
    "Currency, format and time zone saved.",
  );
}

export async function updatePricingSettings(_prev: FormState, formData: FormData) {
  return updateSection(
    formData,
    pricingSchema,
    (d) => d,
    "Updated weekend days",
    "Weekend days saved.",
    { weekendNights: formData.getAll("weekendNights"), weekendDays: formData.getAll("weekendDays") },
  );
}

export async function updateOnlineBookingSettings(_prev: FormState, formData: FormData) {
  return updateSection(formData, onlineBookingSchema, (d) => d, "Updated online booking rules", "Online booking rules saved.");
}

// ─── Logo ────────────────────────────────────────────────────

export async function uploadLogo(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const previous = (await getSettings()).logoKey;
  try {
    const stored = await storePhoto(formData.get("logo") as File, "branding");
    await saveSettings(admin, { logoKey: stored.key }, "Changed the logo");
  } catch (error) {
    if (error instanceof PhotoError) return errorState(error.message);
    throw error;
  }
  if (previous) await deleteStoredFile(previous);
  return successState("Logo updated.");
}

export async function removeLogo(): Promise<FormState> {
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const previous = (await getSettings()).logoKey;
  await saveSettings(admin, { logoKey: null }, "Removed the logo");
  if (previous) await deleteStoredFile(previous);
  return successState("Logo removed.");
}

// ─── Taxes & fees ────────────────────────────────────────────

export async function createFee(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION, values);

  const settings = await getSettings();
  const parsed = feeSchema(currencyDecimals(settings.currency)).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  await prisma.$transaction(async (tx) => {
    const fee = await tx.fee.create({ data: parsed.data });
    await writeAudit(admin, { action: "fee.create", entityType: "Fee", entityId: fee.id, summary: `Added fee “${fee.name}”`, after: fee }, tx);
  });
  refresh();
  return successState("Fee added.");
}

export async function toggleFee(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const fee = await prisma.fee.findUnique({ where: { id: String(formData.get("feeId") ?? "") } });
  if (!fee) return errorState("This fee no longer exists.");

  await prisma.$transaction(async (tx) => {
    await tx.fee.update({ where: { id: fee.id }, data: { isActive: !fee.isActive } });
    await writeAudit(admin, {
      action: fee.isActive ? "fee.disable" : "fee.enable",
      entityType: "Fee",
      entityId: fee.id,
      summary: `${fee.isActive ? "Turned off" : "Turned on"} fee “${fee.name}”`,
    }, tx);
  });
  refresh();
  return successState(fee.isActive ? "Fee turned off." : "Fee turned on.");
}

export async function deleteFee(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await staffWithPermission("settings.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const fee = await prisma.fee.findUnique({ where: { id: String(formData.get("feeId") ?? "") } });
  if (!fee) return errorState("This fee no longer exists.");

  await prisma.$transaction(async (tx) => {
    await tx.fee.delete({ where: { id: fee.id } });
    await writeAudit(admin, { action: "fee.delete", entityType: "Fee", entityId: fee.id, summary: `Removed fee “${fee.name}”`, before: fee }, tx);
  });
  refresh();
  return successState("Fee removed.");
}
