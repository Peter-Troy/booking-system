"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getCurrentStaff } from "@/lib/dal/staff";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { customerSchema } from "@/lib/validation/booking";

export async function updateCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const staff = await getCurrentStaff();
  if (!staff) return errorState("Please sign in again.", values);

  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const before = await prisma.customer.findUnique({ where: { id: values.customerId ?? "" } });
  if (!before) return errorState("This guest no longer exists.", values);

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
