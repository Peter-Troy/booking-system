import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { CheckIcon, ClockIcon, MapPinIcon, UsersIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { getPublishedProperty, publicAvailability, type PublicUnitType } from "@/lib/dal/public";
import { formatMoney } from "@/lib/money";
import { readPublicSearch, searchQueryString } from "@/lib/public-search";
import { allow, visitorIp } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { formatTimeOfDay, weekStartOf } from "@/lib/time";
import { searchAvailability, type SearchResult } from "@/lib/bookings/service";
import { todayLocal } from "@/lib/bookings/time";
import { BOOKING_MODE_INFO, PROPERTY_TYPE_LABELS, type BookingModeValue } from "@/lib/validation/property";
import { cn } from "@/lib/utils";
import { SearchForm } from "./search-form";

type Props = PageProps<"/p/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const property = await prisma.property.findFirst({ where: { slug, isPublished: true, archivedAt: null }, select: { name: true, description: true } });
  return { title: property?.name ?? "Not found", description: property?.description?.slice(0, 160) };
}

function Gallery({ photos, name }: { photos: { id: string; key: string; caption: string | null }[]; name: string }) {
  if (photos.length === 0) return null;
  const [first, ...rest] = photos;
  return (
    <div className="grid gap-2 sm:grid-cols-4 sm:grid-rows-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={fileUrl(first.key)} alt={first.caption ?? name} className="aspect-[4/3] w-full rounded-xl object-cover sm:col-span-2 sm:row-span-2 sm:h-full" />
      {rest.slice(0, 4).map((p) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p.id} src={fileUrl(p.key)} alt={p.caption ?? name} loading="lazy" className="hidden aspect-[4/3] w-full rounded-xl object-cover sm:block" />
      ))}
    </div>
  );
}

