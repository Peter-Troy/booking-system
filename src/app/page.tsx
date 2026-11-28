import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";

// Placeholder for the public booking website (build step 4).
async function Welcome() {
  await connection();
  const settings = await getSettings();
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{settings.businessName}</h1>
      {settings.tagline && <p className="text-muted-foreground">{settings.tagline}</p>}
      <p className="mt-4 text-sm text-muted-foreground">Online booking is coming soon.</p>
      {(settings.contactPhone || settings.contactEmail) && (
        <p className="text-sm">
          To book now, contact us:{" "}
          {[settings.contactPhone, settings.contactEmail].filter(Boolean).join(" · ")}
        </p>
      )}
    </>
  );
}

export default function HomePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-2 p-6 text-center">
      <Suspense fallback={<div className="h-24" />}>
        <Welcome />
      </Suspense>
      <Link href="/manage" className="mt-8 text-xs text-muted-foreground underline underline-offset-4">
        Staff sign in
      </Link>
    </main>
  );
}
