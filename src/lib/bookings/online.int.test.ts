import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { CALL_US, cancelByGuest, createOnlineRequest, declineAndBlock, extendHold, type OnlineSettings } from "./online";
import { changeStatus, releaseExpiredHolds } from "./service";

// Fixed "now". Stays are a few weeks later, inside the booking window.
const NOW = new Date("2027-01-04T00:00:00Z");
const settings: OnlineSettings = {
  timeZone: "Asia/Manila",
  currency: "USD",
  locale: "en-US",
  weekendNights: [5, 6],
  weekendDays: [0, 6],
  holdHours: 24,
  onlineRequests: true,
  maxOpenRequests: 2,
  cancelCutoffHours: 48,
};
const actor = { id: "test-staff", name: "Test Staff" };

let propertyId: string;
let roomTypeId: string;

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Payment", "BookingAddOn", "BookingItem", "Booking", "Customer", "Unit", "SeasonalRate", "UnitType", "AddOn", "Fee", "Property", "AuditLog" CASCADE`,
  );
  const property = await prisma.property.create({
    data: { name: "Test Resort", slug: "test-resort", isPublished: true, checkInMinutes: 14 * 60, checkOutMinutes: 12 * 60 },
  });
  propertyId = property.id;
  const type = await prisma.unitType.create({
    data: {
      propertyId,
      name: "Room",
      bookingMode: "NIGHT",
      baseCapacity: 2,
      maxCapacity: 2,
      baseRate: 8000n,
      advanceNoticeHours: 24,
      units: { create: [{ name: "101" }, { name: "102" }] },
    },
  });
  roomTypeId = type.id;
});

const guest = { name: "Ana Cruz", phone: "+1 555 0101", email: "ana@example.com" };

function request(checkIn: string, checkOut: string, extra: Partial<Parameters<typeof createOnlineRequest>[2]> = {}, s = settings) {
  return createOnlineRequest(
    prisma,
    s,
    {
      propertyId,
      unitTypeId: roomTypeId,
      request: { mode: "NIGHT", checkIn, checkOut },
      guests: 2,
      quantity: 1,
      customer: guest,
      ...extra,
    },
    NOW,
  );
}

describe("online requests", () => {
  it("holds a specific free unit as a pending online booking", async () => {
    const result = await request("2027-02-01", "2027-02-03");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id }, include: { items: { include: { unit: true } } } });
    expect(booking.status).toBe("PENDING");
    expect(booking.source).toBe("ONLINE");
    expect(booking.holdExpiresAt).toEqual(new Date(NOW.getTime() + 24 * 3_600_000));
    expect(booking.items.map((i) => i.unit.name)).toEqual(["101"]);
  });

  it("gives the next guest the other unit, then says when nothing is left", async () => {
    await request("2027-02-01", "2027-02-03");
    const second = await request("2027-02-01", "2027-02-03", { customer: { name: "Ben", phone: "+1 555 0202", email: "ben@example.com" } });
    expect(second.ok).toBe(true);
    const third = await request("2027-02-01", "2027-02-03", { customer: { name: "Cy", phone: "+1 555 0303", email: "cy@example.com" } });
    expect(third).toEqual({ ok: false, error: "Sorry, this is no longer free for those dates." });
  });

  it("limits open requests per phone or email, matching the phone however it's written", async () => {
    expect((await request("2027-02-01", "2027-02-02")).ok).toBe(true);
    expect((await request("2027-02-05", "2027-02-06", { customer: { ...guest, email: "other@example.com" } })).ok).toBe(true);
    const third = await request("2027-02-10", "2027-02-11", { customer: { name: "Ana", phone: "15550101", email: "new@example.com" } });
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.error).toContain("already have 2 requests");
  });

  it("refuses blocked senders and requests while online booking is switched off", async () => {
    const first = await request("2027-02-01", "2027-02-02");
    if (!first.ok) throw new Error(first.error);
    await declineAndBlock(prisma, first.booking.id, { actor, reason: "Fake", currency: "USD", locale: "en-US" });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: first.booking.id } })).toMatchObject({ status: "DECLINED" });
    expect(await request("2027-03-01", "2027-03-02", { customer: { ...guest, name: "Other name", email: "x@example.com" } })).toEqual({
      ok: false,
      error: CALL_US,
    });
    expect(await request("2027-03-01", "2027-03-02", { customer: { name: "Dee", phone: "+1 555 0909", email: "dee@example.com" } }, { ...settings, onlineRequests: false })).toEqual({
      ok: false,
      error: CALL_US,
    });
  });

  it("applies the online-only rules such as advance notice", async () => {
    const result = await request("2027-01-04", "2027-01-05");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("at least 24 hours ahead");
  });

  it("refuses unpublished properties", async () => {
    await prisma.property.update({ where: { id: propertyId }, data: { isPublished: false } });
    expect((await request("2027-02-01", "2027-02-02")).ok).toBe(false);
  });
});

describe("guest cancelling and staff holds", () => {
  it("lets the guest cancel before the cut-off but not after", async () => {
    const result = await request("2027-02-01", "2027-02-03");
    if (!result.ok) throw new Error(result.error);
    // Check-in is 2027-02-01 14:00 Manila = 06:00 UTC; the cut-off is 48 hours before.
    const late = await cancelByGuest(prisma, result.booking.accessToken, settings, new Date("2027-01-30T07:00:00Z"));
    expect(late).toEqual({ ok: false, error: "It's too late to cancel online. Please contact us." });
    const inTime = await cancelByGuest(prisma, result.booking.accessToken, settings, new Date("2027-01-04T01:00:00Z"));
    expect(inTime.ok).toBe(true);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id }, include: { items: true } });
    expect(booking.status).toBe("CANCELLED");
    expect(booking.items.every((i) => !i.blocksCalendar)).toBe(true);
  });

  it("extending a hold keeps the dates past the original expiry", async () => {
    const result = await request("2027-02-01", "2027-02-03");
    if (!result.ok) throw new Error(result.error);
    const until = new Date(NOW.getTime() + 72 * 3_600_000);
    expect(await extendHold(prisma, result.booking.id, until, actor, NOW)).toEqual({ ok: true });
    const afterFirstExpiry = new Date(NOW.getTime() + 30 * 3_600_000);
    expect(await prisma.$transaction((tx) => releaseExpiredHolds(tx, afterFirstExpiry))).toEqual([]);
    expect(await changeStatus(prisma, result.booking.id, "CONFIRMED", { actor, currency: "USD", locale: "en-US", now: afterFirstExpiry })).toEqual({ ok: true });
  });

  it("an unanswered request expires and its unit becomes free again", async () => {
    const result = await request("2027-02-01", "2027-02-03");
    if (!result.ok) throw new Error(result.error);
    const later = new Date(NOW.getTime() + 25 * 3_600_000);
    await prisma.$transaction((tx) => releaseExpiredHolds(tx, later));
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id } });
    expect(booking.status).toBe("EXPIRED");
    expect(booking.guestNotifiedStatus).not.toBe("EXPIRED"); // so the timed job emails the guest
    expect(await extendHold(prisma, result.booking.id, new Date(later.getTime() + 3_600_000), actor, later)).toMatchObject({ ok: false });
  });
});