function UnitTypeCard({
  type,
  result,
  requestHref,
  money,
  onlineRequests,
  guestsWanted,
}: {
  guestsWanted?: number;
  type: PublicUnitType;
  result?: SearchResult;
  requestHref?: string;
  money: (a: bigint) => string;
  onlineRequests: boolean;
}) {
  const info = BOOKING_MODE_INFO[type.bookingMode];
  const photo = type.photos[0];
  const free = result?.freeUnits.length ?? 0;
  // A big group can take more than one room or cottage (not for halls booked by the hour).
  const guests = guestsWanted ?? 1;
  const needed = Math.ceil(guests / Math.max(1, type.maxCapacity));
  const splitGroup = type.bookingMode !== "HOUR" && needed > 1 && free >= needed;
  const problems = result
    ? [
        ...result.problems.filter((p) => !(splitGroup && p.rule === "capacity")).map((p) => p.message),
        ...(result.error ? [result.error] : []),
      ]
    : [];
  return (
    <li className="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-[220px_1fr]">
      <div className="aspect-[4/3] bg-muted sm:aspect-auto">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fileUrl(photo.key)} alt={photo.caption ?? type.name} loading="lazy" className="size-full object-cover" />
        )}
      </div>
      <div className="grid gap-3 p-4">
        <div className="grid gap-1">
          <h3 className="text-lg font-semibold">{type.name}</h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <UsersIcon className="size-3.5" />
              {type.baseCapacity === type.maxCapacity ? `Up to ${type.maxCapacity}` : `${type.baseCapacity}–${type.maxCapacity}`} guests
            </span>
            <span>{info.label}</span>
            {type.minDuration > 1 && (
              <span>
                Minimum {type.minDuration} {info.many}
              </span>
            )}
          </p>
          {type.description && <p className="whitespace-pre-line text-sm">{type.description}</p>}
        </div>

        {!result && type.baseRate > 0n && (
          <p className="text-sm">
            From <strong>{money(type.baseRate)}</strong> / {info.one}
            {type.extraPersonFee > 0n && (
              <span className="text-muted-foreground">
                {" "}
                · {money(type.extraPersonFee)} per extra guest above {type.baseCapacity}
              </span>
            )}
          </p>
        )}

        {result && (
          <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm">
            {problems.length > 0 ? (
              <ul className="grid gap-1 text-destructive">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : free === 0 ? (
              <p className="font-medium">Not available for these dates.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckIcon className="size-4" />
                    Available{free <= 3 ? ` · ${free} left` : ""}
                  </span>
                  {splitGroup && (
                    <span className="w-full text-muted-foreground">
                      For {guests} guests you&apos;ll need {needed} {type.label.toLowerCase()}s; the price below is for one.
                    </span>
                  )}
                  {result.quote && (
                    <span>
                      <strong className="text-base">{money(result.quote.total)}</strong>{" "}
                      <span className="text-muted-foreground">before taxes and fees</span>
                    </span>
                  )}
                </div>
                {result.quote && result.quote.lines.length > 1 && (
                  <ul className="grid gap-0.5 text-xs text-muted-foreground">
                    {result.quote.lines.map((l, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span>{l.label}</span>
                        <span className="tabular-nums">{money(l.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {onlineRequests && requestHref && (
                  <div>
                    <Link href={requestHref} className={buttonVariants()}>
                      Request to book
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

async function PropertyContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const [property, settings, query] = await Promise.all([getPublishedProperty(slug), getSettings(), searchParams]);
  if (!property) notFound();
  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);

  const modes = [...new Set(property.unitTypes.map((t) => t.bookingMode))] as BookingModeValue[];
  const search = readPublicSearch(query);
  const requestedMode = (Array.isArray(query.mode) ? query.mode[0] : query.mode) as BookingModeValue | undefined;
  const mode: BookingModeValue | undefined = requestedMode && modes.includes(requestedMode) ? requestedMode : modes[0];

  let results: SearchResult[] | null = null;
  let searchError: string | null = null;
  if (search?.ok && search.input.mode === mode) {
    if (!allow(`search:${await visitorIp()}`, 60, 60_000)) {
      searchError = "Too many searches. Please wait a minute and try again.";
    } else {
      results = await searchAvailability(
        prisma,
        settings,
        [property.id],
        search.request,
        search.input.guests,
        new Date(),
        { online: true },
      );
    }
  } else if (search && !search.ok) {
    searchError = search.errors.join(" ");
  }

  const today = todayLocal(settings.timeZone);
  const calendar = mode ? await publicAvailability(property, mode, settings.timeZone) : null;
  const shownTypes = property.unitTypes.filter((t) => !mode || t.bookingMode === mode);
  const contact = [property.contactPhone ?? settings.contactPhone, property.contactEmail ?? settings.contactEmail].filter(Boolean).join(" · ");

  return (
    <div className="grid gap-8">
      <header className="grid gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{PROPERTY_TYPE_LABELS[property.type]}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{property.name}</h1>
        {property.address && (
          <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <MapPinIcon className="size-4" />
            {property.address}
            {property.mapUrl && (
              <a href={property.mapUrl} target="_blank" rel="noopener noreferrer" className="ml-2 underline underline-offset-4">
                View map
              </a>
            )}
          </p>
        )}
      </header>

      <Gallery photos={property.photos} name={property.name} />

      <div className="grid gap-8 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="grid gap-8">
          {property.description && <p className="whitespace-pre-line leading-relaxed">{property.description}</p>}

          <section id="availability" className="grid scroll-mt-20 gap-4">
            <h2 className="text-xl font-semibold">Check availability</h2>
            {modes.length > 1 && (
              <div className="flex flex-wrap gap-2" role="tablist">
                {modes.map((m) => (
                  <Link
                    key={m}
                    href={`/p/${property.slug}?mode=${m}#availability`}
                    role="tab"
                    aria-selected={m === mode}
                    className={cn(buttonVariants({ variant: m === mode ? "default" : "outline", size: "sm" }))}
                  >
                    {m === "NIGHT" ? "Overnight stays" : m === "DAY" ? "Day use" : "Events by the hour"}
                  </Link>
                ))}
              </div>
            )}
            {mode && calendar && (
              <SearchForm
                key={mode}
                action={`/p/${property.slug}#availability`}
                mode={mode}
                today={today}
                values={search?.query ?? {}}
                calendar={calendar}
                locale={settings.locale}
                weekStart={weekStartOf(settings.locale)}
              />
            )}
            {searchError && <p className="text-sm text-destructive">{searchError}</p>}
            {!settings.onlineRequests && (
              <p className="rounded-lg bg-muted/50 p-3 text-sm">
                To book, please contact us{contact ? `: ${contact}` : ""}.
              </p>
            )}
            {shownTypes.length === 0 ? (
              <p className="text-muted-foreground">Nothing to book here yet.</p>
            ) : (
              <ul className="grid gap-4">
                {shownTypes.map((type) => {
                  const result = results?.find((r) => r.unitType.id === type.id);
                  return (
                    <UnitTypeCard
                      key={type.id}
                      type={type}
                      result={result}
                      money={money}
                      onlineRequests={settings.onlineRequests}
                      guestsWanted={search?.ok ? search.input.guests : undefined}
                      requestHref={search?.ok ? `/p/${property.slug}/request?${searchQueryString(search.query, { unitType: type.id })}` : undefined}
                    />
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="grid gap-4 text-sm lg:sticky lg:top-20">
          <div className="grid gap-2 rounded-xl border p-4">
            <h2 className="font-semibold">Good to know</h2>
            {modes.includes("NIGHT") && (
              <p className="flex items-center gap-2">
                <ClockIcon className="size-4 text-muted-foreground" />
                Check-in {formatTimeOfDay(property.checkInMinutes, settings.locale)} · check-out{" "}
                {formatTimeOfDay(property.checkOutMinutes, settings.locale)}
              </p>
            )}
            {contact && <p className="text-muted-foreground">Contact: {contact}</p>}
          </div>
          {property.amenities.length > 0 && (
            <div className="grid gap-2 rounded-xl border p-4">
              <h2 className="font-semibold">Amenities</h2>
              <ul className="grid grid-cols-2 gap-1">
                {property.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-1.5">
                    <CheckIcon className="size-3.5 text-muted-foreground" />
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {property.houseRules && (
            <div className="grid gap-2 rounded-xl border p-4">
              <h2 className="font-semibold">House rules</h2>
              <p className="whitespace-pre-line text-muted-foreground">{property.houseRules}</p>
            </div>
          )}
          {property.cancellationPolicy && (
            <div className="grid gap-2 rounded-xl border p-4">
              <h2 className="font-semibold">Cancellation policy</h2>
              <p className="whitespace-pre-line text-muted-foreground">{property.cancellationPolicy}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function PropertyPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Suspense fallback={<div className="grid gap-4"><div className="h-10 w-64 animate-pulse rounded bg-muted" /><div className="aspect-[3/1] animate-pulse rounded-xl bg-muted" /></div>}>
        <PropertyContent {...props} />
      </Suspense>
    </main>
  );
}
