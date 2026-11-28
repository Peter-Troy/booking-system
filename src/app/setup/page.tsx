import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { listTimeZones } from "@/lib/time";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "First-time setup", robots: { index: false } };

const LOCALES = ["en-US", "en-GB", "en-AU", "en-CA", "en-IN", "en-PH", "en-SG", "es-ES", "fr-FR", "de-DE", "id-ID", "ja-JP"];

async function Setup() {
  await connection();
  // Only for a brand-new copy: once any staff account exists, this page is gone.
  if ((await prisma.staffUser.count()) > 0) notFound();
  if ((process.env.SETUP_TOKEN ?? "").length < 16) {
    return (
      <p className="text-sm text-muted-foreground">
        First-time setup is switched off. Set a <code>SETUP_TOKEN</code> of at least 16 characters on the server, restart, and
        reload this page.
      </p>
    );
  }
  const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });
  return (
    <SetupForm
      currencies={Intl.supportedValuesOf("currency").map((c) => ({ value: c, label: `${c} — ${currencyNames.of(c) ?? c}` }))}
      timeZones={listTimeZones().map((tz) => ({ value: tz, label: tz.replaceAll("_", " ") }))}
      locales={LOCALES.map((l) => ({ value: l, label: l }))}
    />
  );
}

export default function SetupPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="text-xl font-semibold">First-time setup</h1>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">Create the first admin account for this copy of the booking system.</p>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Setup />
        </Suspense>
      </div>
    </main>
  );
}
