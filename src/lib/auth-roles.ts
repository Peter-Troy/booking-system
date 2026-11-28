import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

// Permissions for the login system's built-in staff-account tools.
// Only admins may manage staff accounts. Nobody may impersonate another user.
export const ac = createAccessControl(defaultStatements);

export const roles = {
  admin: ac.newRole({
    user: ["create", "list", "set-role", "ban", "delete", "set-password", "set-email", "get", "update"],
    session: ["list", "revoke", "delete"],
  }),
  manager: ac.newRole({ user: [], session: [] }),
  frontdesk: ac.newRole({ user: [], session: [] }),
};
