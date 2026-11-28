import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { getSettings } from "@/lib/settings";
import { createUnitType } from "../actions";
import { EMPTY_UNIT_TYPE, UnitTypeForm } from "../unit-type-form";

export const metadata: Metadata = { title: "Add type" };

type Params = PageProps<"/manage/properties/[propertyId]/unit-types/new">["params"];

async function NewUnitType({ params }: { params: Params }) {
  const { propertyId } = await params;
  await requirePermission("property.edit", propertyId);
  const [property, settings] = await Promise.all([
    prisma.property.findFirst({ where: { id: propertyId, archivedAt: null }, select: { id: true, name: true, type: true } }),
    getSettings(),
  ]);
  if (!property) notFound();

  const initial = {
    ...EMPTY_UNIT_TYPE,
    propertyId: property.id,
    ...(property.type === "EVENT_PLACE"
      ? { label: "Hall", bookingMode: "HOUR" as const, minDuration: "2", bufferMinutes: "60" }
      : {}),
  };

  return (
    <>
      <PageHeader
        title="Add a type"
        description={`For ${property.name}. After saving, you'll add the individual units (e.g. room numbers).`}
        back={{ href: `/manage/properties/${property.id}`, label: property.name }}
      />
      <Section title="Type details">
        <UnitTypeForm action={createUnitType} initial={initial} currency={settings.currency} submitLabel="Save and add units" />
      </Section>
    </>
  );
}

export default function NewUnitTypePage({ params }: PageProps<"/manage/properties/[propertyId]/unit-types/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewUnitType params={params} />
    </Suspense>
  );
}
