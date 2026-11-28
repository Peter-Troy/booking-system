"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { staffWithPermission } from "@/lib/dal/staff";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { ROLE_LABELS } from "@/lib/permissions";
import { createStaffAccount, resetStaffPassword, StaffAccountError } from "@/lib/staff-accounts";
import { createStaffSchema, passwordSchema, updateStaffSchema } from "@/lib/validation/staff";

const NO_PERMISSION = "Only admins can manage staff accounts.";

/** Only properties that exist (and aren't archived) can be assigned. */
async function existingPropertyIds(ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await prisma.property.findMany({ where: { id: { in: ids }, archivedAt: null }, select: { id: true } });
  return rows.map((r) => r.id);
}

async function activeAdminCount(excludeUserId?: string) {
  return prisma.staffUser.count({
    where: { role: "admin", NOT: { banned: true }, ...(excludeUserId ? { id: { not: excludeUserId } } : {}) },
  });
}

export async function createStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const admin = await staffWithPermission("staff.manage");
  if (!admin) return errorState(NO_PERMISSION, values);

  const parsed = createStaffSchema.safeParse({ ...values, propertyIds: formData.getAll("propertyIds") });
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const propertyIds = await existingPropertyIds(parsed.data.propertyIds);
  if (parsed.data.role !== "admin" && propertyIds.length === 0) {
    return errorState("Choose at least one property for this person.", values, {
      propertyIds: ["Choose at least one property."],
    });
  }

  let userId: string;
  try {
    const user = await createStaffAccount({ ...parsed.data, propertyIds });
    userId = user.id;
  } catch (error) {
    if (error instanceof StaffAccountError) return errorState(error.message, values);
    throw error;
  }

  await writeAudit(admin, {
    action: "staff.create",
    entityType: "StaffUser",
    entityId: userId,
    summary: `Added ${parsed.data.name} (${parsed.data.email}) as ${ROLE_LABELS[parsed.data.role]}`,
    after: { name: parsed.data.name, email: parsed.data.email, role: parsed.data.role, propertyIds },
  });

  redirect(`/manage/staff/${userId}?created=1`);
}

export async function updateStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const admin = await staffWithPermission("staff.manage");
  if (!admin) return errorState(NO_PERMISSION, values);

  const parsed = updateStaffSchema.safeParse({ ...values, propertyIds: formData.getAll("propertyIds") });
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const user = await prisma.staffUser.findUnique({
    where: { id: values.staffId ?? "" },
    include: { propertyAccess: true },
  });
  if (!user) return errorState("This staff account no longer exists.", values);

  const { name, role } = parsed.data;
  if (user.id === admin.id && role !== "admin") {
    return errorState("You can't remove your own admin role. Ask another admin to do it.", values);
  }
  if (user.role === "admin" && role !== "admin" && (await activeAdminCount(user.id)) === 0) {
    return errorState("This is the only admin. Make someone else an admin first.", values);
  }

  const propertyIds = role === "admin" ? [] : await existingPropertyIds(parsed.data.propertyIds);
  if (role !== "admin" && propertyIds.length === 0) {
    return errorState("Choose at least one property for this person.", values, {
      propertyIds: ["Choose at least one property."],
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.staffUser.update({ where: { id: user.id }, data: { name, role } });
    await tx.staffPropertyAccess.deleteMany({ where: { staffUserId: user.id } });
    if (propertyIds.length > 0) {
      await tx.staffPropertyAccess.createMany({
        data: propertyIds.map((propertyId) => ({ staffUserId: user.id, propertyId })),
      });
    }
    await writeAudit(admin, {
      action: "staff.update",
      entityType: "StaffUser",
      entityId: user.id,
      summary: `Updated ${name}: ${ROLE_LABELS[role]}, ${role === "admin" ? "all properties" : `${propertyIds.length} propert${propertyIds.length === 1 ? "y" : "ies"}`}`,
      before: { name: user.name, role: user.role, propertyIds: user.propertyAccess.map((a) => a.propertyId) },
      after: { name, role, propertyIds },
    }, tx);
  });

  refresh();
  return successState("Staff details saved. Changes apply immediately.");
}

export async function setStaffActive(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await staffWithPermission("staff.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const staffId = String(formData.get("staffId") ?? "");
  const activate = formData.get("activate") === "true";
  const user = await prisma.staffUser.findUnique({ where: { id: staffId } });
  if (!user) return errorState("This staff account no longer exists.");
  if (!activate && user.id === admin.id) return errorState("You can't deactivate your own account.");
  if (!activate && user.role === "admin" && (await activeAdminCount(user.id)) === 0) {
    return errorState("This is the only admin. Make someone else an admin first.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.staffUser.update({
      where: { id: user.id },
      data: activate
        ? { banned: false, banReason: null, banExpires: null }
        : { banned: true, banReason: `Deactivated by ${admin.name}` },
    });
    // Deactivating signs the person out everywhere, right away.
    if (!activate) await tx.staffSession.deleteMany({ where: { userId: user.id } });
    await writeAudit(admin, {
      action: activate ? "staff.reactivate" : "staff.deactivate",
      entityType: "StaffUser",
      entityId: user.id,
      summary: `${activate ? "Reactivated" : "Deactivated"} ${user.name}`,
    }, tx);
  });

  refresh();
  return successState(activate ? `${user.name} can sign in again.` : `${user.name} has been signed out and can no longer sign in.`);
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const admin = await staffWithPermission("staff.manage");
  if (!admin) return errorState(NO_PERMISSION, values);

  const parsed = passwordSchema.safeParse(values.password ?? "");
  if (!parsed.success) {
    return errorState("Please fix the highlighted fields.", values, { password: parsed.error.issues.map((i) => i.message) });
  }
  const user = await prisma.staffUser.findUnique({ where: { id: values.staffId ?? "" } });
  if (!user) return errorState("This staff account no longer exists.", values);

  try {
    await resetStaffPassword(user.id, parsed.data);
  } catch (error) {
    if (error instanceof StaffAccountError) return errorState(error.message, values);
    throw error;
  }
  await writeAudit(admin, {
    action: "staff.resetPassword",
    entityType: "StaffUser",
    entityId: user.id,
    summary: `Reset the password of ${user.name}`,
  });

  if (user.id === admin.id) redirect("/manage/login");
  refresh();
  return successState(`New password set. ${user.name} has been signed out everywhere.`);
}

export async function signOutEverywhere(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await staffWithPermission("staff.manage");
  if (!admin) return errorState(NO_PERMISSION);

  const user = await prisma.staffUser.findUnique({ where: { id: String(formData.get("staffId") ?? "") } });
  if (!user) return errorState("This staff account no longer exists.");

  const { count } = await prisma.staffSession.deleteMany({ where: { userId: user.id } });
  await writeAudit(admin, {
    action: "staff.signOutEverywhere",
    entityType: "StaffUser",
    entityId: user.id,
    summary: `Signed out ${user.name} on all devices`,
  });

  if (user.id === admin.id) redirect("/manage/login");
  refresh();
  return successState(`${user.name} was signed out of ${count} device${count === 1 ? "" : "s"}.`);
}
