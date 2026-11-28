"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getCurrentStaff, staffWithPermission } from "@/lib/dal/staff";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { eraseCustomer } from "@/lib/privacy";
import { customerSchema } from "@/lib/validation/booking";

export async function updateCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const staff = await getCurrentStaff();
  if (!staff) return errorState("Please sign in again.", values);

  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const before = await prisma.customer.findUnique({ where: { id: values.customerId ?? "" } });
  if (!before) return errorState("This guest no longer exists.", values);
  if (before.erasedAt) return errorState("This guest's details were removed on request and can't be edited.", values);

  await prisma.$transaction(async (tx) => {
    const after = await tx.customer.update({ where: { id: before.id }, data: parsed.data });
    await writeAudit(staff, {
      action: "customer.update",
      entityType: "Customer",
      entityId: before.id,
      summary: `Updated guest ${after.name}`,
      before,
      after,
    }, tx);
  });
  refresh();
  return successState("Guest details saved.");
}

export async function setCustomerBlocked(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await getCurrentStaff();
  if (!staff || staff.role === "frontdesk") return errorState("Only managers and admins can block guests.");

  const customer = await prisma.customer.findUnique({ where: { id: String(formData.get("customerId") ?? "") } });
  if (!customer) return errorState("This guest no longer exists.");
  const blocked = formData.get("blocked") === "true";

  await prisma.$transaction(async (tx) => {
    await tx.customer.update({ where: { id: customer.id }, data: { blocked } });
    await writeAudit(staff, {
      action: blocked ? "customer.block" : "customer.unblock",
      entityType: "Customer",
      entityId: customer.id,
      summary: `${blocked ? "Blocked" : "Unblocked"} guest ${customer.name}`,
    }, tx);
  });
  refresh();
  return successState(blocked ? "Guest blocked from online requests." : "Guest unblocked.");
}

export async function eraseCustomerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await staffWithPermission("guest.erase");
  if (!staff) return errorState("Only admins can remove a guest's details.");
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "REMOVE") {
    return errorState("Type REMOVE in the box to confirm.");
  }
  const result = await eraseCustomer(prisma, String(formData.get("customerId") ?? ""), staff);
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("The guest's personal details were removed. Their bookings are kept for reports.");
}
