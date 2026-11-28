import type { Metadata } from "next";
import { Suspense } from "react";
import { DownloadIcon } from "lucide-react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { buttonVariants } from "@/components/ui/button";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { formatMoney, formatPercent } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { listTimeZones } from "@/lib/time";
import {
  createFee,
  deleteFee,
  removeLogo,
  toggleFee,
  updateBusinessSettings,
  updateOnlineBookingSettings,
  updatePricingSettings,
  updateRegionalSettings,
  uploadLogo,
} from "./actions";
import {
  BusinessForm,
  FeesManager,
  LogoForm,
  OnlineBookingForm,
  PricingForm,
  RegionalForm,
} from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

// Formats offered for numbers, prices and dates. Screens stay in English.
const LOCALES = [
  "en-US", "en-GB", "en-AU", "en-CA", "en-IE", "en-IN", "en-NZ", "en-PH", "en-SG", "en-ZA",
  "es-ES", "es-MX", "fr-FR", "de-DE", "it-IT", "nl-NL", "pt-PT", "pt-BR",
  "id-ID", "ms-MY", "th-TH", "vi-VN", "ja-JP", "ko-KR", "zh-CN", "zh-TW",
];

function currencyOptions(locale: string) {
  const names = new Intl.DisplayNames([locale, "en"], { type: "currency" });
  let codes: string[];
  try {
    codes = Intl.supportedValuesOf("currency");
  } catch {
    codes = ["USD", "EUR", "GBP"];
  }
  return codes.map((code) => ({ value: code, label: `${code} — ${names.of(code) ?? code}` }));
}

function localeOptions(current: string) {
  const list = LOCALES.includes(current) ? LOCALES : [current, ...LOCALES];
  const sample = 1234567.89;
  return list.map((locale) => {
    let example = "";
    try {
      const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 11, 24)));
      example = ` — ${new Intl.NumberFormat(locale).format(sample)} · ${date}`;
    } catch {
      // keep the plain code
    }
    return { value: locale, label: `${locale}${example}` };
  });
}

async function SettingsContent() {
  await requirePermission("settings.manage");
  const [settings, fees, pricedTypes] = await Promise.all([
    getSettings(),
    prisma.fee.findMany({ where: { propertyId: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.unitType.count({ where: { baseRate: { gt: 0 } } }),
  ]);

  return (
    <div className="grid gap-6">
      <Section title="Business details" description="Shown to guests on your booking website and in emails.">
        <BusinessForm
          action={updateBusinessSettings}
          initial={{
            businessName: settings.businessName,
            tagline: settings.tagline ?? "",
            contactEmail: settings.contactEmail ?? "",
            contactPhone: settings.contactPhone ?? "",
            address: settings.address ?? "",
            websiteUrl: settings.websiteUrl ?? "",
            facebookUrl: settings.facebookUrl ?? "",
            instagramUrl: settings.instagramUrl ?? "",
            primaryColor: settings.primaryColor,
          }}
        />
      </Section>

      <Section title="Logo">
        <LogoForm
          logoUrl={settings.logoKey ? fileUrl(settings.logoKey) : null}
          uploadAction={uploadLogo}
          removeAction={removeLogo}
        />
      </Section>

      <Section
        title="Currency, format & time zone"
        description="Set these before entering prices. All bookings use this time zone."
      >
        <RegionalForm
          action={updateRegionalSettings}
          initial={{ currency: settings.currency, locale: settings.locale, timeZone: settings.timeZone }}
          currencies={currencyOptions(settings.locale)}
          locales={localeOptions(settings.locale)}
          timeZones={listTimeZones().map((tz) => ({ value: tz, label: tz.replaceAll("_", " ") }))}
          hasPrices={pricedTypes > 0}
        />
      </Section>

      <Section title="Weekend prices" description="Which nights and days use the weekend price.">
        <PricingForm action={updatePricingSettings} weekendNights={settings.weekendNights} weekendDays={settings.weekendDays} />
      </Section>

      <Section title="Taxes & fees" description="Applied to every booking at every property.">
        <FeesManager
          currency={settings.currency}
          actions={{ create: createFee, toggle: toggleFee, remove: deleteFee }}
          fees={fees.map((fee) => ({
            id: fee.id,
            name: fee.name,
            amount: fee.type === "PERCENT" ? formatPercent(fee.amount) : formatMoney(fee.amount, settings.currency, settings.locale),
            inclusive: fee.inclusive,
            isActive: fee.isActive,
          }))}
        />
      </Section>

      <Section title="Online booking requests" description="How the booking website handles requests from guests.">
        <OnlineBookingForm
          action={updateOnlineBookingSettings}
          initial={{
            holdHours: settings.holdHours,
            cancelCutoffHours: settings.cancelCutoffHours,
            maxOpenRequests: settings.maxOpenRequests,
            onlineRequests: settings.onlineRequests,
          }}
        />
      </Section>

      <Section
        title="Your data"
        description="Download everything in one file: properties, prices, guests, bookings, payments, staff (without passwords) and the change log. Keep a copy for your records, or hand it over if you move to another system."
      >
        <div className="grid gap-2 text-sm">
          <a href="/api/manage/export/everything" className={buttonVariants({ variant: "outline", className: "w-fit" })} download>
            <DownloadIcon />
            Export everything (JSON)
          </a>
          <p className="text-muted-foreground">
            Photos aren&apos;t inside the file; they are kept in the photo storage. Spreadsheets of bookings, payments and occupancy are on the Reports page.
          </p>
        </div>
      </Section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Business details, currency, and booking rules for every property." />
      <Suspense fallback={<PageSkeleton />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}
