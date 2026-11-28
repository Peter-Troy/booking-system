import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangleIcon, CheckCircle2Icon, ClockIcon } from "lucide-react";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/db";
import { getBookingFor } from "@/lib/dal/bookings";
import { requireStaff } from "@/lib/dal/staff";
import { currencyDecimals, formatMoney, moneyToInput } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { formatMoment, formatPeriod, STATUS_BADGE } from "@/lib/bookings/format";
import { freeUnitsForMove } from "@/lib/bookings/service";
import { HOLDS_CALENDAR, nextStatuses, STATUS_ACTION_LABELS, STATUS_LABELS } from "@/lib/bookings/status";
import { todayLocal } from "@/lib/bookings/time";
import { PAYMENT_METHOD_LABELS, SOURCE_LABELS } from "@/lib/validation/booking";
import {
  changeStatusAction,
  declineAndBlockAction,
  extendHoldAction,
  moveItemAction,
  recordPaymentAction,
  voidPaymentAction,
  waiveDepositAction,
} from "../actions";
import { GuestLink, HoldTools, MoveUnitForm, PaymentForm, StatusActions, VoidPaymentButton } from "./booking-controls";
import { instantToLocal } from "@/lib/bookings/time";
import { timeToInput } from "@/lib/time";

export const metadata: Metadata = { title: "Booking" };

