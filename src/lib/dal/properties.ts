import "server-only";
import { prisma } from "@/lib/db";
import type { Actor } from "@/lib/permissions";
import { visiblePropertiesWhere } from "./staff";

const activeUnits = { units: { where: { archivedAt: null } } } as const;

/** Properties this person may see, with counts for the list page. */
export function listPropertiesFor(staff: Actor) {
  return prisma.property.findMany({
    where: { ...visiblePropertiesWhere(staff), archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      unitTypes: {
        where: { archivedAt: null },
        select: { id: true, _count: { select: activeUnits } },
      },
      photos: { where: { unitTypeId: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 1 },
    },
  });
}

/** One property with everything its page shows. Check permission before calling. */
export function getPropertyDetail(propertyId: string) {
  return prisma.property.findFirst({
    where: { id: propertyId, archivedAt: null },
    include: {
      unitTypes: {
        where: { archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { _count: { select: activeUnits } },
      },
      photos: { where: { unitTypeId: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      addOns: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
    },
  });
}

/** One unit type with its units, seasonal prices and photos. Check permission before calling. */
export function getUnitTypeDetail(propertyId: string, unitTypeId: string) {
  return prisma.unitType.findFirst({
    where: { id: unitTypeId, propertyId, archivedAt: null, property: { archivedAt: null } },
    include: {
      property: { select: { id: true, name: true, checkInMinutes: true, checkOutMinutes: true } },
      units: { where: { archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
      seasonalRates: { orderBy: { startDate: "asc" } },
      photos: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
}

/** Property id that a unit type belongs to, for permission checks in actions. */
export async function propertyIdOfUnitType(unitTypeId: string): Promise<string | null> {
  const row = await prisma.unitType.findFirst({
    where: { id: unitTypeId, archivedAt: null },
    select: { propertyId: true },
  });
  return row?.propertyId ?? null;
}
