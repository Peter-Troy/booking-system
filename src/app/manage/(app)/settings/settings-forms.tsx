"use client";

import { useActionState, useEffect, useRef } from "react";
import { PlusIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { WEEKDAYS } from "@/lib/time";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import {
  CheckboxField,
  FormFeedback,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
type Option = { value: string; label: string };

export function BusinessForm({
  action,
  initial,
}: {
  action: Action;
  initial: Record<
    "businessName" | "tagline" | "contactEmail" | "contactPhone" | "address" | "websiteUrl" | "facebookUrl" | "instagramUrl" | "primaryColor",
    string
  >;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Business name" name="businessName" state={state} defaultValue={initial.businessName} required maxLength={120} />
        <TextField label="Tagline (optional)" name="tagline" state={state} defaultValue={initial.tagline} maxLength={160} placeholder="Beach resorts and event places" />
        <TextField label="Contact email" name="contactEmail" state={state} defaultValue={initial.contactEmail} type="email" />
        <TextField label="Contact phone" name="contactPhone" state={state} defaultValue={initial.contactPhone} type="tel" />
      </div>
      <TextField label="Address" name="address" state={state} defaultValue={initial.address} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Website" name="websiteUrl" state={state} defaultValue={initial.websiteUrl} type="url" placeholder="https://" />
        <TextField label="Facebook page" name="facebookUrl" state={state} defaultValue={initial.facebookUrl} type="url" placeholder="https://facebook.com/…" />
        <TextField label="Instagram" name="instagramUrl" state={state} defaultValue={initial.instagramUrl} type="url" placeholder="https://instagram.com/…" />
      </div>
      <TextField
        label="Brand colour"
        name="primaryColor"
        state={state}
        defaultValue={initial.primaryColor}
        type="color"
        className="max-w-40"
        description="Used on your booking website."
      />
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save business details</SubmitButton>
      </div>
    </form>
  );
}

export function LogoForm({
  logoUrl,
  uploadAction,
  removeAction,
}: {
  logoUrl: string | null;
  uploadAction: Action;
  removeAction: Action;
}) {
  const [state, formAction] = useActionState(uploadAction, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
      <div className="flex size-28 items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo is already resized on upload
          <img src={logoUrl} alt="Logo" className="h-full w-full object-contain" />
        ) : (
          <span className="text-xs text-muted-foreground">No logo</span>
        )}
      </div>
      <div className="grid gap-3">
        <form ref={formRef} action={formAction} className="flex flex-col gap-2 sm:flex-row">
          <Input name="logo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required aria-label="Logo file" />
          <SubmitButton variant="outline" pendingText="Uploading…">
            <UploadIcon />
            Upload logo
          </SubmitButton>
        </form>
        <FormFeedback state={state} />
        {logoUrl && (
          <ActionForm action={removeAction} hidden={{}}>
            <ConfirmSubmit confirmText="Remove the logo?" variant="ghost">
              Remove logo
            </ConfirmSubmit>
          </ActionForm>
        )}
      </div>
    </div>
  );
}

export function RegionalForm({
  action,
  initial,
  currencies,
  locales,
  timeZones,
  hasPrices,
}: {
  action: Action;
  initial: { currency: string; locale: string; timeZone: string };
  currencies: Option[];
  locales: Option[];
  timeZones: Option[];
  hasPrices: boolean;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Currency" name="currency" state={state} defaultValue={initial.currency} options={currencies} />
        <SelectField
          label="Number & date format"
          name="locale"
          state={state}
          defaultValue={initial.locale}
          options={locales}
        />
        <SelectField label="Time zone" name="timeZone" state={state} defaultValue={initial.timeZone} options={timeZones} />
      </div>
      {hasPrices && (
        <p className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Changing the currency does not convert prices you&apos;ve already entered. Check your prices after changing it.
        </p>
      )}
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );
}

