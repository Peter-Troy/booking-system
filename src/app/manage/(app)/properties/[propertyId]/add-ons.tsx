"use client";

import { useActionState, useEffect, useRef } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { ADD_ON_PRICING, ADD_ON_PRICING_LABELS } from "@/lib/validation/property";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { FormFeedback, SelectField, SubmitButton, TextField } from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type AddOnRow = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  pricing: (typeof ADD_ON_PRICING)[number];
  isActive: boolean;
};

export function AddOns({
  propertyId,
  addOns,
  canEdit,
  currency,
  actions,
}: {
  propertyId: string;
  addOns: AddOnRow[];
  canEdit: boolean;
  currency: string;
  actions: { create: Action; toggle: Action; remove: Action };
}) {
  const [state, formAction] = useActionState(actions.create, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4">
      {addOns.length === 0 ? (
        <EmptyState title="No extras yet">For example an extra bed, breakfast, or a sound system.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {addOns.map((addOn) => (
            <li key={addOn.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{addOn.name}</span>
                  {!addOn.isActive && <Badge variant="secondary">Off</Badge>}
                </div>
                <div className="text-sm text-muted-foreground">
                  {addOn.price} · {ADD_ON_PRICING_LABELS[addOn.pricing].toLowerCase()}
                  {addOn.description && ` · ${addOn.description}`}
                </div>
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <ActionForm action={actions.toggle} hidden={{ addOnId: addOn.id }}>
                    <Button type="submit" variant="outline" size="sm">
                      {addOn.isActive ? "Turn off" : "Turn on"}
                    </Button>
                  </ActionForm>
                  <ActionForm action={actions.remove} hidden={{ addOnId: addOn.id }}>
                    <ConfirmSubmit confirmText={`Remove “${addOn.name}”?`}>
                      <Trash2Icon />
                      <span className="sr-only">Remove</span>
                    </ConfirmSubmit>
                  </ActionForm>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4">
          <input type="hidden" name="propertyId" value={propertyId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Extra" name="name" state={state} placeholder="Extra bed" required maxLength={80} />
            <TextField label={`Price (${currency})`} name="price" state={state} inputMode="decimal" placeholder="0.00" required />
            <SelectField
              label="Charged"
              name="pricing"
              state={state}
              defaultValue="PER_BOOKING"
              options={ADD_ON_PRICING.map((p) => ({ value: p, label: ADD_ON_PRICING_LABELS[p] }))}
            />
          </div>
          <TextField label="Note (optional)" name="description" state={state} maxLength={500} />
          <FormFeedback state={state} />
          <div>
            <SubmitButton variant="outline">
              <PlusIcon />
              Add extra
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
