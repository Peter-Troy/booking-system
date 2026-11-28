// Demo data for local development only: npm run db:seed
import "dotenv/config";
import { prisma } from "@/lib/db";
import { createStaffAccount } from "@/lib/staff-accounts";

const DEMO_PASSWORD = "demo-password-123";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The demo seed must never run in production.");
  }
  if ((await prisma.property.count()) > 0) {
    console.log("Demo data already exists. To start over: npx prisma migrate reset");
    return;
  }

  await prisma.setting.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      businessName: "Demo Resorts & Events",
      tagline: "Rooms, cottages and event spaces",
      contactPhone: "+1 555 0100",
      contactEmail: "hello@example.com",
      currency: "USD",
      locale: "en-US",
      timeZone: "Asia/Manila",
      onlineRequests: true,
    },
    update: {},
  });

  const resort = await prisma.property.create({
    data: {
      name: "Demo Beach Resort",
      slug: "demo-beach-resort",
      type: "RESORT",
      isPublished: true,
      description: "A quiet beachfront resort with rooms and family cottages.",
      address: "1 Shoreline Road",
      amenities: ["Pool", "Wi-Fi", "Parking", "Restaurant"],
      houseRules: "Quiet hours from 10 PM. No smoking inside rooms.",
      cancellationPolicy: "Free cancellation up to 48 hours before arrival.",
      checkInMinutes: 14 * 60,
      checkOutMinutes: 12 * 60,
      unitTypes: {
        create: [
          {
            name: "Standard Room",
            label: "Room",
            bookingMode: "NIGHT",
            baseCapacity: 2,
            maxCapacity: 3,
            baseRate: 8000n,
            weekendRate: 10000n,
            extraPersonFee: 1500n,
            units: { create: ["101", "102", "103", "104", "105"].map((name, i) => ({ name, sortOrder: i })) },
            seasonalRates: {
              create: {
                name: "Christmas & New Year",
                startDate: new Date("2026-12-20"),
                endDate: new Date("2027-01-03"),
                rate: 13000n,
              },
            },
          },
          {
            name: "Deluxe Room",
            label: "Room",
            bookingMode: "NIGHT",
            baseCapacity: 2,
            maxCapacity: 4,
            baseRate: 12000n,
            weekendRate: 15000n,
            extraPersonFee: 2000n,
            minDuration: 1,
            units: { create: ["201", "202", "203"].map((name, i) => ({ name, sortOrder: i })) },
          },
          {
            name: "Family Cottage",
            label: "Cottage",
            bookingMode: "DAY",
            baseCapacity: 6,
            maxCapacity: 10,
            baseRate: 6000n,
            weekendRate: 7500n,
            openMinutes: 8 * 60,
            closeMinutes: 18 * 60,
            units: { create: ["Cottage A", "Cottage B"].map((name, i) => ({ name, sortOrder: i })) },
          },
        ],
      },
      addOns: {
        create: [{ name: "Extra bed", price: 1500n, pricing: "PER_DURATION" }],
      },
    },
  });

  const events = await prisma.property.create({
    data: {
      name: "Demo Garden Events",
      slug: "demo-garden-events",
      type: "EVENT_PLACE",
      isPublished: true,
      description: "A function hall and garden for weddings, birthdays and seminars.",
      address: "22 Garden Avenue",
      amenities: ["Air-conditioned hall", "Parking", "Sound system"],
      unitTypes: {
        create: [
          {
            name: "Function Hall",
            label: "Hall",
            bookingMode: "HOUR",
            baseCapacity: 150,
            maxCapacity: 150,
            baseRate: 5000n,
            weekendRate: 6500n,
            minDuration: 3,
            maxDuration: 12,
            openMinutes: 8 * 60,
            closeMinutes: 2 * 60,
            bufferMinutes: 60,
            advanceNoticeHours: 48,
            depositBasisPoints: 3000,
            units: { create: { name: "Main Hall" } },
          },
          {
            name: "Garden",
            label: "Garden",
            bookingMode: "HOUR",
            baseCapacity: 200,
            maxCapacity: 200,
            baseRate: 4000n,
            minDuration: 2,
            openMinutes: 7 * 60,
            closeMinutes: 22 * 60,
            bufferMinutes: 60,
            units: { create: { name: "Rose Garden" } },
          },
        ],
      },
      addOns: {
        create: [{ name: "Sound system", price: 10000n, pricing: "PER_BOOKING" }],
      },
    },
  });

  await prisma.fee.create({
    data: { name: "Service charge", type: "PERCENT", amount: 1000n, inclusive: false },
  });

  await createStaffAccount({ name: "Demo Admin", email: "admin@example.com", password: DEMO_PASSWORD, role: "admin" });
  await createStaffAccount({
    name: "Demo Manager",
    email: "manager@example.com",
    password: DEMO_PASSWORD,
    role: "manager",
    propertyIds: [resort.id],
  });
  await createStaffAccount({
    name: "Demo Front Desk",
    email: "frontdesk@example.com",
    password: DEMO_PASSWORD,
    role: "frontdesk",
    propertyIds: [resort.id, events.id],
  });

  console.log("\nDemo data created.");
  console.log(`Sign in at http://localhost:3000/manage/login with password "${DEMO_PASSWORD}":`);
  console.log("  admin@example.com      (Admin: everything)");
  console.log("  manager@example.com    (Manager: Demo Beach Resort)");
  console.log("  frontdesk@example.com  (Front desk: both properties)\n");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
