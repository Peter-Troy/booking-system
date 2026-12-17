import { describe, expect, it } from "vitest";
import { can, hasPropertyAccess, isStaffRole, type Actor } from "./permissions";

const admin: Actor = { id: "a", role: "admin", propertyIds: [] };
const manager: Actor = { id: "m", role: "manager", propertyIds: ["p1"] };
const frontdesk: Actor = { id: "f", role: "frontdesk", propertyIds: ["p1", "p2"] };

describe("permissions", () => {
  it("lets admins do everything, on any property", () => {
    expect(can(admin, "settings.manage")).toBe(true);
    expect(can(admin, "staff.manage")).toBe(true);
    expect(can(admin, "property.create")).toBe(true);
    expect(can(admin, "property.edit", "any-property")).toBe(true);
    expect(can(admin, "property.archive", "any-property")).toBe(true);
  });

  it("keeps settings, staff, audit and creating/archiving properties admin-only", () => {
    for (const actor of [manager, frontdesk]) {
      expect(can(actor, "settings.manage")).toBe(false);
      expect(can(actor, "staff.manage")).toBe(false);
      expect(can(actor, "audit.view")).toBe(false);
      expect(can(actor, "property.create")).toBe(false);
      expect(can(actor, "property.archive", "p1")).toBe(false);
    }
  });

  it("lets managers edit only their assigned properties", () => {
    expect(can(manager, "property.edit", "p1")).toBe(true);
    expect(can(manager, "property.edit", "p2")).toBe(false);
    expect(can(manager, "property.edit")).toBe(false);
  });

  it("lets front desk view assigned properties but never edit them", () => {
    expect(can(frontdesk, "property.view", "p1")).toBe(true);
    expect(can(frontdesk, "property.view", "p2")).toBe(true);
    expect(can(frontdesk, "property.view", "p3")).toBe(false);
    expect(can(frontdesk, "property.edit", "p1")).toBe(false);
  });

  it("refuses property permissions without a property id for non-admins", () => {
    expect(hasPropertyAccess(manager, undefined)).toBe(false);
    expect(hasPropertyAccess(admin, undefined)).toBe(true);
  });

  it("recognises only the three staff roles", () => {
    expect(isStaffRole("admin")).toBe(true);
    expect(isStaffRole("frontdesk")).toBe(true);
    expect(isStaffRole("user")).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);
  });
});

describe("booking permissions", () => {
  it("lets every role take bookings at their own properties only", () => {
    expect(can(frontdesk, "booking.manage", "p1")).toBe(true);
    expect(can(frontdesk, "booking.manage", "p3")).toBe(false);
    expect(can(manager, "booking.manage", "p1")).toBe(true);
    expect(can(manager, "booking.manage", "p2")).toBe(false);
  });

  it("lets only managers (own properties) and admins void payments or waive deposits", () => {
    expect(can(frontdesk, "payment.void", "p1")).toBe(false);
    expect(can(manager, "payment.void", "p1")).toBe(true);
    expect(can(manager, "payment.void", "p2")).toBe(false);
    expect(can(admin, "payment.void", "p9")).toBe(true);
  });
});

describe("reports and data permissions", () => {
  it("lets managers see reports for their own properties, never front desk", () => {
    expect(can(manager, "report.view")).toBe(true);
    expect(can(manager, "report.view", "p1")).toBe(true);
    expect(can(manager, "report.view", "p2")).toBe(false);
    expect(can(frontdesk, "report.view")).toBe(false);
    expect(can(frontdesk, "report.view", "p1")).toBe(false);
    expect(can(admin, "report.view", "p9")).toBe(true);
  });

  it("lets managers import bookings into their own properties, never front desk", () => {
    expect(can(manager, "data.import")).toBe(true);
    expect(can(manager, "data.import", "p1")).toBe(true);
    expect(can(manager, "data.import", "p2")).toBe(false);
    expect(can(frontdesk, "data.import", "p1")).toBe(false);
  });

  it("keeps removing guest details and exporting everything admin-only", () => {
    for (const actor of [manager, frontdesk]) {
      expect(can(actor, "guest.erase")).toBe(false);
      expect(can(actor, "data.export")).toBe(false);
    }
    expect(can(admin, "guest.erase")).toBe(true);
    expect(can(admin, "data.export")).toBe(true);
  });
});
