import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DownloadIcon } from "lucide-react";
import { EmptyState, PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { requirePermission, visiblePropertiesWhere } from "@/lib/dal/staff";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { todayLocal } from "@/lib/bookings/time";
import { formatDateRange } from "@/lib/time";
import { periodPresets, readPeriod, type Period } from "@/lib/reports/period";
import { buildReport, type OccupancyRow } from "@/lib/reports/report";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

type Props = PageProps<"/manage/reports">;

const MEASURE = { NIGHT: "nights", DAY: "days", HOUR: "hours" } as const;
const SOURCE_LABELS = { PHONE: "Phone", WALK_IN: "Walk-in", ONLINE: "Online" } as const;
const METHOD_LABELS = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", EWALLET: "E-wallet", CARD: "Card", OTHER: "Other" } as const;

function query(period: Period, propertyId: string) {
  const q = new URLSearchParams({ from: period.from, to: period.to });
  if (propertyId) q.set("propertyId", propertyId);
  return q.toString();
}

function amount(n: number | null) {
  if (n === null) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function percent(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

/** A thin bar showing how full a unit type was; the number beside it carries the meaning. */
function Meter({ rate }: { rate: number | null }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="w-10 text-right tabular-nums">{percent(rate)}</span>
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted" aria-hidden>
        {rate !== null && rate > 0 && <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, rate * 100)}%` }} />}
      </div>
    </div>
  );
}

function overallRate(rows: OccupancyRow[]) {
  const counted = rows.filter((r) => r.mode !== "HOUR" && r.capacity !== null);
  const open = counted.reduce((s, r) => s + (r.capacity ?? 0) - r.blocked, 0);
  return open > 0 ? Math.min(1, counted.reduce((s, r) => s + r.sold, 0) / open) : null;
}

async function ReportContent({ searchParams }: Pick<Props, "searchParams">) {
  const staff = await requirePermission("report.view");
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const settings = await getSettings();
  const today = todayLocal(settings.timeZone);
  const period = readPeriod({ from: one(params.from), to: one(params.to) }, today);
  const propertyId = one(params.propertyId);
  if (propertyId && !can(staff, "report.view", propertyId)) notFound();

  const scope = propertyId ? [propertyId] : staff.role === "admin" ? "all" : staff.propertyIds;
  const [report, properties] = await Promise.all([
    buildReport(prisma, scope, period, settings.timeZone),
    prisma.property.findMany({ where: { ...visiblePropertiesWhere(staff), archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);
  const r = report.revenue;
  const qs = query(period, propertyId);
  const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
  const accepted = report.online.received ? Math.round((report.online.accepted / report.online.received) * 100) : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 rounded-xl border bg-card p-3">
        <form className="grid gap-2 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end">
          <div className="grid gap-1.5">
            <Label htmlFor="from">From</Label>
            <Input id="from" name="from" type="date" defaultValue={period.from} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="to">To</Label>
            <Input id="to" name="to" type="date" defaultValue={period.to} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="propertyId">Property</Label>
            <NativeSelect id="propertyId" name="propertyId" defaultValue={propertyId} className="w-full">
              <NativeSelectOption value="">{staff.role === "admin" ? "All properties" : "All my properties"}</NativeSelectOption>
              {properties.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <button type="submit" className={buttonVariants({ variant: "outline" })}>
            Show
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {periodPresets(today).map((p) => {
            const active = p.period.from === period.from && p.period.to === period.to;
            return (
              <Link
                key={p.label}
                href={`/manage/reports?${query(p.period, propertyId)}`}
                aria-current={active ? "true" : undefined}
                className={cn(buttonVariants({ variant: active ? "secondary" : "ghost", size: "sm" }))}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">{formatDateRange(asDate(period.from), asDate(period.to), settings.locale)}</strong> ·{" "}
          {period.days} days. Bookings count in the period their stay or event starts. Money collected counts payments by the day they were paid.
        </p>
        <div className="flex flex-wrap gap-2">
          {(["bookings", "payments", "occupancy"] as const).map((kind) => (
            <a key={kind} href={`/api/manage/export/${kind}?${qs}`} className={buttonVariants({ variant: "outline", size: "sm" })} download>
              <DownloadIcon />
              {kind[0].toUpperCase() + kind.slice(1)} (CSV)
            </a>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Booked" value={money(r.booked)} note={`${r.bookedCount} confirmed booking${r.bookedCount === 1 ? "" : "s"}`} />
        <Tile label="Collected" value={money(r.collected)} note="Payments received in this period" />
        <Tile label="Still to collect" value={money(r.balance)} note="Unpaid part of the booked amount" />
        <Tile label="Occupancy (rooms & days)" value={percent(overallRate(report.occupancy))} note={r.pendingCount ? `${r.pendingCount} waiting for confirmation (${money(r.pendingValue)})` : "Nothing waiting for confirmation"} />
      </div>

      <Section title="Occupancy" description="How full each type was. Blocked days (repairs, owner use) don't count as available.">
        {report.occupancy.length === 0 ? (
          <EmptyState title="No units yet">Add rooms, cottages or spaces to see occupancy.</EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Units</TableHead>
                  <TableHead className="text-right">Booked</TableHead>
                  <TableHead className="text-right">Waiting</TableHead>
                  <TableHead className="text-right">Blocked</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">Occupancy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.occupancy.map((row) => (
                  <TableRow key={row.unitTypeId}>
                    <TableCell>
                      <div className="font-medium">{row.unitTypeName}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.propertyName} · counted in {MEASURE[row.mode]}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.units}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.sold)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.pending)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.blocked)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.capacity)}</TableCell>
                    <TableCell>
                      <Meter rate={row.rate} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {report.occupancy.some((row) => row.mode === "HOUR" && row.capacity === null) && (
          <p className="mt-2 text-xs text-muted-foreground">Halls without opening hours show booked hours only.</p>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Money by property">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Property</TableHead>
                <TableHead className="text-right">Bookings</TableHead>
                <TableHead className="text-right">Booked</TableHead>
                <TableHead className="text-right">Collected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.byProperty.map((p) => (
                <TableRow key={p.propertyId}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.bookings}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(p.booked)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(p.collected)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Payments by method" description="Payments received in this period, at any booking.">
          {r.collectedByMethod.length === 0 ? (
            <EmptyState title="No payments in this period" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Payments</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.collectedByMethod.map((m) => (
                  <TableRow key={m.method}>
                    <TableCell className="font-medium">{METHOD_LABELS[m.method]}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(m.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>

      <Section title="Bookings by source" description="Where bookings came from. “Lost” means cancelled, declined, expired or no-show.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Source</TableHead>
              <TableHead className="text-right">All bookings</TableHead>
              <TableHead className="text-right">Booked</TableHead>
              <TableHead className="text-right">Booked value</TableHead>
              <TableHead className="text-right">Lost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.sources.map((s) => (
              <TableRow key={s.source}>
                <TableCell className="font-medium">{SOURCE_LABELS[s.source]}</TableCell>
                <TableCell className="text-right tabular-nums">{s.bookings}</TableCell>
                <TableCell className="text-right tabular-nums">{s.sold}</TableCell>
                <TableCell className="text-right tabular-nums">{money(s.soldValue)}</TableCell>
                <TableCell className="text-right tabular-nums">{s.lost}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="mt-3 text-sm text-muted-foreground">
          Online requests received in this period: <strong className="text-foreground">{report.online.received}</strong>
          {report.online.received > 0 && (
            <>
              {" "}· confirmed {report.online.accepted}
              {accepted !== null && ` (${accepted}%)`} · declined {report.online.declined} · expired without an answer {report.online.expired} · cancelled before confirming {report.online.cancelled} · still waiting {report.online.waiting}
            </>
          )}
          {r.noShowCount > 0 && <> · No-shows among bookings starting in this period: {r.noShowCount}</>}
        </p>
      </Section>
    </div>
  );
}

export default function ReportsPage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Reports" description="Occupancy, money booked and collected, and where bookings come from." />
      <Suspense fallback={<PageSkeleton />}>
        <ReportContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
