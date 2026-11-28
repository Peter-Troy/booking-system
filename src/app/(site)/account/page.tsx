import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { getCurrentGuest } from "@/lib/dal/guest";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { formatPeriod, STATUS_BADGE } from "@/lib/bookings/format";
import { STATUS_LABELS } from "@/lib/bookings/status";
import { SignOutButton } from "./account-forms";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

async function MyBookings() {
  const guest = await getCurrentGuest();
  if (!guest) {
    return (
      <div className="grid gap-4 rounded-xl border bg-card p-6">
        <p>Sign in to see all your bookings in one place. You don&apos;t need an account to book.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/account/sign-in" className={buttonVariants()}>
            Sign in
          </Link>
          <Link href="/account/sign-up" className={buttonVariants({ variant: "outline" })}>
            Create an account
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">
          Booked without an account? Open the private link in your booking email to see your booking.
        </p>
      </div>
    );
  }

  const [bookings, settings] = await Promise.all([
    prisma.booking.findMany({
      // Bookings made with this (verified) email address, by phone or online.
      where: { customer: { email: { equals: guest.email, mode: "insensitive" } } },
      include: {
        property: { select: { name: true } },
        items: { orderBy: { startAt: "asc" }, include: { unit: { include: { unitType: { select: { name: true } } } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    getSettings(),
  ]);
  const now = new Date();
  const upcoming = bookings.filter((b) => b.items.some((i) => i.endAt >= now));
  const past = bookings.filter((b) => !upcoming.includes(b));

  const list = (rows: typeof bookings) => (
    <ul className="grid gap-3">
      {rows.map((b) => {
        const first = b.items[0];
        return (
          <li key={b.id}>
            <Link href={`/b/${b.accessToken}`} className="grid gap-1 rounded-xl border bg-card p-4 hover:bg-muted/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {b.property.name} · {b.items.length > 1 ? `${b.items.length} × ` : ""}
                  {first?.unit.unitType.name}
                </span>
                <Badge variant={STATUS_BADGE[b.status]}>{STATUS_LABELS[b.status]}</Badge>
              </div>
              {first && <p className="text-sm">{formatPeriod(first.startAt, first.endAt, settings.timeZone, settings.locale)}</p>}
              <p className="text-sm text-muted-foreground">
                {b.ref} · {formatMoney(b.total, settings.currency, settings.locale)}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Signed in as <strong className="text-foreground">{guest.name}</strong> ({guest.email})
        </p>
        <SignOutButton />
      </div>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Upcoming</h2>
        {upcoming.length ? list(upcoming) : <p className="text-sm text-muted-foreground">No upcoming bookings.</p>}
      </section>
      {past.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Past</h2>
          {list(past)}
        </section>
      )}
    </div>
  );
}

export default function AccountPage() {
  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">My bookings</h1>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted" />}>
        <MyBookings />
      </Suspense>
    </main>
  );
}
