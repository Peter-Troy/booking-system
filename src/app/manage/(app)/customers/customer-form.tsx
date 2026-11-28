"use client";

import { useActionState } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { FormFeedback, SubmitButton, TextAreaField, TextField } from "@/components/manage/form-parts";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function CustomerForm({
  action,
  customer,
}: {
  action: Action;
  customer: { id: string; name: string; phone: string; email: string | null; notes: string | null };
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="customerId" value={customer.id} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Name" name="name" state={state} defaultValue={customer.name} required maxLength={120} />
        <TextField label="Phone" name="phone" type="tel" state={state} defaultValue={customer.phone} required />
        <TextField label="Email" name="email" type="email" state={state} defaultValue={customer.email} />
      </div>
      <TextAreaField
        label="Staff notes"
        name="notes"
        state={state}
        defaultValue={customer.notes}
        description="Only staff see this, e.g. preferences or allergies."
      />
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );
}
