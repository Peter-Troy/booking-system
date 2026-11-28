import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/dal/staff";

export const metadata: Metadata = { title: "Guests" };

type Props = PageProps<"/manage/customers">;

async function CustomerList({ searchParams }: Pick<Props, "searchParams">) {
  await requireStaff();
  const { q: raw } = await searchParams;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const digits = q.replace(/\D/g, "");
  const customers = await prisma.customer.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
          ],
        }
      : {},
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { _count: { select: { bookings: true } } },
  });

  return (
    <div className="grid gap-4">
      <form className="flex gap-2 rounded-xl border bg-card p-3">
        <Input name="q" defaultValue={q} placeholder="Search name, phone or email" aria-label="Search guests" />
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          Search
        </button>
      </form>
      {customers.length === 0 ? (
        <EmptyState title={q ? "No guests match" : "No guests yet"}>Guests are added when you make a booking.</EmptyState>
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Email</TableHead>
                <TableHead className="text-right">Bookings</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/manage/customers/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                      {c.name}
                    </Link>
                  </TableCell>
                  <TableCell>{c.phone}</TableCell>
                  <TableCell className="text-muted-foreground">{c.email ?? "—"}</TableCell>
                  <TableCell className="text-right">{c._count.bookings}</TableCell>
                  <TableCell className="text-right">
                    {c.noShowCount > 0 && <Badge variant="destructive">{c.noShowCount} no-show</Badge>}
                    {c.blocked && (
                      <Badge variant="destructive" className="ml-1">
                        Blocked
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export default function CustomersPage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Guests" description="Everyone who has booked, with their history." />
      <Suspense fallback={<PageSkeleton />}>
        <CustomerList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
