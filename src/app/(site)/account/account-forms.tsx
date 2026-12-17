"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Loader2Icon } from "lucide-react";
import { guestAuthClient } from "@/lib/guest-auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Only allows going back to a page on this site. */
function safeNext(next: string | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
}

function errorText(error: { status?: number; message?: string; code?: string }): string {
  if (error.status === 429) return "Too many attempts. Please wait a while and try again.";
  return error.message ?? "Something went wrong. Please try again.";
}

function Field({ label, name, type = "text", autoComplete, minLength, hint }: { label: string; name: string; type?: string; autoComplete?: string; minLength?: number; hint?: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} autoComplete={autoComplete} minLength={minLength} required />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function FormShell({ onSubmit, pending, error, button, children }: { onSubmit: (e: FormEvent<HTMLFormElement>) => void; pending: boolean; error: string | null; button: string; children: ReactNode }) {
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {children}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2Icon className="animate-spin" />}
        {button}
      </Button>
    </form>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const { error } = await guestAuthClient.signIn.email({
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
        callbackURL: safeNext(next),
      });
      if (error) {
        if (error.status === 403) {
          setNotice("Please confirm your email address first. We've just sent you a new link.");
          return;
        }
        setError(error.status === 401 ? "That email and password don't match." : errorText(error));
        return;
      }
      // A full page load so every part of the site sees the new sign-in.
      window.location.href = safeNext(next);
    });
  }
  return (
    <FormShell onSubmit={onSubmit} pending={pending} error={error} button="Sign in">
      <Field label="Email" name="email" type="email" autoComplete="username" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      {notice && <p className="rounded-lg bg-muted p-3 text-sm">{notice}</p>}
      <p className="text-right text-sm">
        <Link href="/account/forgot-password" className="text-muted-foreground underline underline-offset-4">
          Forgot your password?
        </Link>
      </p>
    </FormShell>
  );
}

export function SignUpForm() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setError(null);
    startTransition(async () => {
      const { data, error } = await guestAuthClient.signUp.email({
        name: String(form.get("name") ?? "").trim(),
        email,
        password: String(form.get("password") ?? ""),
        phone: String(form.get("phone") ?? "").trim() || undefined,
        callbackURL: "/account",
      });
      if (error) {
        setError(errorText(error));
        return;
      }
      if (data?.token) {
        // Already signed in: confirming the email is switched off (only possible on a PC).
        window.location.href = safeNext(undefined);
        return;
      }
      setDone(email);
    });
  }
  if (done) {
    return (
      <div className="grid gap-2 text-sm">
        <p className="font-semibold">Check your email</p>
        <p>
          We sent a link to <strong>{done}</strong>. Open it to confirm your address, and you&apos;ll be signed in.
        </p>
      </div>
    );
  }
  return (
    <FormShell onSubmit={onSubmit} pending={pending} error={error} button="Create account">
      <Field label="Your name" name="name" autoComplete="name" />
      <Field label="Email" name="email" type="email" autoComplete="email" hint="Use the email you book with, so your bookings show up." />
      <div className="grid gap-1.5">
        <Label htmlFor="phone">Phone (optional)</Label>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" />
      </div>
      <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." />
    </FormShell>
  );
}

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const { error } = await guestAuthClient.requestPasswordReset({
        email: String(form.get("email") ?? "").trim(),
        redirectTo: "/account/reset-password",
      });
      if (error && error.status === 429) {
        setError(errorText(error));
        return;
      }
      // Same message whether or not the email has an account, so nobody can check who's registered.
      setDone(true);
    });
  }
  if (done) {
    return <p className="text-sm">If that email has an account, we&apos;ve sent a link to reset the password. It works for 1 hour.</p>;
  }
  return (
    <FormShell onSubmit={onSubmit} pending={pending} error={error} button="Send reset link">
      <Field label="Email" name="email" type="email" autoComplete="email" />
    </FormShell>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      setError("The two passwords don't match.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const { error } = await guestAuthClient.resetPassword({ newPassword: password, token });
      if (error) {
        setError(error.status === 400 ? "This link has expired or was already used. Please ask for a new one." : errorText(error));
        return;
      }
      setDone(true);
    });
  }
  if (done) {
    return (
      <p className="text-sm">
        Your password has been changed.{" "}
        <Link href="/account/sign-in" className="underline underline-offset-4">
          Sign in
        </Link>
      </p>
    );
  }
  return (
    <FormShell onSubmit={onSubmit} pending={pending} error={error} button="Save new password">
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={8} />
      <Field label="Type it again" name="confirm" type="password" autoComplete="new-password" minLength={8} />
    </FormShell>
  );
}

export function SignOutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await guestAuthClient.signOut();
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.href = "/";
        })
      }
    >
      Sign out
    </Button>
  );
}
