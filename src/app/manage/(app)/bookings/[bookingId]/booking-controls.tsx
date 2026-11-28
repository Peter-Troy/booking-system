"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { toast } from "sonner";
import { initialFormState, type FormState } from "@/lib/form";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { FormFeedback, SelectField, SubmitButton, TextField } from "@/components/manage/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/validation/booking";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Buttons for the next steps of a booking. Cancelling and declining ask for a reason. */
export function StatusActions({
  bookingId,
  actions,
  changeStatus,
}: {
  bookingId: string;
  actions: { to: string; label: string; needsReason: boolean; destructive: boolean }[];
  changeStatus: Action;
}) {
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [state, formAction] = useActionState(changeStatus, initialFormState);
  const shown = useRef<FormState | null>(null);
  // Close the reason box once the change has gone through.
  const [handled, setHandled] = useState(state);
  if (handled !== state) {
    setHandled(state);
    if (state.status === "success") setReasonFor(null);
  }
  useEffect(() => {
    if (shown.current === state || !state.message) return;
    shown.current = state;
    if (state.status === "success") toast.success(state.message);
    if (state.status === "error") toast.error(state.message);
  }, [state]);

  if (actions.length === 0) return null;
  const pending = actions.find((a) => a.to === reasonFor);

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) =>
          a.needsReason ? (
            <Button key={a.to} type="button" variant="outline" onClick={() => setReasonFor(a.to)}>
              {a.label}
            </Button>
          ) : (
            <form key={a.to} action={formAction}>
              <input type="hidden" name="bookingId" value={bookingId} />
              <input type="hidden" name="to" value={a.to} />
              {a.destructive ? (
                <ConfirmSubmit confirmText={`${a.label}?`} size="default">
                  {a.label}
                </ConfirmSubmit>
              ) : (
                <SubmitButton pendingText="Saving…">{a.label}</SubmitButton>
              )}
            </form>
          ),
        )}
      </div>
      {pending && (
        <form action={formAction} className="flex flex-col gap-2 rounded-lg border border-dashed p-3 sm:flex-row">
          <input type="hidden" name="bookingId" value={bookingId} />
          <input type="hidden" name="to" value={pending.to} />
          <Input name="reason" placeholder="Reason (e.g. guest called to cancel)" required autoFocus aria-label="Reason" />
          <SubmitButton variant="destructive" pendingText="Saving…">
            {pending.label}
          </SubmitButton>
          <Button type="button" variant="ghost" onClick={() => setReasonFor(null)}>
            Keep booking
          </Button>
        </form>
      )}
    </div>
  );
}

export function PaymentForm({
  bookingId,
  balance,
  fullyPaid,
  currency,
  today,
  action,
}: {
  bookingId: string;
  balance: string;
  fullyPaid: boolean;
  currency: string;
  today: string;
  action: Action;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  // Stays on the page when the balance reaches zero, so the confirmation still shows.
  if (fullyPaid) {
    return (
      <>
        <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckIcon className="size-4" />
          Fully paid
        </p>
        <FormFeedback state={state} />
      </>
    );
  }
  return (
    <form action={formAction} className="grid gap-3 rounded-lg border border-dashed p-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <div className="grid gap-3 sm:grid-cols-4">
        <TextField label={`Amount (${currency})`} name="amount" state={state} defaultValue={balance} inputMode="decimal" required />
        <SelectField
          label="Paid by"
          name="method"
          state={state}
          defaultValue="CASH"
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
        />
        <TextField label="Reference (optional)" name="reference" state={state} placeholder="Receipt or transfer no." />
        <TextField label="Date" name="paidOn" type="date" state={state} defaultValue={today} required />
      </div>
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Record payment</SubmitButton>
      </div>
    </form>
  );
}

export function VoidPaymentButton({ paymentId, action }: { paymentId: string; action: Action }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="ghost" size="xs" onClick={() => setOpen(true)}>
        Void
      </Button>
    );
  }
  return (
    <ActionForm action={action} hidden={{ paymentId }} className="flex gap-1">
      <Input name="reason" placeholder="Why?" required className="h-7 w-36" aria-label="Reason for voiding" />
      <ConfirmSubmit confirmText="Void this payment? It stays on record but no longer counts." size="xs">
        Void
      </ConfirmSubmit>
    </ActionForm>
  );
}

export function MoveUnitForm({
  itemId,
  units,
  action,
}: {
  itemId: string;
  units: { id: string; name: string }[];
  action: Action;
}) {
  if (units.length === 0) return <span className="text-xs text-muted-foreground">No other free units</span>;
  return (
    <ActionForm action={action} hidden={{ itemId }} className="flex gap-1">
      <NativeSelect name="unitId" size="sm" aria-label="Move to">
        {units.map((u) => (
          <NativeSelectOption key={u.id} value={u.id}>
            {u.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline" size="sm">
        Move
      </Button>
    </ActionForm>
  );
}

export function GuestLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input value={url} readOnly className="font-mono text-xs" aria-label="Guest's confirmation link" onFocus={(e) => e.target.select()} />
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 text-sm underline-offset-4 hover:underline">
        <ExternalLinkIcon className="size-4" />
        Open
      </a>
    </div>
  );
}

/** For pending bookings: give more time, or (for online requests) decline and block a fake sender. */
export function HoldTools({
  bookingId,
  online,
  defaultDate,
  defaultTime,
  extendAction,
  blockAction,
}: {
  bookingId: string;
  online: boolean;
  defaultDate: string;
  defaultTime: string;
  extendAction: Action;
  blockAction: Action;
}) {
  const [open, setOpen] = useState<"extend" | null>(null);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(open === "extend" ? null : "extend")}>
          Extend hold
        </Button>
        {online && (
          <ActionForm action={blockAction} hidden={{ bookingId, reason: "Blocked sender" }}>
            <ConfirmSubmit
              confirmText="Decline this request and block this phone number and email from sending more online requests?"
              size="sm"
            >
              Decline &amp; block sender
            </ConfirmSubmit>
          </ActionForm>
        )}
      </div>
      {open === "extend" && (
        <ActionForm action={extendAction} hidden={{ bookingId }} className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs">
            Hold until
            <Input type="date" name="holdDate" defaultValue={defaultDate} required className="h-8 w-40 bg-background" />
          </label>
          <label className="grid gap-1 text-xs">
            Time
            <Input type="time" name="holdTime" defaultValue={defaultTime} required className="h-8 w-28 bg-background" />
          </label>
          <SubmitButton size="sm" pendingText="Saving…">
            Save new hold
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
