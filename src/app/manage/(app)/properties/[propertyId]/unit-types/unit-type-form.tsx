"use client";

import { useActionState, useState } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { BOOKING_MODES, BOOKING_MODE_INFO, type BookingModeValue } from "@/lib/validation/property";
import { CheckboxField, FormFeedback, SubmitButton, TextAreaField, TextField } from "@/components/manage/form-parts";
import { cn } from "@/lib/utils";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type UnitTypeFormValues = {
  propertyId?: string;
  unitTypeId?: string;
  name: string;
  label: string;
  bookingMode: BookingModeValue;
  description: string;
  baseCapacity: string;
  maxCapacity: string;
  baseRate: string;
  weekendRate: string;
  extraPersonFee: string;
  minDuration: string;
  maxDuration: string;
  openTime: string;
  closeTime: string;
  bufferMinutes: string;
  advanceNoticeHours: string;
  bookingWindowDays: string;
  depositPercent: string;
  depositDueDays: string;
  isActive: boolean;
};

export const EMPTY_UNIT_TYPE: UnitTypeFormValues = {
  name: "",
  label: "Room",
  bookingMode: "NIGHT",
  description: "",
  baseCapacity: "2",
  maxCapacity: "2",
  baseRate: "",
  weekendRate: "",
  extraPersonFee: "",
  minDuration: "1",
  maxDuration: "",
  openTime: "08:00",
  closeTime: "22:00",
  bufferMinutes: "0",
  advanceNoticeHours: "0",
  bookingWindowDays: "365",
  depositPercent: "",
  depositDueDays: "7",
  isActive: true,
};

function Group({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 border-t pt-5 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </fieldset>
  );
}

export function UnitTypeForm({
  action,
  initial,
  currency,
  submitLabel,
  readOnly = false,
}: {
  action: Action;
  initial: UnitTypeFormValues;
  currency: string;
  submitLabel: string;
  readOnly?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const [mode, setMode] = useState<BookingModeValue>(
    (state.values?.bookingMode as BookingModeValue | undefined) ?? initial.bookingMode,
  );
  const info = BOOKING_MODE_INFO[mode];

  return (
    <form action={formAction} className="grid gap-5">
      {initial.propertyId && <input type="hidden" name="propertyId" value={initial.propertyId} />}
      {initial.unitTypeId && <input type="hidden" name="unitTypeId" value={initial.unitTypeId} />}

      <fieldset disabled={readOnly} className="grid gap-5 disabled:opacity-80">
        <Group title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Name"
              name="name"
              state={state}
              defaultValue={initial.name}
              placeholder="Deluxe Room"
              required
              maxLength={100}
            />
            <TextField
              label="What one is called"
              name="label"
              state={state}
              defaultValue={initial.label}
              placeholder="Room, Cottage, Hall…"
              required
              maxLength={40}
              description="Used in sentences like “2 Rooms available”."
            />
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">How is it booked?</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {BOOKING_MODES.map((value) => (
                <label
                  key={value}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 text-sm",
                    mode === value && "border-primary bg-primary/5",
                  )}
                >
                  <input
                    type="radio"
                    name="bookingMode"
                    value={value}
                    defaultChecked={mode === value}
                    onChange={() => setMode(value)}
                    className="sr-only"
                  />
                  <span className="block font-medium">{BOOKING_MODE_INFO[value].label}</span>
                  <span className="block text-muted-foreground">{BOOKING_MODE_INFO[value].description}</span>
                </label>
              ))}
            </div>
          </div>

          <TextAreaField
            label="Description"
            name="description"
            state={state}
            defaultValue={initial.description}
            description="Shown to guests: size, beds, view, what's included."
          />
        </Group>

        <Group title="Guests">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Guests included in the price"
              name="baseCapacity"
              state={state}
              defaultValue={initial.baseCapacity}
              type="number"
              min={1}
              required
            />
            <TextField
              label="Maximum guests"
              name="maxCapacity"
              state={state}
              defaultValue={initial.maxCapacity}
              type="number"
              min={1}
              required
            />
          </div>
        </Group>

        <Group title="Prices" description={`In ${currency}. Holiday and peak-season prices are added below, after saving.`}>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label={`Price per ${info.one}`}
              name="baseRate"
              state={state}
              defaultValue={initial.baseRate}
              inputMode="decimal"
              placeholder="0.00"
              required
            />
            <TextField
              label={`Weekend price per ${info.one}`}
              name="weekendRate"
              state={state}
              defaultValue={initial.weekendRate}
              inputMode="decimal"
              placeholder="Same as normal"
              description="Leave empty to use the normal price."
            />
            <TextField
              label={`Extra guest, per ${info.one}`}
              name="extraPersonFee"
              state={state}
              defaultValue={initial.extraPersonFee}
              inputMode="decimal"
              placeholder="0.00"
              description="For each guest above the included number."
            />
          </div>
        </Group>

        <Group title="Booking rules">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={`Minimum ${info.many}`}
              name="minDuration"
              state={state}
              defaultValue={initial.minDuration}
              type="number"
              min={1}
              required
            />
            <TextField
              label={`Maximum ${info.many}`}
              name="maxDuration"
              state={state}
              defaultValue={initial.maxDuration}
              type="number"
              min={1}
              placeholder="No limit"
            />
            {mode !== "NIGHT" && (
              <>
                <TextField
                  label="Opens at"
                  name="openTime"
                  state={state}
                  defaultValue={initial.openTime}
                  type="time"
                  required
                />
                <TextField
                  label="Closes at"
                  name="closeTime"
                  state={state}
                  defaultValue={initial.closeTime}
                  type="time"
                  required
                  description="A time before the opening time means it closes the next day (e.g. 2:00 AM)."
                />
              </>
            )}
            <TextField
              label="Cleanup time between bookings (minutes)"
              name="bufferMinutes"
              state={state}
              defaultValue={initial.bufferMinutes}
              type="number"
              min={0}
              required
            />
            <TextField
              label="Advance notice for online bookings (hours)"
              name="advanceNoticeHours"
              state={state}
              defaultValue={initial.advanceNoticeHours}
              type="number"
              min={0}
              required
              description="0 means same-day requests are allowed."
            />
            <TextField
              label="How far ahead guests can book (days)"
              name="bookingWindowDays"
              state={state}
              defaultValue={initial.bookingWindowDays}
              type="number"
              min={1}
              required
            />
            <TextField
              label="Deposit to confirm (%)"
              name="depositPercent"
              state={state}
              defaultValue={initial.depositPercent}
              inputMode="decimal"
              placeholder="No deposit"
              description="Bookings stay pending until this share of the price is paid. Leave empty for none."
            />
            <TextField
              label="Deposit due within (days)"
              name="depositDueDays"
              state={state}
              defaultValue={initial.depositDueDays}
              type="number"
              min={0}
              max={365}
            />
          </div>
          <CheckboxField
            label="Bookable"
            name="isActive"
            state={state}
            defaultChecked={initial.isActive}
            description="Untick to stop new bookings for this type without deleting it."
          />
        </Group>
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
