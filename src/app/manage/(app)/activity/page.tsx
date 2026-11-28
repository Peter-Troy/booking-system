import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { auditChanges } from "@/lib/audit-diff";
import { formatMoment } from "@/lib/bookings/format";
import { addDays, isLocalDate, localToInstant } from "@/lib/bookings/time";

export const metadata: Metadata = { title: "Change log" };

type Props = PageProps<"/manage/activity">;

const PAGE_SIZE = 50;

const AREAS: Record<string, string> = {
  Booking: "Bookings & payments",
  Customer: "Guests",
  Property: "Properties",
  UnitType: "Unit types",
  Unit: "Units & blocks",
  SeasonalRate: "Special prices",
  Fee: "Tax & charges",
  AddOn: "Add-ons",
  Photo: "Photos",
  StaffUser: "Staff",
  Setting: "Settings & exports",
};

function entityHref(entityType: string, entityId: string | null): string | null {
  if (!entityId) return null;
  switch (entityType) {
    case "Booking":
      return `/manage/bookings/${entityId}`;
    case "Customer":
      return `/manage/customers/${entityId}`;
    case "Property":
      return `/manage/properties/${entityId}`;
    case "StaffUser":
      return `/manage/staff/${entityId}`;
    default:
      return null;
  }
}

async function ActivityList({ searchParams }: Pick<Props, "searchParams">) {
  await requirePermission("audit.view");
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const settings = await getSettings();
  const q = one(params.q).trim();
  const area = AREAS[one(params.area)] ? one(params.area) : "";
  const from = isLocalDate(one(params.from)) ? one(params.from) : "";
  const to = isLocalDate(one(params.to)) ? one(params.to) : "";
  const page = Math.max(1, Math.min(1000, Number.parseInt(one(params.page), 10) || 1));

  const and: Prisma.AuditLogWhereInput[] = [];
  if (area) and.push({ entityType: area });
  if (q) {
    and.push({
      OR: [
        { summary: { contains: q, mode: "insensitive" } },
        { actorName: { contains: q, mode: "insensitive" } },
        { action: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (from) and.push({ createdAt: { gte: localToInstant(from, 0, settings.timeZone) } });
  if (to) and.push({ createdAt: { lt: localToInstant(addDays(to, 1), 0, settings.timeZone) } });
  const where: Prisma.AuditLogWhereInput = and.length ? { AND: and } : {};

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  const hasMore = rows.length > PAGE_SIZE;
  const shown = rows.slice(0, PAGE_SIZE);

  const pageHref = (p: number) => {
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (area) qs.set("area", area);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    qs.set("page", String(p));
    return `/manage/activity?${qs}`;
  };

  return (
    <div className="grid gap-4">
      <form className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[2fr_1.2fr_1fr_1fr_auto]">
        <Input name="q" defaultValue={q} placeholder="Search: BK- code, name, staff member…" aria-label="Search" />
        <NativeSelect name="area" defaultValue={area} className="w-full" aria-label="Area">
          <NativeSelectOption value="">Everything</NativeSelectOption>
          {Object.entries(AREAS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Input name="from" type="date" defaultValue={from} aria-label="From" />
        <Input name="to" type="date" defaultValue={to} aria-label="To" />
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          Filter
        </button>
      </form>

      {shown.length === 0 ? (
        <EmptyState title="No changes found">Try other filters.</EmptyState>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {shown.map((row) => {
            const changes = auditChanges(row.before, row.after);
            const href = entityHref(row.entityType, row.entityId);
            return (
              <li key={row.id} className="grid gap-1 p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">
                    {href ? (
                      <Link href={href} className="underline-offset-4 hover:underline">
                        {row.summary ?? row.action}
                      </Link>
                    ) : (
                      (row.summary ?? row.action)
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatMoment(row.createdAt, settings.timeZone, settings.locale)}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {row.actorName ?? "System or website"} · {AREAS[row.entityType] ?? row.entityType} · <code>{row.action}</code>
                  {row.ipAddress && ` · ${row.ipAddress}`}
                </div>
                {changes.length > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      {changes.length} detail{changes.length === 1 ? "" : "s"}
                    </summary>
                    <table className="mt-2 w-full table-fixed text-xs">
                      <thead className="text-left text-muted-foreground">
                        <tr>
                          <th className="w-1/4 pb-1 font-medium">Field</th>
                          <th className="w-[37.5%] pb-1 font-medium">Before</th>
                          <th className="w-[37.5%] pb-1 font-medium">After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {changes.map((c) => (
                          <tr key={c.field} className="align-top">
                            <td className="py-0.5 pr-2 font-mono">{c.field}</td>
                            <td className="py-0.5 pr-2 break-words text-muted-foreground">{c.before}</td>
                            <td className="py-0.5 break-words">{c.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(page > 1 || hasMore) && (
        <div className="flex items-center justify-between">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore ? (
            <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Older
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}

export default function ActivityPage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Change log" description="Who changed what, and when. Entries can't be edited or deleted from the app." />
      <Suspense fallback={<PageSkeleton />}>
        <ActivityList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
