import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { prisma } from "@/lib/db";
import { getCurrentGuest } from "@/lib/dal/guest";
import { getPublishedProperty, publicAddOns } from "@/lib/dal/public";
import { formatMoney } from "@/lib/money";
import { readPublicSearch, searchQueryString } from "@/lib/public-search";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { turnstileSiteKey } from "@/lib/turnstile";
import { formatPeriod } from "@/lib/bookings/format";
import { prepareBooking, searchAvailability } from "@/lib/bookings/service";
import { ADD_ON_PRICING_LABELS, BOOKING_MODE_INFO } from "@/lib/validation/property";
import { submitRequestAction } from "./actions";
import { RequestForm } from "./request-form";

export const metadata: Metadata = { title: "Request to book", robots: { index: false } };

type Props = PageProps<"/p/[slug]/request">;

function BackLink({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon className="size-4" />
      Back to search
    </Link>
  );
}

async function RequestContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const [property, settings, guest] = await Promise.all([getPublishedProperty(slug), getSettings(), getCurrentGuest()]);
  if (!property) notFound();

  const search = readPublicSearch(query);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const unitTypeId = one(query.unitType);
  const type = property.unitTypes.find((t) => t.id === unitTypeId);
  const back = `/p/${property.slug}${search ? `?${searchQueryString(search.query)}` : ""}#availability`;
  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);

  if (!settings.onlineRequests) {
    return (
      <div className="grid gap-4">
        <BackLink href={back} />
        <p>Online requests are not open yet. Please contact us to book{settings.contactPhone ? `: ${settings.contactPhone}` : ""}.</p>
      </div>
    );
  }
  if (!search?.ok || !type || type.bookingMode !== search.input.mode) {
    return (
      <div className="grid gap-4">
        <BackLink href={back} />
        <p>Please choose your dates first.</p>
      </div>
    );
  }

  const [result] = await searchAvailability(prisma, settings, [property.id], search.request, search.input.guests, new Date(), {
    online: true,
    unitTypeId: type.id,
  });
  const free = result?.freeUnits ?? [];
  const problems = result ? [...result.problems.map((p) => p.message), ...(result.error ? [result.error] : [])] : [];
  // Bigger groups may need more than one room: suggest enough to fit everyone.
  const needed = Math.max(1, Math.ceil(search.input.guests / Math.max(1, type.maxCapacity)));
  const qty = Math.min(Math.max(Number(one(query.qty)) || needed, 1), Math.max(free.length, 1), 10);

  if (problems.length > 0 && !(problems.length === 1 && result?.problems[0]?.rule === "capacity" && type.bookingMode !== "HOUR" && free.length >= needed)) {
    return (
      <div className="grid gap-4">
        <BackLink href={back} />
        <ul className="grid gap-1 text-destructive">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (free.length < qty || free.length === 0) {
    return (
      <div className="grid gap-4">
        <BackLink href={back} />
        <p>Sorry, {type.name} is no longer free for these dates. Please try other dates.</p>
      </div>
    );
  }

  const prepared = await prepareBooking(prisma, settings, {
    propertyId: property.id,
    unitIds: free.slice(0, qty).map((u) => u.id),
    request: search.request,
    guests: search.input.guests,
    customer: {},
    source: "ONLINE",
    status: "PENDING",
  });
  const addOns = await publicAddOns(property.id);
  const info = BOOKING_MODE_INFO[type.bookingMode];
  const photo = type.photos[0];

  return (
    <div className="grid gap-6">
      <BackLink href={back} />
      <h1 className="text-2xl font-semibold tracking-tight">Request to book</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
        <section className="grid gap-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Your details</h2>
          {!guest && (
            <p className="text-sm text-muted-foreground">
              Have an account?{" "}
              <Link href={`/account/sign-in?next=${encodeURIComponent(`/p/${property.slug}/request?${searchQueryString(search.query, { unitType: type.id, qty: String(qty) })}`)}`} className="underline underline-offset-4">
                Sign in
              </Link>{" "}
              to fill this in for you. No account needed to book.
            </p>
          )}
          <RequestForm
            action={submitRequestAction}
            hidden={{ ...search.query, slug: property.slug, unitType: type.id, qty: String(qty) }}
            addOns={addOns.map((a) => ({ id: a.id, name: a.name, price: `${money(a.price)} ${a.pricing === "PER_DURATION" ? `per ${info.one}` : ADD_ON_PRICING_LABELS[a.pricing].toLowerCase()}` }))}
            defaults={{ name: guest?.name, email: guest?.email, phone: guest?.phone ?? undefined }}
            askEventType={type.bookingMode === "HOUR"}
            siteKey={turnstileSiteKey()}
          />
        </section>

        <aside className="grid gap-4 rounded-xl border bg-card p-4 text-sm lg:sticky lg:top-20">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(photo.key)} alt={photo.caption ?? type.name} className="aspect-[16/9] w-full rounded-lg object-cover" />
          )}
          <div>
            <p className="text-muted-foreground">{property.name}</p>
            <p className="text-base font-semibold">
              {qty > 1 ? `${qty} × ` : ""}
              {type.name}
            </p>
            {prepared.ok && (
              <p>{formatPeriod(prepared.prepared.range.startAt, prepared.prepared.range.endAt, settings.timeZone, settings.locale)}</p>
            )}
            <p className="text-muted-foreground">
              {search.input.guests} guest{search.input.guests === 1 ? "" : "s"}
            </p>
          </div>
          {free.length > 1 && type.bookingMode !== "HOUR" && (
            <form method="get" className="flex items-end gap-2">
              {Object.entries({ ...search.query, unitType: type.id }).map(([k, val]) => (
                <input key={k} type="hidden" name={k} value={val} />
              ))}
              <label className="grid flex-1 gap-1">
                How many {type.label.toLowerCase()}s?
                <select name="qty" defaultValue={qty} className="h-9 rounded-md border bg-background px-2">
                  {Array.from({ length: Math.min(free.length, 10) }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="h-9 rounded-md border px-3 hover:bg-muted">
                Update
              </button>
            </form>
          )}
          {prepared.ok ? (
            <div className="grid gap-1 border-t pt-3">
              {prepared.prepared.breakdown.lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span>{l.label}</span>
                  <span className="tabular-nums">{money(BigInt(l.amount))}</span>
                </div>
              ))}
              {prepared.prepared.breakdown.fees.map((f, i) => (
                <div key={i} className="flex justify-between gap-2 text-muted-foreground">
                  <span>{f.inclusive ? `Includes ${f.label}` : f.label}</span>
                  <span className="tabular-nums">{money(BigInt(f.amount))}</span>
                </div>
              ))}
              <div className="mt-1 flex justify-between gap-2 border-t pt-2 text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{money(prepared.prepared.total)}</span>
              </div>
              {addOns.length > 0 && <p className="text-xs text-muted-foreground">Extras you choose are added to this.</p>}
              {prepared.prepared.depositRequired > 0n && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  A deposit of {money(prepared.prepared.depositRequired)} is needed to confirm. We&apos;ll tell you how to pay it.
                </p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Price per {info.one} may vary on weekends and holidays; it&apos;s shown above line by line.
              </p>
            </div>
          ) : (
            <p className="text-destructive">{prepared.error}</p>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function RequestPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
        <RequestContent {...props} />
      </Suspense>
    </main>
  );
}