type Props = PageProps<"/manage/bookings/[bookingId]">;
type Breakdown = {
  lines: { label: string; amount: string }[];
  subtotal: string;
  discount: string;
  fees: { label: string; amount: string; inclusive: boolean }[];
  total: string;
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[10rem_1fr]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

async function BookingDetail({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const staff = await requireStaff();
  const [{ bookingId }, query] = await Promise.all([params, searchParams]);
  const [booking, settings] = await Promise.all([getBookingFor(staff, bookingId), getSettings()]);
  if (!booking) notFound();

  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const fromString = (s: string) => money(BigInt(s));
  const paid = booking.payments.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amount, 0n);
  const balance = booking.total - paid;
  const depositDue = booking.depositRequired > paid ? booking.depositRequired - paid : 0n;
  const breakdown = booking.priceBreakdown as Breakdown;
  const holds = HOLDS_CALENDAR.has(booking.status);
  const canVoid = can(staff, "payment.void", booking.propertyId);
  const moveOptions = holds
    ? await Promise.all(booking.items.map((i) => freeUnitsForMove(prisma, i.id)))
    : booking.items.map(() => []);
  const guestUrl = `${process.env.BETTER_AUTH_URL ?? ""}/b/${booking.accessToken}`;

  const statusActions = nextStatuses(booking.status)
    .filter((to) => booking.source === "ONLINE" || to !== "DECLINED")
    .map((to) => ({
      to,
      label: STATUS_ACTION_LABELS[to] ?? STATUS_LABELS[to],
      needsReason: to === "CANCELLED" || to === "DECLINED",
      destructive: to === "NO_SHOW",
    }));

  return (
    <>
      <PageHeader
        back={{ href: "/manage/bookings", label: "Bookings" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{booking.ref}</span>
            <Badge variant={STATUS_BADGE[booking.status]}>{STATUS_LABELS[booking.status]}</Badge>
          </span>
        }
        description={`${booking.customer.name} · ${booking.property.name} · ${SOURCE_LABELS[booking.source]} booking`}
      />

      <div className="grid gap-4">
        {query.created === "1" && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" />
            <p>
              Booking saved. Read the code <strong className="font-mono">{booking.ref}</strong> to the guest, or send them the
              confirmation link below.
            </p>
          </div>
        )}
        {booking.status === "PENDING" && booking.holdExpiresAt && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <ClockIcon className="mt-0.5 size-4 shrink-0" />
            <div className="grid flex-1 gap-3">
              <p>
                {booking.source === "ONLINE" ? "Online request" : "Pencil booking"}: the dates are held until{" "}
                <strong>{formatMoment(booking.holdExpiresAt, settings.timeZone, settings.locale)}</strong>. Confirm it before then,
                or the dates open up again{booking.source === "ONLINE" ? " and the guest is told by email" : ""}.
              </p>
              <HoldTools
                bookingId={booking.id}
                online={booking.source === "ONLINE"}
                defaultDate={instantToLocal(booking.holdExpiresAt, settings.timeZone).date}
                defaultTime={timeToInput(instantToLocal(booking.holdExpiresAt, settings.timeZone).minutes)}
                extendAction={extendHoldAction}
                blockAction={declineAndBlockAction}
              />
            </div>
          </div>
        )}
        {booking.customer.blocked && (
          <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            <AlertTriangleIcon className="size-4 shrink-0" />
            This guest is blocked from sending online requests.
          </div>
        )}
        {depositDue > 0n && holds && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangleIcon className="size-4 shrink-0" />
            <p className="flex-1">
              Deposit of <strong>{money(depositDue)}</strong> still due
              {booking.depositDueAt && ` by ${formatMoment(booking.depositDueAt, settings.timeZone, settings.locale)}`}. The
              booking can be confirmed once it&apos;s paid.
            </p>
            {canVoid && (
              <ActionForm action={waiveDepositAction} hidden={{ bookingId: booking.id }}>
                <ConfirmSubmit confirmText="Waive the deposit for this booking?" variant="outline">
                  Waive deposit
                </ConfirmSubmit>
              </ActionForm>
            )}
          </div>
        )}
        {booking.customer.noShowCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            <AlertTriangleIcon className="size-4 shrink-0" />
            This guest has {booking.customer.noShowCount} earlier no-show{booking.customer.noShowCount === 1 ? "" : "s"}.
          </div>
        )}

        <StatusActions bookingId={booking.id} actions={statusActions} changeStatus={changeStatusAction} />

        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
          <div className="grid gap-6">
            <Section title="Details">
              <dl className="grid gap-3">
                <Row label="Guest">
                  <Link href={`/manage/customers/${booking.customer.id}`} className="font-medium underline-offset-4 hover:underline">
                    {booking.customer.name}
                  </Link>
                  <div className="text-muted-foreground">
                    {booking.customer.phone}
                    {booking.customer.email && ` · ${booking.customer.email}`}
                  </div>
                </Row>
                {booking.items.map((item, i) => (
                  <Row key={item.id} label={`${item.unit.unitType.label} ${booking.items.length > 1 ? i + 1 : ""}`.trim()}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {item.unit.unitType.name} · {item.unit.name}
                      </span>
                      {holds && <MoveUnitForm itemId={item.id} units={moveOptions[i]} action={moveItemAction} />}
                    </div>
                    <div className="text-muted-foreground">{formatPeriod(item.startAt, item.endAt, settings.timeZone, settings.locale)}</div>
                  </Row>
                ))}
                <Row label="Guests">{booking.guests}</Row>
                {booking.eventType && <Row label="Event">{booking.eventType}</Row>}
                {booking.notes && <Row label="Notes">{booking.notes}</Row>}
                {booking.ruleOverride && (
                  <Row label="Outside the rules">
                    <span className="text-amber-700 dark:text-amber-400">{booking.ruleOverride}</span>
                  </Row>
                )}
                {booking.cancelReason && <Row label="Reason">{booking.cancelReason}</Row>}
                <Row label="Booked">
                  {formatMoment(booking.createdAt, settings.timeZone, settings.locale)}
                  {booking.createdByName && ` by ${booking.createdByName}`}
                </Row>
              </dl>
            </Section>

            <Section title="Guest confirmation link" description="Send this by text or chat app. It shows the booking without signing in.">
              <GuestLink url={guestUrl} />
            </Section>
          </div>

          <div className="grid gap-6">
            <Section title="Price">
              <div className="grid gap-1 text-sm">
                {breakdown.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-4">
                    <span>{l.label}</span>
                    <span className="tabular-nums">{fromString(l.amount)}</span>
                  </div>
                ))}
                {booking.discount > 0n && (
                  <div className="flex justify-between gap-4 text-emerald-700 dark:text-emerald-400">
                    <span>Discount{booking.discountReason && ` (${booking.discountReason})`}</span>
                    <span className="tabular-nums">−{money(booking.discount)}</span>
                  </div>
                )}
                {breakdown.fees.map((f, i) => (
                  <div key={i} className={f.inclusive ? "flex justify-between gap-4 text-muted-foreground" : "flex justify-between gap-4"}>
                    <span>{f.label}</span>
                    <span className="tabular-nums">{fromString(f.amount)}</span>
                  </div>
                ))}
                <div className="mt-1 flex justify-between gap-4 border-t pt-2 text-base font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums">{money(booking.total)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span>Paid</span>
                  <span className="tabular-nums">{money(paid)}</span>
                </div>
                <div className="flex justify-between gap-4 font-semibold">
                  <span>Balance due</span>
                  <span className="tabular-nums">{money(balance)}</span>
                </div>
              </div>
            </Section>

            <Section title="Payments">
              <div className="grid gap-3">
                {booking.payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No payments yet.</p>
                ) : (
                  <ul className="divide-y rounded-lg border text-sm">
                    {booking.payments.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center gap-2 p-2">
                        <div className={p.voidedAt ? "flex-1 text-muted-foreground line-through" : "flex-1"}>
                          <span className="font-medium tabular-nums">{money(p.amount)}</span> · {PAYMENT_METHOD_LABELS[p.method]}
                          {p.reference && ` · ${p.reference}`}
                          <div className="text-xs text-muted-foreground">
                            {formatMoment(p.paidAt, settings.timeZone, settings.locale)}
                            {p.recordedByName && ` · ${p.recordedByName}`}
                          </div>
                        </div>
                        {p.voidedAt ? (
                          <span className="text-xs text-muted-foreground">Voided: {p.voidReason}</span>
                        ) : (
                          canVoid && <VoidPaymentButton paymentId={p.id} action={voidPaymentAction} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {booking.status !== "DECLINED" && booking.status !== "EXPIRED" && (
                  <PaymentForm
                    bookingId={booking.id}
                    fullyPaid={balance <= 0n}
                    balance={moneyToInput(balance, currencyDecimals(settings.currency))}
                    currency={settings.currency}
                    today={todayLocal(settings.timeZone)}
                    action={recordPaymentAction}
                  />
                )}
              </div>
            </Section>
          </div>
        </div>
      </div>
    </>
  );
}

export default function BookingPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BookingDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
