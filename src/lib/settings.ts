import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db";
import type { Setting } from "@/generated/prisma/client";

export const SETTINGS_TAG = "settings";

export const DEFAULT_SETTINGS: Setting = {
  id: 1,
  businessName: "My Properties",
  tagline: null,
  logoKey: null,
  primaryColor: "#0f766e",
  contactEmail: null,
  contactPhone: null,
  address: null,
  websiteUrl: null,
  facebookUrl: null,
  instagramUrl: null,
  currency: "USD",
  locale: "en-US",
  timeZone: "UTC",
  weekendNights: [5, 6],
  weekendDays: [0, 6],
  holdHours: 24,
  cancelCutoffHours: 48,
  maxOpenRequests: 2,
  setupCompletedAt: null,
  updatedAt: new Date(0),
};

/**
 * Business settings, cached until they are changed (the settings page calls
 * updateTag). Only call this at request time, never during the build.
 */
export async function getSettings(): Promise<Setting> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("days");
  const row = await prisma.setting.findUnique({ where: { id: 1 } });
  return row ?? DEFAULT_SETTINGS;
}
