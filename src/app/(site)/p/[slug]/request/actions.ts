"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { errorState, formValues, validationErrorState, type FormState } from "@/lib/form";
import { notifyGuest, notifyStaffOfRequest, safely } from "@/lib/notify";
import { readPublicSearch } from "@/lib/public-search";
import { allow, visitorIp } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { verifyTurnstile } from "@/lib/turnstile";
import { createOnlineRequest } from "@/lib/bookings/online";
import { onlineRequestSchema } from "@/lib/validation/booking";

export async function submitRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  delete values["cf-turnstile-response"];

  // A hidden field people never see; simple bots fill it in.
  if (values.website) return errorState("Something went wrong. Please try again.", values);

  const ip = await visitorIp();
  if (!allow(`request:${ip}`, 5, 3_600_000)) {
    return errorState("Too many requests from this connection. Please try again later, or call us.", values);
  }
  if (!(await verifyTurnstile(formData.get("cf-turnstile-response")?.toString() ?? null, ip))) {
    return errorState("Please complete the \"I'm not a robot\" check.", values);
  }

  const parsed = onlineRequestSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);
  const search = readPublicSearch(values);
  if (!search?.ok) return errorState("The dates are missing. Please search again.", values);

  const property = await prisma.property.findFirst({
    where: { slug: values.slug ?? "", isPublished: true, archivedAt: null },
    select: { id: true },
  });
  if (!property) return errorState("This place is no longer taking online requests.", values);

  const addOns = formData
    .getAll("addOns")
    .map(String)
    .filter(Boolean)
    .map((addOnId) => ({ addOnId, quantity: 1 }));

  const settings = await getSettings();
  const d = parsed.data;
  const result = await createOnlineRequest(prisma, settings, {
    propertyId: property.id,
    unitTypeId: values.unitType ?? "",
    request: search.request,
    guests: search.input.guests,
    quantity: Number(values.qty ?? 1) || 1,
    customer: { name: d.customerName, phone: d.customerPhone, email: d.customerEmail },
    notes: d.notes,
    eventType: d.eventType,
    addOns,
  });
  if (!result.ok) return errorState(result.error, values);

  const bookingId = result.booking.id;
  after(async () => {
    await safely(() => notifyGuest(bookingId), "guest email");
    await safely(() => notifyStaffOfRequest(bookingId), "staff alert");
  });
  redirect(`/b/${result.booking.accessToken}?sent=1`);
}
