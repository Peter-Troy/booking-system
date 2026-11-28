import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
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
  onlineRequests: false,
  setupCompletedAt: null,
  updatedAt: new Date(0),
};

/**
 * Business settings, cached until they are changed (the settings page calls
 * updateTag). Always waits for a real request first, so the build (which has
 * no database) never tries to read them.
 */
export async function getSettings(): Promise<Setting> {
  await connection();
  return readSettings();
}

async function readSettings(): Promise<Setting> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("days");
  const row = await prisma.setting.findUnique({ where: { id: 1 } });
  return row ?? DEFAULT_SETTINGS;
}

/** Settings read straight from the database, for background work (emails sent after a response, timed jobs). */
export async function getSettingsNow(): Promise<Setting> {
  return (await prisma.setting.findUnique({ where: { id: 1 } })) ?? DEFAULT_SETTINGS;
}
