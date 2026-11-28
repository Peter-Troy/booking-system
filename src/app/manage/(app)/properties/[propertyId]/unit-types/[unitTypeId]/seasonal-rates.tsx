"use client";

import { useActionState, useEffect, useRef } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { FormFeedback, SubmitButton, TextField } from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type SeasonalRateRow = {
  id: string;
  name: string;
  dates: string;
  rate: string;
  weekendRate: string | null;
};

export function SeasonalRates({
  unitTypeId,
  rates,
  per,
  currency,
  canEdit,
  actions,
}: {
  unitTypeId: string;
  rates: SeasonalRateRow[];
  per: string;
  currency: string;
  canEdit: boolean;
  actions: { add: Action; remove: Action };
}) {
  const [state, formAction] = useActionState(actions.add, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4">
      {rates.length === 0 ? (
        <EmptyState title="No special prices">
          Add higher or lower prices for holidays and peak or low season.
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rates.map((rate) => (
            <li key={rate.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{rate.name}</div>
                <div className="text-sm text-muted-foreground">
                  {rate.dates} · {rate.rate} / {per}
                  {rate.weekendRate && ` · weekends ${rate.weekendRate}`}
                </div>
              </div>
              {canEdit && (
                <ActionForm action={actions.remove} hidden={{ rateId: rate.id }}>
                  <ConfirmSubmit confirmText={`Remove the special price “${rate.name}”?`}>
                    <Trash2Icon />
                    <span className="sr-only">Remove</span>
                  </ConfirmSubmit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4">
          <input type="hidden" name="unitTypeId" value={unitTypeId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Name" name="name" state={state} placeholder="Christmas & New Year" required maxLength={80} />
            <TextField label="From" name="startDate" state={state} type="date" required />
            <TextField label="Until (last day)" name="endDate" state={state} type="date" required />
            <TextField
              label={`Price per ${per} (${currency})`}
              name="rate"
              state={state}
              inputMode="decimal"
              placeholder="0.00"
              required
            />
            <TextField
              label={`Weekend price per ${per}`}
              name="weekendRate"
              state={state}
              inputMode="decimal"
              placeholder="Same as above"
            />
          </div>
          <FormFeedback state={state} />
          <div>
            <SubmitButton variant="outline">
              <PlusIcon />
              Add special price
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
