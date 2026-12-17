import type { Metadata } from "next";
import { Suspense } from "react";
import { DownloadIcon } from "lucide-react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { requirePermission } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { dateOrderFor } from "@/lib/import/parse";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Import bookings" };

const COLUMNS: [string, string, string][] = [
  ["Property", "Yes", "The property's name, as in Properties."],
  ["Unit", "Yes", "The room, cottage or space, e.g. 101 or Main Hall."],
  ["Unit type", "Only if two units share a name", "e.g. Deluxe Room."],
  ["Start date", "Yes", "Check-in date, first day, or event date."],
  ["End date", "For nights and days", "Check-out date (by night) or last day (by day)."],
  ["Start time, End time", "For halls booked by the hour", "e.g. 14:00 and 22:00, or 2:00 PM. An end before the start means the next day."],
  ["Guest name, Phone", "Yes", "The person who booked."],
  ["Email", "No", ""],
  ["Guests", "No", "Number of people. Empty means the type's normal number."],
  ["Status", "No", "Confirmed (default), or Checked in for guests staying now."],
  ["Source", "No", "Phone (default) or Walk-in."],
  ["Total", "No", "The price you agreed. Empty means today's price is worked out."],
  ["Paid, Paid on, Payment method", "No", "What the guest already paid, when, and how (Cash, Bank transfer, E-wallet, Card, Other)."],
  ["Event type, Notes", "No", ""],
];

async function DateHint() {
  const settings = await getSettings();
  const dmy = dateOrderFor(settings.locale) === "DMY";
  return (
    <p className="text-sm text-muted-foreground">
      Dates: 2026-12-20 always works. With your number format, {dmy ? "20/12/2026 means 20 December" : "12/20/2026 means December 20"} too.
    </p>
  );
}

async function ImportContent() {
  await requirePermission("data.import");
  return (
    <div className="grid gap-6">
      <Section
        title="1. Fill in the template"
        description="One row per booked unit. A booking of 3 rooms is 3 rows. Only current and future bookings are needed."
        actions={
          <a href="/api/manage/import/template" className={buttonVariants({ variant: "outline" })} download>
            <DownloadIcon />
            Download template
          </a>
        }
      >
        <div className="grid gap-3">
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="p-2 font-medium">Column</th>
                  <th className="p-2 font-medium">Needed?</th>
                  <th className="p-2 font-medium">What to write</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {COLUMNS.map(([name, needed, what]) => (
                  <tr key={name}>
                    <td className="p-2 font-medium whitespace-nowrap">{name}</td>
                    <td className="p-2 text-muted-foreground">{needed}</td>
                    <td className="p-2">{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Suspense fallback={null}>
            <DateHint />
          </Suspense>
          <p className="text-sm text-muted-foreground">
            In Excel: File → Save as → <strong>CSV UTF-8</strong>. In Google Sheets: File → Download → <strong>Comma-separated values</strong>.
          </p>
        </div>
      </Section>
      <Section title="2. Upload and check" description="The double-booking rule applies: rows that clash with each other or with existing bookings are shown and left out. No emails are sent to guests.">
        <ImportWizard />
      </Section>
    </div>
  );
}

export default function ImportPage() {
  return (
    <>
      <PageHeader back={{ href: "/manage/bookings", label: "Bookings" }} title="Import bookings" description="Bring in bookings from your notebook, spreadsheet or old system." />
      <Suspense fallback={<PageSkeleton />}>
        <ImportContent />
      </Suspense>
    </>
  );
}
