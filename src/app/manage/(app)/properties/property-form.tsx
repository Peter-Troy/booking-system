"use client";

import { useActionState } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS } from "@/lib/validation/property";
import { FormFeedback, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/manage/form-parts";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type PropertyFormValues = {
  id?: string;
  name: string;
  type: string;
  description: string;
  address: string;
  mapUrl: string;
  contactPhone: string;
  contactEmail: string;
  checkInTime: string;
  checkOutTime: string;
  amenities: string;
  houseRules: string;
  cancellationPolicy: string;
};

export const EMPTY_PROPERTY: PropertyFormValues = {
  name: "",
  type: "RESORT",
  description: "",
  address: "",
  mapUrl: "",
  contactPhone: "",
  contactEmail: "",
  checkInTime: "14:00",
  checkOutTime: "12:00",
  amenities: "",
  houseRules: "",
  cancellationPolicy: "",
};

export function PropertyForm({
  action,
  initial,
  submitLabel,
  readOnly = false,
}: {
  action: Action;
  initial: PropertyFormValues;
  submitLabel: string;
  readOnly?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialFormState);

  return (
    <form action={formAction} className="grid gap-5">
      {initial.id && <input type="hidden" name="propertyId" value={initial.id} />}
      <fieldset disabled={readOnly} className="grid gap-5 disabled:opacity-80">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" name="name" state={state} defaultValue={initial.name} required maxLength={120} />
          <SelectField
            label="Type"
            name="type"
            state={state}
            defaultValue={initial.type}
            options={PROPERTY_TYPES.map((t) => ({ value: t, label: PROPERTY_TYPE_LABELS[t] }))}
          />
        </div>
        <TextAreaField
          label="Description"
          name="description"
          state={state}
          defaultValue={initial.description}
          rows={4}
          description="Shown to guests on your booking website."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Address" name="address" state={state} defaultValue={initial.address} />
          <TextField
            label="Map link (optional)"
            name="mapUrl"
            state={state}
            defaultValue={initial.mapUrl}
            type="url"
            placeholder="https://maps.google.com/…"
          />
          <TextField label="Contact phone" name="contactPhone" state={state} defaultValue={initial.contactPhone} type="tel" />
          <TextField label="Contact email" name="contactEmail" state={state} defaultValue={initial.contactEmail} type="email" />
          <TextField
            label="Check-in time"
            name="checkInTime"
            state={state}
            defaultValue={initial.checkInTime}
            type="time"
            required
            description="For rooms booked by night."
          />
          <TextField
            label="Check-out time"
            name="checkOutTime"
            state={state}
            defaultValue={initial.checkOutTime}
            type="time"
            required
          />
        </div>
        <TextAreaField
          label="Amenities"
          name="amenities"
          state={state}
          defaultValue={initial.amenities}
          rows={2}
          placeholder="Pool, Wi-Fi, Parking"
          description="Separate with commas."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextAreaField label="House rules" name="houseRules" state={state} defaultValue={initial.houseRules} rows={4} />
          <TextAreaField
            label="Cancellation policy"
            name="cancellationPolicy"
            state={state}
            defaultValue={initial.cancellationPolicy}
            rows={4}
          />
        </div>
      </fieldset>
      <FormFeedback state={state} />
      {!readOnly && (
        <div>
          <SubmitButton>{submitLabel}</SubmitButton>
        </div>
      )}
    </form>
  );
}
