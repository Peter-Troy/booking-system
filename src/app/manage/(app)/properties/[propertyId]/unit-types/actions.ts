"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { staffWithPermission } from "@/lib/dal/staff";
import { propertyIdOfUnitType } from "@/lib/dal/properties";
import { errorState, formValues, successState, validationErrorState, type FormState } from "@/lib/form";
import { currencyDecimals } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { seasonalRateSchema, unitNamesSchema, unitSchema, unitTypeSchema } from "@/lib/validation/property";
import { blockSchema } from "@/lib/validation/booking";
import { createBlock, deleteBlock } from "@/lib/bookings/service";

const NO_PERMISSION = "You don't have permission to do this. Ask an admin if you need access.";

type UnitTypeInput = ReturnType<ReturnType<typeof unitTypeSchema>["parse"]>;

function unitTypeData(d: UnitTypeInput) {
  const usesHours = d.bookingMode !== "NIGHT";
  return {
    name: d.name,
    label: d.label,
    bookingMode: d.bookingMode,
    description: d.description,
    baseCapacity: d.baseCapacity,
    maxCapacity: d.maxCapacity,
    baseRate: d.baseRate,
    weekendRate: d.weekendRate,
    extraPersonFee: d.extraPersonFee,
    minDuration: d.minDuration,
    maxDuration: d.maxDuration,
    openMinutes: usesHours ? d.openTime : null,
    closeMinutes: usesHours ? d.closeTime : null,
    bufferMinutes: d.bufferMinutes,
    advanceNoticeHours: d.advanceNoticeHours,
    bookingWindowDays: d.bookingWindowDays,
    depositBasisPoints: d.depositPercent,
    depositDueDays: d.depositDueDays,
    isActive: d.isActive,
  };
}

async function decimals() {
  return currencyDecimals((await getSettings()).currency);
}

/** Staff who may edit the property that this unit type belongs to. */
async function editorOfUnitType(unitTypeId: string) {
  const propertyId = await propertyIdOfUnitType(unitTypeId);
  if (!propertyId) return null;
  const staff = await staffWithPermission("property.edit", propertyId);
  return staff ? { staff, propertyId } : null;
}

export async function createUnitType(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const propertyId = values.propertyId ?? "";
  const staff = await staffWithPermission("property.edit", propertyId);
  if (!staff) return errorState(NO_PERMISSION, values);

  const parsed = unitTypeSchema(await decimals()).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const property = await prisma.property.findFirst({ where: { id: propertyId, archivedAt: null } });
  if (!property) return errorState("This property no longer exists.", values);

  const created = await prisma.$transaction(async (tx) => {
    const count = await tx.unitType.count({ where: { propertyId } });
    const unitType = await tx.unitType.create({
      data: { ...unitTypeData(parsed.data), propertyId, sortOrder: count },
    });
    await writeAudit(staff, {
      action: "unitType.create",
      entityType: "UnitType",
      entityId: unitType.id,
      summary: `Added “${unitType.name}” to ${property.name}`,
      after: unitType,
    }, tx);
    return unitType;
  });

  redirect(`/manage/properties/${propertyId}/unit-types/${created.id}`);
}

export async function updateUnitType(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const access = await editorOfUnitType(values.unitTypeId ?? "");
  if (!access) return errorState(NO_PERMISSION, values);

  const parsed = unitTypeSchema(await decimals()).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  await prisma.$transaction(async (tx) => {
    const before = await tx.unitType.findUniqueOrThrow({ where: { id: values.unitTypeId } });
    const after = await tx.unitType.update({ where: { id: before.id }, data: unitTypeData(parsed.data) });
    await writeAudit(access.staff, {
      action: "unitType.update",
      entityType: "UnitType",
      entityId: after.id,
      summary: `Updated “${after.name}”`,
      before,
      after,
    }, tx);
  });

  refresh();
  return successState("Saved.");
}

export async function archiveUnitType(_prev: FormState, formData: FormData): Promise<FormState> {
  const unitTypeId = String(formData.get("unitTypeId") ?? "");
  const access = await editorOfUnitType(unitTypeId);
  if (!access) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    const unitType = await tx.unitType.update({ where: { id: unitTypeId }, data: { archivedAt: new Date() } });
    await writeAudit(access.staff, {
      action: "unitType.archive",
      entityType: "UnitType",
      entityId: unitTypeId,
      summary: `Archived “${unitType.name}”`,
    }, tx);
  });

  redirect(`/manage/properties/${access.propertyId}`);
}

// ─── Units ───────────────────────────────────────────────────

export async function addUnits(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const access = await editorOfUnitType(values.unitTypeId ?? "");
  if (!access) return errorState(NO_PERMISSION, values);

  const parsed = unitNamesSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const unitTypeId = values.unitTypeId;
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.unit.findMany({ where: { unitTypeId, name: { in: parsed.data.names } } });
    const byName = new Map(existing.map((u) => [u.name, u]));
    let order = await tx.unit.count({ where: { unitTypeId } });
    const added: string[] = [];
    const skipped: string[] = [];

    for (const name of parsed.data.names) {
      const found = byName.get(name);
      if (found && !found.archivedAt) {
        skipped.push(name);
      } else if (found) {
        await tx.unit.update({ where: { id: found.id }, data: { archivedAt: null, isActive: true } });
        added.push(name);
      } else {
        await tx.unit.create({ data: { unitTypeId, name, sortOrder: order++ } });
        added.push(name);
      }
    }
    if (added.length > 0) {
      await writeAudit(access.staff, {
        action: "unit.create",
        entityType: "UnitType",
        entityId: unitTypeId,
        summary: `Added units: ${added.join(", ")}`,
      }, tx);
    }
    return { added, skipped };
  });

  refresh();
  if (result.added.length === 0) {
    return errorState(`These already exist: ${result.skipped.join(", ")}.`, values);
  }
  return successState(
    `Added ${result.added.length} unit${result.added.length === 1 ? "" : "s"}.` +
      (result.skipped.length ? ` Skipped existing: ${result.skipped.join(", ")}.` : ""),
  );
}

