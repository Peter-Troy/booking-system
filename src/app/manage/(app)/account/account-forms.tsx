"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";

function errorMessage(error: { message?: string; status?: number } | null | undefined, fallback: string) {
  if (!error) return fallback;
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  return error.message || fallback;
}

export function ProfileForm({ name }: { name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get("name") ?? "").trim();
        if (!value) return toast.error("Please enter your name.");
        startTransition(async () => {
          const { error } = await authClient.updateUser({ name: value });
          if (error) return void toast.error(errorMessage(error, "Couldn't save your name."));
          toast.success("Name saved.");
          router.refresh();
        });
      }}
    >
      <Field className="flex-1">
        <FieldLabel htmlFor="name">Your name</FieldLabel>
        <Input id="name" name="name" defaultValue={name} maxLength={100} required />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2Icon className="animate-spin" />}
        Save
      </Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const currentPassword = String(data.get("currentPassword") ?? "");
        const newPassword = String(data.get("newPassword") ?? "");
        const confirm = String(data.get("confirmPassword") ?? "");
        setError(null);
        if (newPassword.length < 10) return setError("The new password must be at least 10 characters.");
        if (newPassword !== confirm) return setError("The two new passwords don't match.");

        startTransition(async () => {
          const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
          if (result.error) return setError(errorMessage(result.error, "Couldn't change the password."));
          form.reset();
          toast.success("Password changed. You've been signed out on your other devices.");
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="currentPassword">Current password</FieldLabel>
          <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="newPassword">New password</FieldLabel>
          <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="confirmPassword">New password again</FieldLabel>
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          Change password
        </Button>
      </div>
    </form>
  );
}

type SetupStep = { qr: string; secret: string; backupCodes: string[] };

export function TwoFactorPanel({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<SetupStep | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

  function startSetup(password: string) {
    setError(null);
    startTransition(async () => {
      const result = await authClient.twoFactor.enable({ password });
      if (result.error || !result.data) return setError(errorMessage(result.error, "Couldn't start the setup."));
      if (result.data.method !== "totp") return setError("Couldn't start the authenticator-app setup.");
      const { totpURI, backupCodes } = result.data;
      const secret = new URL(totpURI).searchParams.get("secret") ?? "";
      setSetup({ qr: await QRCode.toDataURL(totpURI, { margin: 1, width: 200 }), secret, backupCodes });
    });
  }

  function confirmSetup(code: string) {
    setError(null);
    startTransition(async () => {
      const result = await authClient.twoFactor.verifyTotp({ code });
      if (result.error) return setError("That code didn't work. Check the time on your phone and try again.");
      toast.success("2-step login is on.");
      setSetup(null);
      router.refresh();
    });
  }

  function turnOff(password: string) {
    setError(null);
    startTransition(async () => {
      const result = await authClient.twoFactor.disable({ password });
      if (result.error) return setError(errorMessage(result.error, "Couldn't turn off 2-step login."));
      toast.success("2-step login is off.");
      router.refresh();
    });
  }

  function regenerateCodes(password: string) {
    setError(null);
    startTransition(async () => {
      const result = await authClient.twoFactor.generateBackupCodes({ password });
      if (result.error || !result.data) return setError(errorMessage(result.error, "Couldn't create new codes."));
      setNewCodes(result.data.backupCodes);
    });
  }

  const passwordForm = (label: string, onPassword: (password: string) => void, variant: "default" | "outline" | "destructive" = "default") => (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get("password") ?? "");
        onPassword(password);
      }}
    >
      <Field className="flex-1">
        <FieldLabel>Your password</FieldLabel>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" variant={variant} disabled={pending}>
        {pending && <Loader2Icon className="animate-spin" />}
        {label}
      </Button>
    </form>
  );

  const codesList = (codes: string[]) => (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Backup codes: each works once, if you lose your phone. Save them somewhere safe.</p>
      <ul className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-3 font-mono text-sm sm:grid-cols-5">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  );

  if (setup) {
    return (
      <div className="grid gap-5">
        <ol className="grid gap-4 text-sm">
          <li className="grid gap-2">
            <span className="font-medium">1. Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…)</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- generated QR code */}
            <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} className="rounded-lg border bg-white p-2" />
            <span className="text-muted-foreground">
              Can&apos;t scan? Enter this key instead: <code className="font-mono">{setup.secret}</code>
            </span>
          </li>
          <li className="grid gap-2">{codesList(setup.backupCodes)}</li>
          <li className="grid gap-2">
            <span className="font-medium">3. Enter the 6-digit code from the app to finish</span>
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault();
                confirmSetup(String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, ""));
              }}
            >
              <Input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required className="sm:max-w-40" />
              <Button type="submit" disabled={pending}>
                {pending && <Loader2Icon className="animate-spin" />}
                Turn on
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSetup(null)}>
                Cancel
              </Button>
            </form>
          </li>
        </ol>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {enabled ? (
        <>
          <p className="flex items-center gap-2 text-sm">
            <ShieldCheckIcon className="size-5 text-emerald-600" />
            2-step login is on. You&apos;ll enter a code from your phone when signing in on a new device.
          </p>
          {newCodes && codesList(newCodes)}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <span className="text-sm font-medium">New backup codes</span>
              {passwordForm("Create new codes", regenerateCodes, "outline")}
            </div>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Turn off 2-step login</span>
              {passwordForm("Turn off", turnOff, "destructive")}
            </div>
          </div>
        </>
      ) : (
        <>
          <FieldDescription>
            Besides your password, you&apos;ll enter a 6-digit code from an app on your phone. This stops someone who
            learns your password from signing in.
          </FieldDescription>
          {passwordForm("Set up 2-step login", startSetup)}
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
