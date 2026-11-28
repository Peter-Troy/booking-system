import "server-only";
import { prisma } from "@/lib/db";
import type { CurrentStaff } from "@/lib/dal/staff";

/** Online requests still waiting for staff, at the properties this person works at. */
function waitingWhere(staff: CurrentStaff, now: Date) {
  return {
    status: "PENDING" as const,
    source: "ONLINE" as const,
    OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
    ...(staff.role === "admin" ? {} : { propertyId: { in: staff.propertyIds } }),
  };
}

export async function waitingRequestSummary(staff: CurrentStaff, now = new Date()) {
  const where = waitingWhere(staff, now);
  const [count, latest] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findFirst({ where, orderBy: { createdAt: "desc" }, select: { id: true, ref: true, customer: { select: { name: true } } } }),
  ]);
  return { count, latest: latest ? { id: latest.id, ref: latest.ref, name: latest.customer.name } : null };
}

export async function listWaitingRequests(staff: CurrentStaff, now = new Date()) {
  return prisma.booking.findMany({
    where: waitingWhere(staff, now),
    orderBy: { holdExpiresAt: "asc" },
    include: {
      customer: { select: { name: true, phone: true, email: true, noShowCount: true } },
      property: { select: { name: true } },
      items: { orderBy: { startAt: "asc" }, include: { unit: { include: { unitType: { select: { name: true } } } } } },
    },
    take: 200,
  });
}
