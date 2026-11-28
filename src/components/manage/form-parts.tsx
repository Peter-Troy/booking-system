"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import type { FormState } from "@/lib/form";

/** Submit button that shows a spinner while the form is saving. */
export function SubmitButton({
  children,
  pendingText = "Saving…",
  variant,
  size,
  className,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  size?: "default" | "sm" | "lg" | "xs";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} variant={variant} size={size} className={className}>
      {pending && <Loader2Icon className="animate-spin" />}
      {pending ? pendingText : children}
    </Button>
  );
}

/** Shows the result of a form: a toast on success, a message box on error. */
export function FormFeedback({ state }: { state: FormState }) {
  const lastShown = useRef<FormState | null>(null);
  useEffect(() => {
    if (state.status === "success" && state.message && lastShown.current !== state) {
      lastShown.current = state;
      toast.success(state.message);
    }
  }, [state]);

  if (state.status !== "error" || !state.message) return null;
  return (
    <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {state.message}
    </div>
  );
}

type FieldProps = {
  label: string;
  name: string;
  state: FormState;
  description?: ReactNode;
  className?: string;
};

function errorsFor(state: FormState, name: string) {
  const messages = state.fieldErrors?.[name];
  return messages?.length ? messages.map((message) => ({ message })) : undefined;
}

/** Value to show in a field: what was typed (after an error), else the saved value. */
function shownValue(state: FormState, name: string, fallback: string | number | null | undefined) {
  return state.values?.[name] ?? (fallback === null || fallback === undefined ? "" : String(fallback));
}

export function TextField({
  label,
  name,
  state,
  description,
  className,
  defaultValue,
  ...inputProps
}: FieldProps & {
  defaultValue?: string | number | null;
} & Omit<React.ComponentProps<"input">, "name" | "defaultValue">) {
  const errors = errorsFor(state, name);
  return (
    <Field data-invalid={errors ? true : undefined} className={className}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input
        id={name}
        name={name}
        defaultValue={shownValue(state, name, defaultValue)}
        aria-invalid={errors ? true : undefined}
        {...inputProps}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError errors={errors} />
    </Field>
  );
}

export function TextAreaField({
  label,
  name,
  state,
  description,
  className,
  defaultValue,
  rows = 3,
  placeholder,
}: FieldProps & { defaultValue?: string | null; rows?: number; placeholder?: string }) {
  const errors = errorsFor(state, name);
  return (
    <Field data-invalid={errors ? true : undefined} className={className}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Textarea
        id={name}
        name={name}
        rows={rows}
        placeholder={placeholder}
        defaultValue={shownValue(state, name, defaultValue)}
        aria-invalid={errors ? true : undefined}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError errors={errors} />
    </Field>
  );
}

export function SelectField({
  label,
  name,
  state,
  description,
  className,
  defaultValue,
  options,
  onChange,
}: FieldProps & {
  defaultValue?: string | null;
  options: { value: string; label: string }[];
  onChange?: (value: string) => void;
}) {
  const errors = errorsFor(state, name);
  return (
    <Field data-invalid={errors ? true : undefined} className={className}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <NativeSelect
        id={name}
        name={name}
        className="w-full"
        defaultValue={shownValue(state, name, defaultValue)}
        aria-invalid={errors ? true : undefined}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError errors={errors} />
    </Field>
  );
}

/** A plain checkbox (posts "on" when ticked), styled to match the form. */
export function CheckboxField({
  label,
  name,
  state,
  description,
  defaultChecked,
  value,
}: FieldProps & { defaultChecked?: boolean; value?: string }) {
  const typed = state.values ? state.values[name] !== undefined : undefined;
  const checked = typed ?? defaultChecked ?? false;
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:border-primary/40 has-checked:bg-primary/5">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={checked}
        className="mt-0.5 size-4 accent-primary"
      />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-sm text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}