function DayPicker({ name, selected, label }: { name: string; selected: number[]; label: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {WEEKDAYS.map((day) => (
          <label
            key={day.value}
            className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary/40 has-checked:bg-primary/5"
          >
            <input
              type="checkbox"
              name={name}
              value={day.value}
              defaultChecked={selected.includes(day.value)}
              className="size-4 accent-primary"
            />
            {day.short}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PricingForm({
  action,
  weekendNights,
  weekendDays,
}: {
  action: Action;
  weekendNights: number[];
  weekendDays: number[];
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="grid gap-5">
      <DayPicker
        name="weekendNights"
        selected={weekendNights}
        label="Weekend nights (by check-in day) — usually Friday and Saturday"
      />
      <DayPicker name="weekendDays" selected={weekendDays} label="Weekend days for cottages and event spaces — usually Saturday and Sunday" />
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save weekend days</SubmitButton>
      </div>
    </form>
  );
}

export function OnlineBookingForm({
  action,
  initial,
}: {
  action: Action;
  initial: { holdHours: number; cancelCutoffHours: number; maxOpenRequests: number; onlineRequests: boolean };
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="grid gap-4">
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
        <input
          type="checkbox"
          name="onlineRequests"
          defaultChecked={state.values ? state.values.onlineRequests === "on" : initial.onlineRequests}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          <span className="font-medium">Take booking requests on the website</span>
          <span className="block text-muted-foreground">
            When off, guests can still see your properties and prices, and are asked to call or message you to book.
          </span>
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Hold requests for (hours)"
          name="holdHours"
          state={state}
          defaultValue={initial.holdHours}
          type="number"
          min={1}
          max={168}
          required
          description="If staff don't confirm in time, the dates open up again."
        />
        <TextField
          label="Guests can cancel until (hours before)"
          name="cancelCutoffHours"
          state={state}
          defaultValue={initial.cancelCutoffHours}
          type="number"
          min={0}
          max={720}
          required
        />
        <TextField
          label="Open requests per guest"
          name="maxOpenRequests"
          state={state}
          defaultValue={initial.maxOpenRequests}
          type="number"
          min={1}
          max={10}
          required
          description="Stops one person from blocking many dates."
        />
      </div>
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );
}

export type FeeRow = { id: string; name: string; amount: string; inclusive: boolean; isActive: boolean };

export function FeesManager({
  fees,
  currency,
  actions,
}: {
  fees: FeeRow[];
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
      {fees.length === 0 ? (
        <EmptyState title="No taxes or fees">Add VAT, a service charge, or a fixed cleaning fee if you charge one.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {fees.map((fee) => (
            <li key={fee.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{fee.name}</span>
                  {!fee.isActive && <Badge variant="secondary">Off</Badge>}
                </div>
                <div className="text-sm text-muted-foreground">
                  {fee.amount} · {fee.inclusive ? "already included in prices" : "added on top of the price"}
                </div>
              </div>
              <div className="flex gap-2">
                <ActionForm action={actions.toggle} hidden={{ feeId: fee.id }}>
                  <Button type="submit" variant="outline" size="sm">
                    {fee.isActive ? "Turn off" : "Turn on"}
                  </Button>
                </ActionForm>
                <ActionForm action={actions.remove} hidden={{ feeId: fee.id }}>
                  <ConfirmSubmit confirmText={`Remove “${fee.name}”?`}>
                    <Trash2Icon />
                    <span className="sr-only">Remove</span>
                  </ConfirmSubmit>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="Name" name="name" state={state} placeholder="VAT, Service charge…" required maxLength={60} />
          <SelectField
            label="Type"
            name="type"
            state={state}
            defaultValue="PERCENT"
            options={[
              { value: "PERCENT", label: "Percentage of the price" },
              { value: "FIXED", label: `Fixed amount per booking (${currency})` },
            ]}
          />
          <TextField label="Amount" name="amount" state={state} inputMode="decimal" placeholder="12" required />
        </div>
        <CheckboxField
          label="Already included in my prices"
          name="inclusive"
          state={state}
          description="Tick if your prices already include this (e.g. VAT-inclusive prices). Guests then see “includes …”."
        />
        <FormFeedback state={state} />
        <div>
          <SubmitButton variant="outline">
            <PlusIcon />
            Add fee
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
