"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { CheckboxField, FormFeedback, SubmitButton, TextField } from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type UnitRow = { id: string; name: string; notes: string | null; isActive: boolean };

function UnitEditor({ unit, update, onDone }: { unit: UnitRow; update: Action; onDone: () => void }) {
  const [state, formAction] = useActionState(update, initialFormState);
  useEffect(() => {
    if (state.status === "success") onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} className="grid gap-3 p-3 sm:grid-cols-[1fr_2fr] sm:items-start">
      <input type="hidden" name="unitId" value={unit.id} />
      <TextField label="Name" name="name" state={state} defaultValue={unit.name} required maxLength={40} />
      <TextField label="Staff note (optional)" name="notes" state={state} defaultValue={unit.notes} maxLength={500} />
      <div className="sm:col-span-2">
        <CheckboxField
          label="Available for booking"
          name="isActive"
          state={state}
          defaultChecked={unit.isActive}
          description="Untick while it's being repaired or not in use."
        />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <SubmitButton size="sm">Save</SubmitButton>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <div className="sm:col-span-2">
        <FormFeedback state={state} />
      </div>
    </form>
  );
}

export function UnitsManager({
  unitTypeId,
  label,
  units,
  canEdit,
  actions,
}: {
  unitTypeId: string;
  label: string;
  units: UnitRow[];
  canEdit: boolean;
  actions: { add: Action; update: Action; archive: Action };
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [state, formAction] = useActionState(actions.add, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4">
      {units.length === 0 ? (
        <EmptyState title={`No ${label.toLowerCase()}s yet`}>
          Add each one guests can book, e.g. room numbers 101, 102, 103.
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {units.map((unit) =>
            editing === unit.id ? (
              <li key={unit.id} className="bg-muted/30">
                <UnitEditor unit={unit} update={actions.update} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={unit.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{unit.name}</span>
                    {!unit.isActive && <Badge variant="secondary">Not available</Badge>}
                  </div>
                  {unit.notes && <div className="text-sm text-muted-foreground">{unit.notes}</div>}
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditing(unit.id)}>
                      <PencilIcon />
                      Edit
                    </Button>
                    <ActionForm action={actions.archive} hidden={{ unitId: unit.id }}>
                      <ConfirmSubmit confirmText={`Remove “${unit.name}”? Past bookings keep their history.`}>
                        <Trash2Icon />
                        <span className="sr-only">Remove</span>
                      </ConfirmSubmit>
                    </ActionForm>
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}

      {canEdit && (
        <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4">
          <input type="hidden" name="unitTypeId" value={unitTypeId} />
          <TextField
            label={`Add ${label.toLowerCase()}s`}
            name="names"
            state={state}
            placeholder="101, 102, 103"
            required
            description="Type one name, or several separated by commas."
          />
          <FormFeedback state={state} />
          <div>
            <SubmitButton variant="outline">
              <PlusIcon />
              Add
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
