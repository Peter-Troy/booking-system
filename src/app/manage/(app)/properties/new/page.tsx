import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { requirePermission } from "@/lib/dal/staff";
import { createProperty } from "../actions";
import { EMPTY_PROPERTY, PropertyForm } from "../property-form";

export const metadata: Metadata = { title: "New property" };

async function NewPropertyForm() {
  await requirePermission("property.create");
  return (
    <Section title="Details" description="You can change all of this later.">
      <PropertyForm action={createProperty} initial={EMPTY_PROPERTY} submitLabel="Create property" />
    </Section>
  );
}

export default function NewPropertyPage() {
  return (
    <>
      <PageHeader
        title="New property"
        description="Add a resort, event place, villa or any place you rent out."
        back={{ href: "/manage/properties", label: "Properties" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <NewPropertyForm />
      </Suspense>
    </>
  );
}
