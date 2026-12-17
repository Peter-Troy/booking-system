// Who may do what in the owner app. Pure functions, so they are easy to test.

export const STAFF_ROLES = ["admin", "manager", "frontdesk"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Admin",
  manager: "Manager",
  frontdesk: "Front desk",
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  admin: "Everything, including staff accounts and business settings.",
  manager: "Full control of their assigned properties: details, rates, rules, photos.",
  frontdesk: "Bookings and payments at their assigned properties.",
};

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}

export type Actor = {
  id: string;
  role: StaffRole;
  /** Properties this person is assigned to. Ignored for admins, who see everything. */
  propertyIds: string[];
};

export type Permission =
  | "settings.manage"
  | "staff.manage"
  | "audit.view"
  | "property.create"
  | "property.archive"
  | "property.edit"
  | "property.view"
  | "booking.manage"
  | "payment.void"
  | "report.view"
  | "data.import"
  | "guest.erase"
  | "data.export";

const ADMIN_ONLY: ReadonlySet<Permission> = new Set([
  "settings.manage",
  "staff.manage",
  "audit.view",
  "property.create",
  "property.archive",
  "guest.erase",
  "data.export",
]);

export function hasPropertyAccess(actor: Actor, propertyId: string | undefined): boolean {
  if (actor.role === "admin") return true;
  if (!propertyId) return false;
  return actor.propertyIds.includes(propertyId);
}

/**
 * Checks one permission. Property permissions need the property's id;
 * without it they are refused for non-admins.
 */
export function can(actor: Actor, permission: Permission, propertyId?: string): boolean {
  if (actor.role === "admin") return true;
  if (ADMIN_ONLY.has(permission)) return false;

  switch (permission) {
    case "property.edit":
      return actor.role === "manager" && hasPropertyAccess(actor, propertyId);
    case "property.view":
    case "booking.manage":
      return hasPropertyAccess(actor, propertyId);
    case "payment.void":
      return actor.role === "manager" && hasPropertyAccess(actor, propertyId);
    case "report.view":
    case "data.import":
      // Without a property id: may open the page at all (it only ever covers assigned properties).
      return actor.role === "manager" && (propertyId === undefined || hasPropertyAccess(actor, propertyId));
    default:
      return false;
  }
}
