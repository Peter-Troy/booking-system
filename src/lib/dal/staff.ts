import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, hasPropertyAccess, isStaffRole, type Actor, type Permission } from "@/lib/permissions";

export type CurrentStaff = Actor & {
  name: string;
  email: string;
  twoFactorEnabled: boolean;
};

/**
 * The signed-in staff member, checked against the database on every request
 * (so a deactivated account loses access at once). Null when not signed in.
 * Reads request headers: call it inside a <Suspense> boundary or a server action.
 */
export const getCurrentStaff = cache(async (): Promise<CurrentStaff | null> => {
  // Always read the login fresh for each request. (The login check compares the
  // session's expiry with the current time, which must never be pre-built or reused.)
  await connection();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const user = session.user;
  if (user.banned || !isStaffRole(user.role)) return null;

  const propertyIds =
    user.role === "admin"
      ? []
      : (
          await prisma.staffPropertyAccess.findMany({
            where: { staffUserId: user.id },
            select: { propertyId: true },
          })
        ).map((a) => a.propertyId);

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    propertyIds,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
  };
});

/** Signed-in staff, or a redirect to the login page. */
export async function requireStaff(): Promise<CurrentStaff> {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/manage/login");
  return staff;
}

/** For pages: shows the "no access" page when the permission is missing. */
export async function requirePermission(permission: Permission, propertyId?: string): Promise<CurrentStaff> {
  const staff = await requireStaff();
  if (!can(staff, permission, propertyId)) {
    // Hide properties the person isn't assigned to, rather than confirming they exist.
    if (propertyId && !hasPropertyAccess(staff, propertyId)) notFound();
    forbidden();
  }
  return staff;
}

/** For server actions: returns the staff member, or null if they may not do this. */
export async function staffWithPermission(
  permission: Permission,
  propertyId?: string,
): Promise<CurrentStaff | null> {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff, permission, propertyId)) return null;
  return staff;
}

/** Database filter for the properties this person may see. */
export function visiblePropertiesWhere(staff: Actor) {
  return staff.role === "admin" ? {} : { id: { in: staff.propertyIds } };
}
