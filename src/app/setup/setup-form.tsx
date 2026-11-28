"use client";

import { useActionState } from "react";
import { initialFormState } from "@/lib/form";
import { FormFeedback, SelectField, SubmitButton, TextField } from "@/components/manage/form-parts";
import { createFirstAdmin } from "./actions";

type Option = { value: string; label: string };

export function SetupForm({ currencies, timeZones, locales }: { currencies: Option[]; timeZones: Option[]; locales: Option[] }) {
  const [state, action] = useActionState(createFirstAdmin, initialFormState);
  return (
    <form action={action} className="grid gap-4">
      <TextField
        label="Setup code"
        name="token"
        state={state}
        type="password"
        required
        description="The SETUP_TOKEN value set on the server."
      />
      <TextField label="Business name" name="businessName" state={state} required maxLength={120} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Your name" name="name" state={state} required maxLength={100} />
        <TextField label="Your email" name="email" type="email" state={state} required />
      </div>
      <TextField label="Password" name="password" type="password" state={state} required minLength={10} autoComplete="new-password" />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Currency" name="currency" state={state} defaultValue="USD" options={currencies} />
        <SelectField label="Number & date format" name="locale" state={state} defaultValue="en-US" options={locales} />
        <SelectField label="Time zone" name="timeZone" state={state} defaultValue="UTC" options={timeZones} />
      </div>
      <FormFeedback state={state} />
      <SubmitButton>Create admin account</SubmitButton>
    </form>
  );
}
