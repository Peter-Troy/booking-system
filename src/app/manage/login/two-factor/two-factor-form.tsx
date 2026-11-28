"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";

export function TwoFactorForm() {
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const trustDevice = form.get("trustDevice") === "on";
    setError(null);

    startTransition(async () => {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
        : await authClient.twoFactor.verifyTotp({ code, trustDevice });
      if (result.error) {
        setError(
          result.error.status === 429
            ? "Too many attempts. Please wait a minute and try again."
            : "That code didn't work. Check it and try again.",
        );
        return;
      }
      // A full page load starts the signed-in session with nothing cached from before.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/manage";
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field>
        <FieldLabel htmlFor="code">{useBackup ? "Backup code" : "Code"}</FieldLabel>
        <Input
          id="code"
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={useBackup ? "text" : "numeric"}
          placeholder={useBackup ? "xxxxx-xxxxx" : "123456"}
        />
        {useBackup && <FieldDescription>Each backup code works once.</FieldDescription>}
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="trustDevice" className="size-4 accent-primary" />
        Trust this device for 30 days
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2Icon className="animate-spin" />}
        Continue
      </Button>
      <div className="flex justify-between text-xs">
        <button type="button" className="text-muted-foreground underline" onClick={() => setUseBackup(!useBackup)}>
          {useBackup ? "Use authenticator code" : "Use a backup code"}
        </button>
        <Link href="/manage/login" className="text-muted-foreground underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
