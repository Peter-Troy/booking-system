// Development only: adds sample bookings for the next two weeks so the calendar
// and the daily lists have something to show.  npm run db:demo-bookings
import "dotenv/config";
import { prisma } from "@/lib/db";
import { changeStatus, createBlock, createBooking, type BookingSettings } from "@/lib/bookings/service";
import { addDays, todayLocal } from "@/lib/bookings/time";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Never run demo data in production.");
  const s = await prisma.setting.findUniqueOrThrow({ where: { id: 1 } });
  const settings: BookingSettings = {
    timeZone: s.timeZone,
    currency: s.currency,
    locale: s.locale,
    weekendNights: s.weekendNights,
    weekendDays: s.weekendDays,
    holdHours: s.holdHours,
  };
  const today = todayLocal(s.timeZone);
  const unit = async (name: string) => prisma.unit.findFirstOrThrow({ where: { name }, include: { unitType: true } });
  const actor = { id: "demo", name: "Demo data" };

  const plans = [
    { unit: "101", from: 0, nights: 3, guest: ["Maria Santos", "+1 555 0111"], checkIn: true },
    { unit: "102", from: 1, nights: 2, guest: ["John Reyes", "+1 555 0112"] },
    { unit: "103", from: 4, nights: 5, guest: ["Liza Tan", "+1 555 0113"] },
    { unit: "201", from: 2, nights: 4, guest: ["Ken Watanabe", "+1 555 0114"], pending: true },
    { unit: "202", from: 6, nights: 2, guest: ["Ana Lopez", "+1 555 0115"] },
  ];
  for (const p of plans) {
    const u = await unit(p.unit);
    const result = await createBooking(
      prisma,
      settings,
      {
        propertyId: u.unitType.propertyId,
        unitIds: [u.id],
        request: { mode: "NIGHT", checkIn: addDays(today, p.from), checkOut: addDays(today, p.from + p.nights) },
        guests: 2,
        customer: { name: p.guest[0], phone: p.guest[1] },
        source: "PHONE",
        status: p.pending ? "PENDING" : "CONFIRMED",
        ignoreRules: true,
      },
      actor,
    );
    console.log(p.unit, result.ok ? result.booking.ref : result.error);
    if (result.ok && p.checkIn) {
      await changeStatus(prisma, result.booking.id, "CHECKED_IN", { actor, currency: s.currency, locale: s.locale });
    }
  }

  const hall = await unit("Main Hall");
  const event = await createBooking(
    prisma,
    settings,
    {
      propertyId: hall.unitType.propertyId,
      unitIds: [hall.id],
      request: { mode: "HOUR", date: addDays(today, 3), startMinutes: 17 * 60, endMinutes: 22 * 60 },
      guests: 120,
      customer: { name: "Cruz–Garcia Wedding", phone: "+1 555 0120" },
      source: "PHONE",
      status: "PENDING",
      eventType: "Wedding reception",
      ignoreRules: true,
    },
    actor,
  );
  console.log("Main Hall", event.ok ? event.booking.ref : event.error);

  const cottage = await unit("Cottage B");
  const block = await createBlock(
    prisma,
    settings,
    { unitId: cottage.id, startDate: addDays(today, 5), endDate: addDays(today, 7), reason: "Roof repairs" },
    actor,
  );
  console.log("Cottage B block", block.ok ? "ok" : block.error);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
