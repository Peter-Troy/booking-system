"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { staffWithPermission } from "@/lib/dal/staff";
import { propertyIdOfUnitType } from "@/lib/dal/properties";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { PhotoError, storePhoto } from "@/lib/images";
import { currencyDecimals } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { uniqueSlug } from "@/lib/slug";
import { deleteStoredFile } from "@/lib/storage";
import { addOnSchema, propertySchema } from "@/lib/validation/property";

const NO_PERMISSION = "You don't have permission to do this. Ask an admin if you need access.";

function propertyData(input: ReturnType<typeof propertySchema.parse>) {
  return {
    name: input.name,
    type: input.type,
    description: input.description,
    address: input.address,
    mapUrl: input.mapUrl,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail,
    checkInMinutes: input.checkInTime,
    checkOutMinutes: input.checkOutTime,
    amenities: input.amenities,
    houseRules: input.houseRules,
    cancellationPolicy: input.cancellationPolicy,
  };
}

export async function createProperty(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const staff = await staffWithPermission("property.create");
  if (!staff) return errorState(NO_PERMISSION, values);

  const parsed = propertySchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const slug = await uniqueSlug(parsed.data.name, async (s) =>
    Boolean(await prisma.property.findUnique({ where: { slug: s }, select: { id: true } })),
  );
  const property = await prisma.$transaction(async (tx) => {
    const created = await tx.property.create({ data: { ...propertyData(parsed.data), slug } });
    await writeAudit(staff, {
      action: "property.create",
      entityType: "Property",
      entityId: created.id,
      summary: `Created property “${created.name}”`,
      after: created,
    }, tx);
    return created;
  });

  redirect(`/manage/properties/${property.id}`);
}

export async function updateProperty(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const propertyId = values.propertyId ?? "";
  const staff = await staffWithPermission("property.edit", propertyId);
  if (!staff) return errorState(NO_PERMISSION, values);

  const parsed = propertySchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const before = await prisma.property.findFirst({ where: { id: propertyId, archivedAt: null } });
  if (!before) return errorState("This property no longer exists.", values);

  await prisma.$transaction(async (tx) => {
    const after = await tx.property.update({ where: { id: propertyId }, data: propertyData(parsed.data) });
    await writeAudit(staff, {
      action: "property.update",
      entityType: "Property",
      entityId: propertyId,
      summary: `Updated details of “${after.name}”`,
      before,
      after,
    }, tx);
  });

  refresh();
  return successState("Property details saved.");
}

export async function setPropertyPublished(_prev: FormState, formData: FormData): Promise<FormState> {
  const propertyId = String(formData.get("propertyId") ?? "");
  const publish = formData.get("publish") === "true";
  const staff = await staffWithPermission("property.edit", propertyId);
  if (!staff) return errorState(NO_PERMISSION);

  const property = await prisma.property.findFirst({ where: { id: propertyId, archivedAt: null } });
  if (!property) return errorState("This property no longer exists.");

  await prisma.$transaction(async (tx) => {
    await tx.property.update({ where: { id: propertyId }, data: { isPublished: publish } });
    await writeAudit(staff, {
      action: publish ? "property.publish" : "property.unpublish",
      entityType: "Property",
      entityId: propertyId,
      summary: `${publish ? "Showed" : "Hid"} “${property.name}” ${publish ? "on" : "from"} the website`,
    }, tx);
  });

  refresh();
  return successState(publish ? "The property will show on your website." : "The property is hidden from your website.");
}

export async function archiveProperty(_prev: FormState, formData: FormData): Promise<FormState> {
  const propertyId = String(formData.get("propertyId") ?? "");
  const staff = await staffWithPermission("property.archive", propertyId);
  if (!staff) return errorState(NO_PERMISSION);

  const property = await prisma.property.findFirst({ where: { id: propertyId, archivedAt: null } });
  if (!property) return errorState("This property no longer exists.");

  await prisma.$transaction(async (tx) => {
    await tx.property.update({ where: { id: propertyId }, data: { archivedAt: new Date(), isPublished: false } });
    await writeAudit(staff, {
      action: "property.archive",
      entityType: "Property",
      entityId: propertyId,
      summary: `Archived property “${property.name}”`,
    }, tx);
  });

  redirect("/manage/properties");
}

// ─── Add-ons ─────────────────────────────────────────────────

