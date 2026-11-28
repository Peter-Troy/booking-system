import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { isStaffRole, ROLE_LABELS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Staff" };

async function StaffList() {
  const me = await requirePermission("staff.manage");
  const users = await prisma.staffUser.findMany({
    orderBy: [{ banned: "asc" }, { name: "asc" }],
    include: {
      propertyAccess: { include: { property: { select: { name: true, archivedAt: true } } } },
      sessions: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
    },
  });

  return (
    <div className="rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Properties</TableHead>
            <TableHead>2-step login</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => {
            const role = isStaffRole(user.role) ? user.role : null;
            const properties = user.propertyAccess.filter((a) => !a.property.archivedAt).map((a) => a.property.name);
            return (
              <TableRow key={user.id}>
                <TableCell>
                  <Link href={`/manage/staff/${user.id}`} className="font-medium underline-offset-4 hover:underline">
                    {user.name}
                  </Link>
                  {user.id === me.id && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}
                  <div className="text-xs text-muted-foreground">{user.email}</div>
                </TableCell>
                <TableCell>{role ? ROLE_LABELS[role] : "Unknown"}</TableCell>
                <TableCell className="max-w-64 whitespace-normal text-sm">
                  {role === "admin" ? "All properties" : properties.join(", ") || "None"}
                </TableCell>
                <TableCell>
                  {user.twoFactorEnabled ? <Badge>On</Badge> : <Badge variant="secondary">Off</Badge>}
                </TableCell>
                <TableCell>
                  {user.banned ? (
                    <Badge variant="destructive">Deactivated</Badge>
                  ) : (
                    <Badge variant="outline">Active</Badge>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function StaffPage() {
  return (
    <>
      <PageHeader
        title="Staff"
        description="Who can sign in, what they can do, and which properties they work at."
        actions={
          <Link href="/manage/staff/new" className={buttonVariants()}>
            <PlusIcon />
            Add staff
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <StaffList />
      </Suspense>
    </>
  );
}
