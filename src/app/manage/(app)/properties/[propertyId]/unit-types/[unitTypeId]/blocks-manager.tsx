"use client";

import { useActionState, useEffect, useRef } from "react";
import { BanIcon, Trash2Icon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { FormFeedback, SelectField, SubmitButton, TextField } from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type BlockRow = { id: string; unitName: string; period: string; reason: string };

export function BlocksManager({
  units,
  blocks,
  canEdit,
  today,
  actions,
}: {
  units: { id: string; name: string }[];
  blocks: BlockRow[];
  canEdit: boolean;
  today: string;
  actions: { create: Action; remove: Action };
}) {
  const [state, formAction] = useActionState(actions.create, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4">
      {blocks.length === 0 ? (
        <EmptyState title="No blocked dates">Block a unit for repairs, owner use, or a booking taken elsewhere.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {blocks.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <BanIcon className="size-4 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <span className="font-medium">{b.unitName}</span> · {b.period}
                <div className="text-muted-foreground">{b.reason}</div>
              </div>
              {canEdit && (
                <ActionForm action={actions.remove} hidden={{ blockId: b.id }}>
                  <ConfirmSubmit confirmText="Remove this block? The dates become bookable again.">
                    <Trash2Icon />
                    <span className="sr-only">Remove block</span>
                  </ConfirmSubmit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && units.length > 0 && (
        <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <SelectField label="Unit" name="unitId" state={state} options={units.map((u) => ({ value: u.id, label: u.name }))} />
            <TextField label="From" name="startDate" type="date" state={state} defaultValue={today} required />
            <TextField label="Until (last day)" name="endDate" type="date" state={state} defaultValue={today} required />
            <TextField label="Reason" name="reason" state={state} placeholder="Repairs, owner staying…" required maxLength={120} />
          </div>
          <FormFeedback state={state} />
          <div>
            <SubmitButton variant="outline">Block dates</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
