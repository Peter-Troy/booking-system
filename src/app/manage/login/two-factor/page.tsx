import type { Metadata } from "next";
import { TwoFactorForm } from "./two-factor-form";

export const metadata: Metadata = { title: "2-step login" };

export default function TwoFactorPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="text-xl font-semibold">2-step login</h1>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">
          Enter the 6-digit code from your authenticator app.
        </p>
        <TwoFactorForm />
      </div>
    </main>
  );
}
