import "server-only";
import { connection } from "next/server";
import { prisma } from "@/lib/db";

// Everything the public website shows. Only published, active things are ever returned.

const activeTypes = { isActive: true, archivedAt: null, units: { some: { isActive: true, archivedAt: null } } };

export async function listPublishedProperties() {
  await connection();
  return prisma.property.findMany({
    where: { isPublished: true, archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      photos: { orderBy: { sortOrder: "asc" }, take: 1 },
      unitTypes: {
        where: activeTypes,
        select: { bookingMode: true, baseRate: true, photos: { orderBy: { sortOrder: "asc" }, take: 1 } },
      },
    },
  });
}

export async function getPublishedProperty(slug: string) {
  await connection();
  return prisma.property.findFirst({
    where: { slug, isPublished: true, archivedAt: null },
    include: {
      photos: { orderBy: { sortOrder: "asc" } },
      unitTypes: {
        where: activeTypes,
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { photos: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
}

export type PublicProperty = NonNullable<Awaited<ReturnType<typeof getPublishedProperty>>>;
export type PublicUnitType = PublicProperty["unitTypes"][number];

export async function publicAddOns(propertyId: string) {
  return prisma.addOn.findMany({
    where: { isActive: true, OR: [{ propertyId }, { propertyId: null }] },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}
