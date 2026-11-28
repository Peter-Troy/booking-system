"use client";

import { useActionState, useState } from "react";
import { RefreshCwIcon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, STAFF_ROLES, type StaffRole } from "@/lib/permissions";
import { FormFeedback, SubmitButton, TextField } from "@/components/manage/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
type PropertyOption = { id: string; name: string };

function randomPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function RolePicker({ value, onChange }: { value: StaffRole; onChange: (role: StaffRole) => void }) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">Role</span>
      <div className="grid gap-2 sm:grid-cols-3">
        {STAFF_ROLES.map((role) => (
          <label
            key={role}
            className={cn("cursor-pointer rounded-lg border p-3 text-sm", value === role && "border-primary bg-primary/5")}
          >
            <input
              type="radio"
              name="role"
              value={role}
              checked={value === role}
              onChange={() => onChange(role)}
              className="sr-only"
            />
            <span className="block font-medium">{ROLE_LABELS[role]}</span>
            <span className="block text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function PropertyPicker({
  properties,
  selected,
  error,
}: {
  properties: PropertyOption[];
  selected: string[];
  error?: string;
}) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">Properties this person works at</span>
      {properties.length === 0 ? (
        <p className="text-sm text-muted-foreground">Add a property first.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {properties.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm has-checked:border-primary/40 has-checked:bg-primary/5">
              <input
                type="checkbox"
                name="propertyIds"
                value={p.id}
                defaultChecked={selected.includes(p.id)}
                className="size-4 accent-primary"
              />
              {p.name}
            </label>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function NewStaffForm({
  action,
  properties,
  suggestedPassword,
}: {
  action: Action;
  properties: PropertyOption[];
  suggestedPassword: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const [role, setRole] = useState<StaffRole>((state.values?.role as StaffRole | undefined) ?? "frontdesk");
  const [password, setPassword] = useState(suggestedPassword);

  return (
    <form action={formAction} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" name="name" state={state} required maxLength={100} />
        <TextField label="Email (used to sign in)" name="email" state={state} type="email" required />
      </div>
      <RolePicker value={role} onChange={setRole} />
      {role !== "admin" && (
        <PropertyPicker properties={properties} selected={[]} error={state.fieldErrors?.propertyIds?.[0]} />
      )}
      <div className="grid gap-2">
        <label htmlFor="password" className="text-sm font-medium">
          Starting password
        </label>
        <div className="flex gap-2">
          <Input
            id="password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={10}
            required
            className="font-mono"
            aria-invalid={state.fieldErrors?.password ? true : undefined}
          />
          <Button type="button" variant="outline" onClick={() => setPassword(randomPassword())}>
            <RefreshCwIcon />
            New
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Give this to the person privately (in person or by phone). They can change it under My account.
        </p>
        {state.fieldErrors?.password && <p className="text-sm text-destructive">{state.fieldErrors.password[0]}</p>}
      </div>
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Create account</SubmitButton>
      </div>
    </form>
  );
}

export function EditStaffForm({
  action,
  staff,
  properties,
  isSelf,
}: {
  action: Action;
  staff: { id: string; name: string; role: StaffRole; propertyIds: string[] };
  properties: PropertyOption[];
  isSelf: boolean;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const [role, setRole] = useState<StaffRole>(staff.role);

  return (
    <form action={formAction} className="grid gap-5">
      <input type="hidden" name="staffId" value={staff.id} />
      <TextField label="Full name" name="name" state={state} defaultValue={staff.name} required maxLength={100} />
      {isSelf ? (
        <>
          <input type="hidden" name="role" value={staff.role} />
          <p className="text-sm text-muted-foreground">You can&apos;t change your own role.</p>
        </>
      ) : (
        <RolePicker value={role} onChange={setRole} />
      )}
      {role !== "admin" && (
        <PropertyPicker
          properties={properties}
          selected={staff.propertyIds}
          error={state.fieldErrors?.propertyIds?.[0]}
        />
      )}
      <FormFeedback state={state} />
      <div>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );
}

export function ResetPasswordForm({ action, staffId }: { action: Action; staffId: string }) {
  const [state, formAction] = useActionState(action, initialFormState);
  const [password, setPassword] = useState("");
  return (
    <form action={formAction} className="grid gap-3">
      <input type="hidden" name="staffId" value={staffId} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="New password (at least 10 characters)"
          minLength={10}
          required
          className="font-mono"
          aria-label="New password"
        />
        <Button type="button" variant="outline" onClick={() => setPassword(randomPassword())}>
          <RefreshCwIcon />
          Generate
        </Button>
        <SubmitButton variant="secondary">Set password</SubmitButton>
      </div>
      {state.fieldErrors?.password && <p className="text-sm text-destructive">{state.fieldErrors.password[0]}</p>}
      <FormFeedback state={state} />
    </form>
  );
}
