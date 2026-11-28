import { z } from "zod";
import { requiredText } from "@/lib/form";
import { STAFF_ROLES } from "@/lib/permissions";

const role = z.enum(STAFF_ROLES, { error: "Choose a role." });
const propertyIds = z.array(z.string().min(1)).max(500);

export const createStaffSchema = z.object({
  name: requiredText("Name", 100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  role,
  password: z
    .string()
    .min(10, "The password must be at least 10 characters.")
    .max(128, "The password must be at most 128 characters."),
  propertyIds,
});

export const updateStaffSchema = z.object({
  name: requiredText("Name", 100),
  role,
  propertyIds,
});

export const passwordSchema = z
  .string()
  .min(10, "The password must be at least 10 characters.")
  .max(128, "The password must be at most 128 characters.");
