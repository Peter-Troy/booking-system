import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PlusIcon, UploadIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { listBookings } from "@/lib/dal/bookings";
import { requireStaff, visiblePropertiesWhere } from "@/lib/dal/staff";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { formatPeriod, STATUS_BADGE } from "@/lib/bookings/format";
import { BOOKING_STATUSES, STATUS_LABELS } from "@/lib/bookings/status";

export const metadata: Metadata = { title: "Bookings" };

type Props = PageProps<"/manage/bookings">;

async function BookingList({ searchParams }: Pick<Props, "searchParams">) {
  const staff = await requireStaff();
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const filters = {
    q: one(params.q),
    status: one(params.status),
    propertyId: one(params.propertyId),
    view: (["upcoming", "past", "all"].includes(one(params.view)) ? one(params.view) : "upcoming") as "upcoming" | "past" | "all",
  };
  const [bookings, settings, properties] = await Promise.all([
    listBookings(staff, filters),
    getSettings(),
    prisma.property.findMany({ where: { ...visiblePropertiesWhere(staff), archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const money = (a: bigint) => formatMoney(a, settings.currency, settings.locale);

  return (
    <div className="grid gap-4">
      <form className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <Input name="q" defaultValue={filters.q} placeholder="Search name, phone or BK- code" aria-label="Search" />
        <NativeSelect name="view" defaultValue={filters.view} className="w-full" aria-label="When">
          <NativeSelectOption value="upcoming">Upcoming & current</NativeSelectOption>
          <NativeSelectOption value="past">Past</NativeSelectOption>
          <NativeSelectOption value="all">All</NativeSelectOption>
        </NativeSelect>
        <NativeSelect name="status" defaultValue={filters.status} className="w-full" aria-label="Status">
          <NativeSelectOption value="">Any status</NativeSelectOption>
          {BOOKING_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {STATUS_LABELS[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect name="propertyId" defaultValue={filters.propertyId} className="w-full" aria-label="Property">
          <NativeSelectOption value="">All properties</NativeSelectOption>
          {properties.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          Filter
        </button>
      </form>

      {bookings.length === 0 ? (
        <EmptyState title="No bookings found">Try other filters, or make a new booking.</EmptyState>
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Booking</TableHead>
                <TableHead>Guest</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bookings.map((b) => {
                const balance = b.total - b.paid;
                const first = b.items[0];
                return (
                  <TableRow key={b.id}>
                    <TableCell>
                      <Link href={`/manage/bookings/${b.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                        {b.ref}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {b.property.name} · {b.items.map((i) => i.unit.name).join(", ")}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>{b.customer.name}</div>
                      <div className="text-xs text-muted-foreground">{b.customer.phone}</div>
                    </TableCell>
                    <TableCell className="text-sm whitespace-normal">
                      {first ? formatPeriod(first.startAt, first.endAt, settings.timeZone, settings.locale) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[b.status]}>{STATUS_LABELS[b.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(b.total)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {balance > 0n ? money(balance) : <span className="text-muted-foreground">Paid</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

async function ImportLink() {
  const staff = await requireStaff();
  if (!can(staff, "data.import")) return null;
  return (
    <Link href="/manage/bookings/import" className={buttonVariants({ variant: "outline" })}>
      <UploadIcon />
      Import
    </Link>
  );
}

export default function BookingsPage({ searchParams }: Props) {
  return (
    <>
      <PageHeader
        title="Bookings"
        description="Phone, walk-in and online bookings at your properties."
        actions={
          <>
            <Suspense fallback={null}>
              <ImportLink />
            </Suspense>
            <Link href="/manage/bookings/new" className={buttonVariants()}>
              <PlusIcon />
              New booking
            </Link>
          </>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <BookingList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