async function editorOfUnit(unitId: string) {
  const unit = await prisma.unit.findFirst({ where: { id: unitId, archivedAt: null } });
  if (!unit) return null;
  const access = await editorOfUnitType(unit.unitTypeId);
  return access ? { ...access, unit } : null;
}

export async function updateUnit(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const access = await editorOfUnit(values.unitId ?? "");
  if (!access) return errorState(NO_PERMISSION, values);

  const parsed = unitSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const clash = await prisma.unit.findFirst({
    where: { unitTypeId: access.unit.unitTypeId, name: parsed.data.name, id: { not: access.unit.id } },
  });
  if (clash) return errorState(`There is already a unit called “${parsed.data.name}”.`, values);

  await prisma.$transaction(async (tx) => {
    const after = await tx.unit.update({ where: { id: access.unit.id }, data: parsed.data });
    await writeAudit(access.staff, {
      action: "unit.update",
      entityType: "Unit",
      entityId: after.id,
      summary: `Updated unit “${after.name}”`,
      before: access.unit,
      after,
    }, tx);
  });

  refresh();
  return successState("Unit saved.");
}

export async function archiveUnit(_prev: FormState, formData: FormData): Promise<FormState> {
  const access = await editorOfUnit(String(formData.get("unitId") ?? ""));
  if (!access) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    await tx.unit.update({ where: { id: access.unit.id }, data: { archivedAt: new Date() } });
    await writeAudit(access.staff, {
      action: "unit.archive",
      entityType: "Unit",
      entityId: access.unit.id,
      summary: `Removed unit “${access.unit.name}”`,
    }, tx);
  });

  refresh();
  return successState(`Removed “${access.unit.name}”.`);
}

// ─── Special (seasonal) prices ───────────────────────────────

export async function addSeasonalRate(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const access = await editorOfUnitType(values.unitTypeId ?? "");
  if (!access) return errorState(NO_PERMISSION, values);

  const parsed = seasonalRateSchema(await decimals()).safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const overlap = await prisma.seasonalRate.findFirst({
    where: {
      unitTypeId: values.unitTypeId,
      startDate: { lte: parsed.data.endDate },
      endDate: { gte: parsed.data.startDate },
    },
  });
  if (overlap) {
    return errorState(
      `These dates overlap with “${overlap.name}”. Change the dates or remove that price first.`,
      values,
      { startDate: ["Overlaps another special price."] },
    );
  }

  await prisma.$transaction(async (tx) => {
    const rate = await tx.seasonalRate.create({ data: { ...parsed.data, unitTypeId: values.unitTypeId } });
    await writeAudit(access.staff, {
      action: "seasonalRate.create",
      entityType: "SeasonalRate",
      entityId: rate.id,
      summary: `Added special price “${rate.name}”`,
      after: rate,
    }, tx);
  });

  refresh();
  return successState("Special price added.");
}

export async function deleteSeasonalRate(_prev: FormState, formData: FormData): Promise<FormState> {
  const rate = await prisma.seasonalRate.findUnique({ where: { id: String(formData.get("rateId") ?? "") } });
  const access = rate ? await editorOfUnitType(rate.unitTypeId) : null;
  if (!rate || !access) return errorState(NO_PERMISSION);

  await prisma.$transaction(async (tx) => {
    await tx.seasonalRate.delete({ where: { id: rate.id } });
    await writeAudit(access.staff, {
      action: "seasonalRate.delete",
      entityType: "SeasonalRate",
      entityId: rate.id,
      summary: `Removed special price “${rate.name}”`,
      before: rate,
    }, tx);
  });

  refresh();
  return successState("Special price removed.");
}

// ─── Date blocks (repairs, owner use, booked elsewhere) ──────

export async function createBlockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const unit = await prisma.unit.findFirst({
    where: { id: values.unitId ?? "", archivedAt: null },
    include: { unitType: { select: { propertyId: true } } },
  });
  const staff = unit ? await staffWithPermission("booking.manage", unit.unitType.propertyId) : null;
  if (!unit || !staff) return errorState(NO_PERMISSION, values);

  const parsed = blockSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, values);

  const s = await getSettings();
  const result = await createBlock(
    prisma,
    { timeZone: s.timeZone, currency: s.currency, locale: s.locale, weekendNights: s.weekendNights, weekendDays: s.weekendDays, holdHours: s.holdHours },
    parsed.data,
    staff,
  );
  if (!result.ok) return errorState(result.error, values);
  refresh();
  return successState(`${unit.name} blocked.`);
}

export async function deleteBlockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const block = await prisma.bookingItem.findUnique({
    where: { id: String(formData.get("blockId") ?? "") },
    include: { unit: { include: { unitType: { select: { propertyId: true } } } } },
  });
  const staff = block ? await staffWithPermission("booking.manage", block.unit.unitType.propertyId) : null;
  if (!block || !staff) return errorState(NO_PERMISSION);

  const result = await deleteBlock(prisma, block.id, staff);
  if (!result.ok) return errorState(result.error);
  refresh();
  return successState("Block removed.");
}