export async function createAddOn(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const propertyId = values.propertyId ?? "";
  const staff = await staffWithPermission("property.edit", propertyId);
  if (!staff) return errorState(NO_PERMISSION, values);

  const settings = await getSettings();
  const parsed = addOnSchema(currencyDecimals(settings.currency)).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  await prisma.$transaction(async (tx) => {
    const addOn = await tx.addOn.create({ data: { ...parsed.data, propertyId } });
    await writeAudit(staff, {
      action: "addOn.create",
      entityType: "AddOn",
      entityId: addOn.id,
      summary: `Added extra “${addOn.name}”`,
      after: addOn,
    }, tx);
  });

  refresh();
  return successState("Extra added.");
}

async function addOnForEditing(addOnId: string) {
  const addOn = await prisma.addOn.findUnique({ where: { id: addOnId } });
  if (!addOn?.propertyId) return { addOn: null, staff: null };
  const staff = await staffWithPermission("property.edit", addOn.propertyId);
  return { addOn, staff };
}

export async function toggleAddOn(_prev: FormState, formData: FormData): Promise<FormState> {
  const { addOn, staff } = await addOnForEditing(String(formData.get("addOnId") ?? ""));
  if (!addOn || !staff) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    await tx.addOn.update({ where: { id: addOn.id }, data: { isActive: !addOn.isActive } });
    await writeAudit(staff, {
      action: addOn.isActive ? "addOn.disable" : "addOn.enable",
      entityType: "AddOn",
      entityId: addOn.id,
      summary: `${addOn.isActive ? "Turned off" : "Turned on"} extra “${addOn.name}”`,
    }, tx);
  });
  refresh();
  return successState(addOn.isActive ? "Extra turned off." : "Extra turned on.");
}

export async function deleteAddOn(_prev: FormState, formData: FormData): Promise<FormState> {
  const { addOn, staff } = await addOnForEditing(String(formData.get("addOnId") ?? ""));
  if (!addOn || !staff) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    await tx.addOn.delete({ where: { id: addOn.id } });
    await writeAudit(staff, {
      action: "addOn.delete",
      entityType: "AddOn",
      entityId: addOn.id,
      summary: `Removed extra “${addOn.name}”`,
      before: addOn,
    }, tx);
  });
  refresh();
  return successState("Extra removed.");
}

// ─── Photos ──────────────────────────────────────────────────

/** Uploads a photo for a property, or for one of its unit types when unitTypeId is sent. */
export async function uploadPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const unitTypeId = String(formData.get("unitTypeId") ?? "") || null;
  const propertyId = unitTypeId
    ? await propertyIdOfUnitType(unitTypeId)
    : String(formData.get("propertyId") ?? "");
  const staff = propertyId ? await staffWithPermission("property.edit", propertyId) : null;
  if (!staff || !propertyId) return errorState(NO_PERMISSION);

  const file = formData.get("photo");
  const caption = String(formData.get("caption") ?? "").trim().slice(0, 200) || null;
  try {
    const stored = await storePhoto(file as File);
    const count = await prisma.photo.count({ where: unitTypeId ? { unitTypeId } : { propertyId, unitTypeId: null } });
    await prisma.$transaction(async (tx) => {
      const photo = await tx.photo.create({
        data: {
          ...stored,
          caption,
          sortOrder: count,
          propertyId: unitTypeId ? null : propertyId,
          unitTypeId,
        },
      });
      await writeAudit(staff, {
        action: "photo.upload",
        entityType: "Photo",
        entityId: photo.id,
        summary: "Uploaded a photo",
        after: { propertyId, unitTypeId, key: photo.key },
      }, tx);
    });
  } catch (error) {
    if (error instanceof PhotoError) return errorState(error.message);
    throw error;
  }

  refresh();
  return successState("Photo uploaded.");
}

export async function deletePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const photo = await prisma.photo.findUnique({
    where: { id: String(formData.get("photoId") ?? "") },
    include: { unitType: { select: { propertyId: true } } },
  });
  const propertyId = photo?.propertyId ?? photo?.unitType?.propertyId;
  const staff = propertyId ? await staffWithPermission("property.edit", propertyId) : null;
  if (!photo || !staff) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    await tx.photo.delete({ where: { id: photo.id } });
    await writeAudit(staff, {
      action: "photo.delete",
      entityType: "Photo",
      entityId: photo.id,
      summary: "Removed a photo",
      before: { key: photo.key, propertyId, unitTypeId: photo.unitTypeId },
    }, tx);
  });
  await deleteStoredFile(photo.key);

  refresh();
  return successState("Photo removed.");
}
