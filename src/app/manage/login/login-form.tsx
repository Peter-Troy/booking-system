"use client";

import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError(null);

    startTransition(async () => {
      const { data, error } = await authClient.signIn.email({ email, password });
      if (error) {
        setError(
          error.status === 429
            ? "Too many attempts. Please wait a minute and try again."
            : (error.message ?? "Those details didn't work. Please try again."),
        );
        return;
      }
      // With 2-step login on, the login library sends the browser to the code page.
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return;
      // A full page load starts the signed-in session with nothing cached from before.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/manage";
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2Icon className="animate-spin" />}
        Sign in
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Forgot your password? Ask an admin to reset it.
      </p>
    </form>
  );
}
