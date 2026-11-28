"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { errorState, successState, type FormState } from "@/lib/form";
import { notifyGuest, notifyStaffOfGuestCancel, safely } from "@/lib/notify";
import { allow, visitorIp } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { cancelByGuest } from "@/lib/bookings/online";

export async function cancelBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return errorState("This booking link isn't valid.");
  if (!allow(`cancel:${await visitorIp()}`, 10, 3_600_000)) return errorState("Too many attempts. Please try again later.");
  const settings = await getSettings();
  const result = await cancelByGuest(prisma, token, settings);
  if (!result.ok) return errorState(result.error);
  const bookingId = result.bookingId;
  after(async () => {
    await safely(() => notifyGuest(bookingId), "guest email");
    await safely(() => notifyStaffOfGuestCancel(bookingId), "staff email");
  });
  refresh();
  return successState("Your booking has been cancelled.");
}
