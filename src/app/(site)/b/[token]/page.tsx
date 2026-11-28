import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { formatMoment, formatPeriod } from "@/lib/bookings/format";
import { STATUS_LABELS } from "@/lib/bookings/status";
import { PrintButton } from "./print-button";
import { cancelBookingAction } from "./actions";
import { CancelBooking } from "./cancel-button";
import { cancelDeadline } from "@/lib/bookings/online";

export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/b/[token]">;

const GUEST_STATUS_TEXT: Record<string, string> = {
  PENDING: "Waiting for confirmation",
  CONFIRMED: "Confirmed",
  CHECKED_IN: "Checked in",
  COMPLETED: "Completed — thank you for staying with us",
  DECLINED: "Not accepted",
  CANCELLED: "Cancelled",
  NO_SHOW: "Marked as no-show",
  EXPIRED: "Expired — the dates were not confirmed in time",
};

async function GuestBooking({ params, searchParams }: Props) {
  await connection();
  const { token } = await params;
  const { sent } = await searchParams;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();

  const [booking, settings] = await Promise.all([
    prisma.booking.findUnique({
      where: { accessToken: token },
      include: {
        customer: { select: { name: true } },
        property: { select: { name: true, address: true, contactPhone: true, contactEmail: true } },
        items: { orderBy: { startAt: "asc" }, include: { unit: { include: { unitType: { select: { name: true } } } } } },
        payments: { where: { voidedAt: null }, select: { amount: true } },
      },
    }),
    getSettings(),
  ]);
  if (!booking) notFound();

  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const paid = booking.payments.reduce((s, p) => s + p.amount, 0n);
  const balance = booking.total - paid;
  const depositDue = booking.depositRequired > paid ? booking.depositRequired - paid : 0n;
  const phone = booking.property.contactPhone ?? settings.contactPhone;
  const email = booking.property.contactEmail ?? settings.contactEmail;
  const firstStart = booking.items[0]?.startAt;
  const deadline = firstStart ? cancelDeadline(firstStart, settings.cancelCutoffHours) : null;
  const canCancel = (booking.status === "PENDING" || booking.status === "CONFIRMED") && deadline !== null && deadline > new Date();

  return (
    <article className="grid gap-6">
      {sent === "1" && booking.status === "PENDING" && (
        <div role="status" className="rounded-xl border border-emerald-300/60 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <p className="font-semibold">Request sent. Thank you!</p>
          <p>
            We&apos;re holding the dates while we check. We&apos;ve emailed you this page&apos;s link; keep it to see your booking
            any time.
          </p>
        </div>
      )}
      <header className="grid gap-1">
        <p className="text-sm text-muted-foreground">{settings.businessName}</p>
        <h1 className="text-2xl font-semibold">Booking {booking.ref}</h1>
        <p className="text-sm">
          Status: <strong>{GUEST_STATUS_TEXT[booking.status] ?? STATUS_LABELS[booking.status]}</strong>
        </p>
      </header>

      <section className="grid gap-2 rounded-xl border p-4">
        <h2 className="font-semibold">{booking.property.name}</h2>
        {booking.property.address && <p className="text-sm text-muted-foreground">{booking.property.address}</p>}
        <ul className="grid gap-2 text-sm">
          {booking.items.map((item) => (
            <li key={item.id}>
              <span className="font-medium">
                {item.unit.unitType.name} · {item.unit.name}
              </span>
              <div className="text-muted-foreground">{formatPeriod(item.startAt, item.endAt, settings.timeZone, settings.locale)}</div>
            </li>
          ))}
        </ul>
        <p className="text-sm">
          Guest: {booking.customer.name} · {booking.guests} guest{booking.guests === 1 ? "" : "s"}
          {booking.eventType && ` · ${booking.eventType}`}
        </p>
      </section>

      <section className="grid gap-1 rounded-xl border p-4 text-sm">
        <div className="flex justify-between">
          <span>Total</span>
          <span className="font-semibold tabular-nums">{money(booking.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid</span>
          <span className="tabular-nums">{money(paid)}</span>
        </div>
        <div className="flex justify-between">
          <span>Balance (pay at the property)</span>
          <span className="tabular-nums">{money(balance)}</span>
        </div>
        {depositDue > 0n && booking.status === "PENDING" && (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            A deposit of {money(depositDue)} is needed to confirm
            {booking.depositDueAt && ` by ${formatMoment(booking.depositDueAt, settings.timeZone, settings.locale)}`}. Please
            contact us to arrange it.
          </p>
        )}
        {booking.status === "PENDING" && booking.holdExpiresAt && (
          <p className="mt-2 text-muted-foreground">
            We&apos;re holding these dates until {formatMoment(booking.holdExpiresAt, settings.timeZone, settings.locale)}.
          </p>
        )}
      </section>

      {(phone || email) && (
        <p className="text-sm text-muted-foreground">
          Questions or changes? Contact us: {[phone, email].filter(Boolean).join(" · ")}. Please mention code {booking.ref}.
        </p>
      )}
      {canCancel && deadline && (
        <CancelBooking token={token} deadline={formatMoment(deadline, settings.timeZone, settings.locale)} action={cancelBookingAction} />
      )}
      <PrintButton />
    </article>
  );
}

export default function GuestBookingPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your booking…</p>}>
        <GuestBooking params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
