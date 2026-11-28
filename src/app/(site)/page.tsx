import Link from "next/link";
import { Suspense } from "react";
import { MapPinIcon } from "lucide-react";
import { listPublishedProperties } from "@/lib/dal/public";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { PROPERTY_TYPE_LABELS } from "@/lib/validation/property";
import { BOOKING_MODE_INFO } from "@/lib/validation/property";

async function Hero() {
  const settings = await getSettings();
  return (
    <section className="grid gap-2 py-10 sm:py-14">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{settings.businessName}</h1>
      {settings.tagline && <p className="max-w-2xl text-lg text-muted-foreground">{settings.tagline}</p>}
      {!settings.onlineRequests && (settings.contactPhone || settings.contactEmail) && (
        <p className="text-sm">
          To book, contact us: <strong>{[settings.contactPhone, settings.contactEmail].filter(Boolean).join(" · ")}</strong>
        </p>
      )}
    </section>
  );
}

async function PropertyGrid() {
  const [properties, settings] = await Promise.all([listPublishedProperties(), getSettings()]);
  if (properties.length === 0) {
    return <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Our places will be listed here soon.</p>;
  }
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {properties.map((p) => {
        const photo = p.photos[0] ?? p.unitTypes.find((t) => t.photos[0])?.photos[0];
        const cheapest = [...p.unitTypes].sort((a, b) => (a.baseRate < b.baseRate ? -1 : a.baseRate > b.baseRate ? 1 : 0))[0];
        return (
          <li key={p.id}>
            <Link href={`/p/${p.slug}`} className="group grid overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md">
              <div className="aspect-[4/3] bg-muted">
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(photo.key)} alt={photo.caption ?? p.name} className="size-full object-cover" loading="lazy" />
                )}
              </div>
              <div className="grid gap-1 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{PROPERTY_TYPE_LABELS[p.type]}</p>
                <h2 className="text-lg font-semibold group-hover:underline group-hover:underline-offset-4">{p.name}</h2>
                {p.address && (
                  <p className="flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPinIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{p.address}</span>
                  </p>
                )}
                {cheapest && cheapest.baseRate > 0n && (
                  <p className="mt-1 text-sm">
                    From <strong>{formatMoney(cheapest.baseRate, settings.currency, settings.locale)}</strong> /{" "}
                    {BOOKING_MODE_INFO[cheapest.bookingMode].one}
                  </p>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16">
      <Suspense fallback={<div className="h-36" />}>
        <Hero />
      </Suspense>
      <Suspense fallback={<div className="grid gap-6 sm:grid-cols-3">{[1, 2, 3].map((i) => <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />)}</div>}>
        <PropertyGrid />
      </Suspense>
    </main>
  );
}
