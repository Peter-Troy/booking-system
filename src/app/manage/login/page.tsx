import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Staff sign in" };

async function BusinessName() {
  await connection();
  const settings = await getSettings();
  return <>{settings.businessName}</>;
}

export default function LoginPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-sm">
        <p className="text-sm text-muted-foreground">
          <Suspense fallback="Staff area">
            <BusinessName />
          </Suspense>
        </p>
        <h1 className="mb-6 text-xl font-semibold">Staff sign in</h1>
        <LoginForm />
      </div>
    </main>
  );
}
