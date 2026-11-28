import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EyeIcon, EyeOffIcon, PlusIcon } from "lucide-react";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { EmptyState, PageHeader, Section } from "@/components/manage/page-header";
import { PhotoManager } from "@/components/manage/photo-manager";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getPropertyDetail } from "@/lib/dal/properties";
import { requirePermission } from "@/lib/dal/staff";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { timeToInput } from "@/lib/time";
import { BOOKING_MODE_INFO, PROPERTY_TYPE_LABELS } from "@/lib/validation/property";
import {
  archiveProperty,
  createAddOn,
  deleteAddOn,
  deletePhoto,
  setPropertyPublished,
  toggleAddOn,
  updateProperty,
  uploadPhoto,
} from "../actions";
import { PropertyForm } from "../property-form";
import { AddOns } from "./add-ons";

export const metadata: Metadata = { title: "Property" };

async function PropertyContent({ params }: { params: PageProps<"/manage/properties/[propertyId]">["params"] }) {
  const { propertyId } = await params;
  const staff = await requirePermission("property.view", propertyId);
  const [property, settings] = await Promise.all([getPropertyDetail(propertyId), getSettings()]);
  if (!property) notFound();

  const canEdit = can(staff, "property.edit", propertyId);
  const canArchive = can(staff, "property.archive", propertyId);
  const money = (amount: bigint) => formatMoney(amount, settings.currency, settings.locale);

  return (
    <>
      <PageHeader
        back={{ href: "/manage/properties", label: "Properties" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {property.name}
            <Badge variant={property.isPublished ? "default" : "secondary"}>
              {property.isPublished ? "On website" : "Hidden from website"}
            </Badge>
          </span>
        }
        description={`${PROPERTY_TYPE_LABELS[property.type]}${property.address ? ` · ${property.address}` : ""}`}
        actions={
          canEdit && (
            <ActionForm
              action={setPropertyPublished}
              hidden={{ propertyId: property.id, publish: String(!property.isPublished) }}
            >
              <Button type="submit" variant="outline">
                {property.isPublished ? <EyeOffIcon /> : <EyeIcon />}
                {property.isPublished ? "Hide from website" : "Show on website"}
              </Button>
            </ActionForm>
          )
        }
      />

      <div className="grid gap-6">
        <Section
          title="Rooms, cottages & spaces"
          description="Each type has its own price, rules and list of units (e.g. Deluxe Room → rooms 201, 202)."
          actions={
            canEdit && (
              <Link href={`/manage/properties/${property.id}/unit-types/new`} className={buttonVariants({ size: "sm" })}>
                <PlusIcon />
                Add type
              </Link>
            )
          }
        >
          {property.unitTypes.length === 0 ? (
            <EmptyState title="Nothing to book yet">Add a type, such as “Deluxe Room” or “Function Hall”.</EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Booked</TableHead>
                  <TableHead className="text-right">Guests</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Units</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {property.unitTypes.map((type) => {
                  const mode = BOOKING_MODE_INFO[type.bookingMode];
                  return (
                    <TableRow key={type.id}>
                      <TableCell>
                        <Link
                          href={`/manage/properties/${property.id}/unit-types/${type.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {type.name}
                        </Link>
                        {!type.isActive && (
                          <Badge variant="secondary" className="ml-2">
                            Not bookable
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{mode.label}</TableCell>
                      <TableCell className="text-right">
                        {type.baseCapacity === type.maxCapacity
                          ? type.maxCapacity
                          : `${type.baseCapacity}–${type.maxCapacity}`}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {money(type.baseRate)} / {mode.one}
                        {type.weekendRate !== null && (
                          <div className="text-xs text-muted-foreground">weekend {money(type.weekendRate)}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{type._count.units}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Section>

        <Section title="Details" description={canEdit ? undefined : "Only managers and admins can change these."}>
          <PropertyForm
            action={updateProperty}
            submitLabel="Save details"
            readOnly={!canEdit}
            initial={{
              id: property.id,
              name: property.name,
              type: property.type,
              description: property.description ?? "",
              address: property.address ?? "",
              mapUrl: property.mapUrl ?? "",
              contactPhone: property.contactPhone ?? "",
              contactEmail: property.contactEmail ?? "",
              checkInTime: timeToInput(property.checkInMinutes),
              checkOutTime: timeToInput(property.checkOutMinutes),
              amenities: property.amenities.join(", "),
              houseRules: property.houseRules ?? "",
              cancellationPolicy: property.cancellationPolicy ?? "",
            }}
          />
        </Section>

        <Section title="Photos" description="The first photo is used as the main picture.">
          <PhotoManager
            canEdit={canEdit}
            target={{ propertyId: property.id }}
            uploadAction={uploadPhoto}
            deleteAction={deletePhoto}
            photos={property.photos.map((p) => ({
              id: p.id,
              url: fileUrl(p.key),
              caption: p.caption,
              width: p.width,
              height: p.height,
            }))}
          />
        </Section>

        <Section title="Extras" description="Optional add-ons guests or staff can add to a booking.">
          <AddOns
            propertyId={property.id}
            canEdit={canEdit}
            currency={settings.currency}
            actions={{ create: createAddOn, toggle: toggleAddOn, remove: deleteAddOn }}
            addOns={property.addOns.map((a) => ({
              id: a.id,
              name: a.name,
              description: a.description,
              price: money(a.price),
              pricing: a.pricing,
              isActive: a.isActive,
            }))}
          />
        </Section>

        {canArchive && (
          <Section
            title="Archive property"
            description="Archived properties disappear from lists and the website. Their history is kept."
          >
            <ActionForm action={archiveProperty} hidden={{ propertyId: property.id }}>
              <ConfirmSubmit confirmText={`Archive “${property.name}”? It will disappear from lists and the website.`}>
                Archive property
              </ConfirmSubmit>
            </ActionForm>
          </Section>
        )}
      </div>
    </>
  );
}

export default function PropertyPage({ params }: PageProps<"/manage/properties/[propertyId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PropertyContent params={params} />
    </Suspense>
  );
}
