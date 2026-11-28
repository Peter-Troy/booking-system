import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { EmptyState, PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/dal/staff";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { formatMoment, formatPeriod, STATUS_BADGE } from "@/lib/bookings/format";
import { STATUS_LABELS } from "@/lib/bookings/status";
import { eraseCustomerAction, setCustomerBlocked, updateCustomer } from "../actions";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Guest" };

type Props = PageProps<"/manage/customers/[customerId]">;

async function CustomerDetail({ params }: Pick<Props, "params">) {
  const staff = await requireStaff();
  const { customerId } = await params;
  const [customer, settings] = await Promise.all([
    prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        bookings: {
          where: staff.role === "admin" ? {} : { propertyId: { in: staff.propertyIds } },
          orderBy: { createdAt: "desc" },
          include: { property: { select: { name: true } }, items: { orderBy: { startAt: "asc" }, take: 1 } },
        },
      },
    }),
    getSettings(),
  ]);
  if (!customer) notFound();
  const erased = Boolean(customer.erasedAt);
  const canBlock = staff.role !== "frontdesk" && !erased;
  const canErase = can(staff, "guest.erase") && !erased;

  return (
    <>
      <PageHeader
        back={{ href: "/manage/customers", label: "Guests" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {customer.name}
            {customer.noShowCount > 0 && <Badge variant="destructive">{customer.noShowCount} no-show</Badge>}
            {customer.blocked && <Badge variant="destructive">Blocked</Badge>}
          </span>
        }
        description={
          erased
            ? `Personal details removed on request, ${formatMoment(customer.erasedAt!, settings.timeZone, settings.locale)}.`
            : `${customer.phone}${customer.email ? ` · ${customer.email}` : ""}`
        }
      />
      <div className="grid gap-6">
        <Section title="Bookings">
          {customer.bookings.length === 0 ? (
            <EmptyState title="No bookings at your properties" />
          ) : (
            <ul className="divide-y rounded-lg border text-sm">
              {customer.bookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 p-3">
                  <Link href={`/manage/bookings/${b.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                    {b.ref}
                  </Link>
                  <span className="flex-1 text-muted-foreground">
                    {b.property.name}
                    {b.items[0] && ` · ${formatPeriod(b.items[0].startAt, b.items[0].endAt, settings.timeZone, settings.locale)}`}
                  </span>
                  <span className="tabular-nums">{formatMoney(b.total, settings.currency, settings.locale)}</span>
                  <Badge variant={STATUS_BADGE[b.status]}>{STATUS_LABELS[b.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {!erased && (
          <Section title="Details">
            <CustomerForm
              action={updateCustomer}
              customer={{ id: customer.id, name: customer.name, phone: customer.phone, email: customer.email, notes: customer.notes }}
            />
          </Section>
        )}
        {canBlock && (
          <Section
            title={customer.blocked ? "Unblock guest" : "Block guest"}
            description="Blocked guests can't send online booking requests. Staff can still book them by phone."
          >
            <ActionForm action={setCustomerBlocked} hidden={{ customerId: customer.id, blocked: String(!customer.blocked) }}>
              {customer.blocked ? (
                <Button type="submit" variant="outline">
                  Unblock guest
                </Button>
              ) : (
                <ConfirmSubmit confirmText={`Block ${customer.name} from online requests?`} size="default">
                  Block guest
                </ConfirmSubmit>
              )}
            </ActionForm>
          </Section>
        )}
        {canErase && (
          <Section
            title="Remove personal details"
            description="When a guest asks to be forgotten. Their name, phone, email, notes and online account are deleted, also from the change log. Bookings and payments stay (without the name) so your reports remain correct. This can't be undone."
          >
            <ActionForm action={eraseCustomerAction} hidden={{ customerId: customer.id }} className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="erase-confirm">Type REMOVE to confirm</Label>
                <Input id="erase-confirm" name="confirm" autoComplete="off" className="w-48" />
              </div>
              <ConfirmSubmit confirmText={`Permanently remove ${customer.name}'s personal details?`} size="default">
                Remove personal details
              </ConfirmSubmit>
            </ActionForm>
          </Section>
        )}
      </div>
    </>
  );
}

export default function CustomerPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerDetail params={params} />
    </Suspense>
  );
}
