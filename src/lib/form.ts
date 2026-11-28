import { z } from "zod";

/** What a server action sends back to a form. */
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** What the person typed, so the form keeps it after an error. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = { status: "idle" };

/** Text fields of a form as a plain object (files and repeated keys are left out). */
export function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) values[key] = value;
  }
  return values;
}

export function errorState(
  message: string,
  values?: Record<string, string>,
  fieldErrors?: FormState["fieldErrors"],
): FormState {
  return { status: "error", message, values, fieldErrors };
}

export function validationErrorState(error: z.ZodError, values: Record<string, string>): FormState {
  return errorState("Please fix the highlighted fields.", values, z.flattenError(error).fieldErrors);
}

export function successState(message: string): FormState {
  return { status: "success", message };
}

// Reusable field rules for forms (FormData gives strings; empty means "not filled in").

export const requiredText = (label: string, max = 200) =>
  z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max, `${label} is too long.`);

export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, "This is too long.")
    .optional()
    .transform((v) => (v ? v : null));

export const optionalEmail = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.email("Enter a valid email address.").nullable());

export const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(
    z
      .url({ protocol: /^https?$/, error: "Enter a full web address starting with https://" })
      .nullable(),
  );

export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

export const wholeNumber = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`);

export const optionalWholeNumber = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v),
    wholeNumber(label, min, max).nullable(),
  );
