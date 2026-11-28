import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { generatePassword } from "@/lib/staff-accounts";
import { createStaff } from "../actions";
import { NewStaffForm } from "../staff-forms";

export const metadata: Metadata = { title: "Add staff" };

async function NewStaff() {
  await requirePermission("staff.manage");
  const properties = await prisma.property.findMany({
    where: { archivedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return (
    <Section title="Account details">
      <NewStaffForm action={createStaff} properties={properties} suggestedPassword={generatePassword()} />
    </Section>
  );
}

export default function NewStaffPage() {
  return (
    <>
      <PageHeader
        title="Add staff"
        description="Create a sign-in for a manager or front-desk person."
        back={{ href: "/manage/staff", label: "Staff" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <NewStaff />
      </Suspense>
    </>
  );
}
