import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Building2Icon, PlusIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { listPropertiesFor } from "@/lib/dal/properties";
import { requireStaff } from "@/lib/dal/staff";
import { can } from "@/lib/permissions";
import { fileUrl } from "@/lib/storage";
import { PROPERTY_TYPE_LABELS } from "@/lib/validation/property";

export const metadata: Metadata = { title: "Properties" };

async function NewPropertyButton() {
  const staff = await requireStaff();
  if (!can(staff, "property.create")) return null;
  return (
    <Link href="/manage/properties/new" className={buttonVariants()}>
      <PlusIcon />
      New property
    </Link>
  );
}

async function PropertyList() {
  const staff = await requireStaff();
  const properties = await listPropertiesFor(staff);

  if (properties.length === 0) {
    return (
      <EmptyState title="No properties yet">
        {can(staff, "property.create")
          ? "Add your first resort, event place or villa to get started."
          : "You haven't been assigned to a property yet. Ask an admin."}
      </EmptyState>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {properties.map((property) => {
        const unitCount = property.unitTypes.reduce((sum, t) => sum + t._count.units, 0);
        const photo = property.photos[0];
        return (
          <li key={property.id}>
            <Link
              href={`/manage/properties/${property.id}`}
              className="flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:bg-muted/40"
            >
              <div className="flex aspect-[16/9] items-center justify-center bg-muted">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- photos are already resized on upload
                  <img src={fileUrl(photo.key)} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <Building2Icon className="size-10 text-muted-foreground/50" />
                )}
              </div>
              <div className="grid gap-1 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{property.name}</h2>
                  <Badge variant={property.isPublished ? "default" : "secondary"}>
                    {property.isPublished ? "On website" : "Hidden"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {PROPERTY_TYPE_LABELS[property.type]} · {property.unitTypes.length} types · {unitCount} units
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function PropertiesPage() {
  return (
    <>
      <PageHeader
        title="Properties"
        description="Your resorts, event places and other properties."
        actions={
          <Suspense fallback={null}>
            <NewPropertyButton />
          </Suspense>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <PropertyList />
      </Suspense>
    </>
  );
}
