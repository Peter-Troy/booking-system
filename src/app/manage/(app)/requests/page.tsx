import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertTriangleIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listWaitingRequests } from "@/lib/dal/requests";
import { requireStaff } from "@/lib/dal/staff";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { formatMoment, formatPeriod } from "@/lib/bookings/format";

export const metadata: Metadata = { title: "Requests" };

async function RequestList() {
  const staff = await requireStaff();
  const [requests, settings] = await Promise.all([listWaitingRequests(staff), getSettings()]);
  const now = new Date().getTime();

  if (requests.length === 0) {
    return (
      <EmptyState title="No requests waiting">
        {settings.onlineRequests
          ? "New online requests appear here, and you'll get a pop-up and an email when one arrives."
          : "Online requests are switched off. An admin can switch them on in Settings → Online booking."}
      </EmptyState>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Hold ends</TableHead>
            <TableHead>Guest</TableHead>
            <TableHead>What & when</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((b) => {
            const first = b.items[0];
            const soon = b.holdExpiresAt && b.holdExpiresAt.getTime() - now < 2 * 3_600_000;
            return (
              <TableRow key={b.id}>
                <TableCell className="whitespace-nowrap">
                  <span className={soon ? "flex items-center gap-1 font-medium text-destructive" : ""}>
                    {soon && <AlertTriangleIcon className="size-4" />}
                    {b.holdExpiresAt ? formatMoment(b.holdExpiresAt, settings.timeZone, settings.locale) : "—"}
                  </span>
                  <div className="text-xs text-muted-foreground">received {formatMoment(b.createdAt, settings.timeZone, settings.locale)}</div>
                </TableCell>
                <TableCell>
                  <Link href={`/manage/bookings/${b.id}`} className="font-medium underline-offset-4 hover:underline">
                    {b.customer.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {b.customer.phone}
                    {b.customer.email && ` · ${b.customer.email}`}
                  </div>
                  {b.customer.noShowCount > 0 && (
                    <div className="text-xs text-destructive">{b.customer.noShowCount} earlier no-show(s)</div>
                  )}
                </TableCell>
                <TableCell>
                  <div>
                    {b.property.name} · {b.items.length > 1 ? `${b.items.length} × ` : ""}
                    {first?.unit.unitType.name} ({b.items.map((i) => i.unit.name).join(", ")})
                  </div>
                  {first && (
                    <div className="text-xs text-muted-foreground">
                      {formatPeriod(first.startAt, first.endAt, settings.timeZone, settings.locale)} · {b.guests} guest
                      {b.guests === 1 ? "" : "s"}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(b.total, settings.currency, settings.locale)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function RequestsPage() {
  return (
    <>
      <PageHeader
        title="Requests"
        description="Booking requests from the website. Open one to confirm, decline, or give it more time."
      />
      <Suspense fallback={<PageSkeleton />}>
        <RequestList />
      </Suspense>
    </>
  );
}
