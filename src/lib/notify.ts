import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { escapeHtml, sendMail } from "@/lib/mail";
import { formatMoney } from "@/lib/money";
import { getSettingsNow as getSettings } from "@/lib/settings";
import { formatMoment, formatPeriod } from "@/lib/bookings/format";
import type { BookingStatusValue } from "@/lib/bookings/status";

export function appUrl(): string {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Admins plus the staff who work at this property (deactivated accounts left out). */
export async function staffEmailsForProperty(propertyId: string): Promise<string[]> {
  const staff = await prisma.staffUser.findMany({
    where: {
      NOT: { banned: true },
      OR: [{ role: "admin" }, { propertyAccess: { some: { propertyId } } }],
    },
    select: { email: true },
  });
  return staff.map((s) => s.email);
}

type Settings = Awaited<ReturnType<typeof getSettings>>;

/** A plain, branded email: works in every mail app. */
export function emailLayout(settings: Pick<Settings, "businessName" | "primaryColor">, heading: string, bodyHtml: string) {
  const color = /^#[0-9a-fA-F]{6}$/.test(settings.primaryColor) ? settings.primaryColor : "#0f766e";
  return `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,sans-serif;color:#111">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<p style="margin:0 0 8px;color:${color};font-weight:bold">${escapeHtml(settings.businessName)}</p>
<div style="background:#fff;border-radius:12px;padding:24px;border:1px solid #e5e5e5">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(heading)}</h1>
${bodyHtml}
</div></div></body></html>`;
}

function button(href: string, label: string, color: string) {
  return `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="background:${color};color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(label)}</a></p>`;
}

const bookingInclude = {
  customer: true,
  property: true,
  items: { orderBy: { startAt: "asc" }, include: { unit: { include: { unitType: true } } } },
  payments: { where: { voidedAt: null }, select: { amount: true } },
} satisfies Prisma.BookingInclude;

type LoadedBooking = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

function summaryRows(b: LoadedBooking, s: Settings) {
  const money = (a: bigint) => formatMoney(a, s.currency, s.locale);
  const paid = b.payments.reduce((sum, p) => sum + p.amount, 0n);
  const typeName = b.items[0]?.unit.unitType.name ?? "";
  const count = b.items.length;
  const first = b.items[0];
  const rows: [string, string][] = [
    ["Reference", b.ref],
    ["Place", b.property.name],
    ["Booked", `${count > 1 ? `${count} × ` : ""}${typeName}`],
    ["When", first ? formatPeriod(first.startAt, first.endAt, s.timeZone, s.locale) : ""],
    ["Guests", String(b.guests)],
    ["Total", money(b.total)],
  ];
  if (paid > 0n) rows.push(["Paid", money(paid)], ["Balance", money(b.total - paid)]);
  const html = `<table style="border-collapse:collapse;width:100%;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666;white-space:nowrap">${k}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`)
    .join("")}</table>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
  return { html, text };
}

type GuestMessage = { subject: string; heading: string; intro: string };

function guestMessage(b: LoadedBooking, s: Settings): GuestMessage | null {
  const hold = b.holdExpiresAt ? formatMoment(b.holdExpiresAt, s.timeZone, s.locale) : null;
  const money = (a: bigint) => formatMoney(a, s.currency, s.locale);
  switch (b.status as BookingStatusValue) {
    case "PENDING":
      return b.source === "ONLINE"
        ? {
            subject: `Request received: ${b.ref}`,
            heading: "We got your booking request",
            intro: `Thank you, ${b.customer.name}. We're holding these dates for you${hold ? ` until ${hold}` : ""} while we check and confirm. We'll email you again as soon as it's confirmed.${b.depositRequired > 0n ? ` A deposit of ${money(b.depositRequired)} is needed to confirm; we'll tell you how to pay.` : ""}`,
          }
        : {
            subject: `Dates on hold: ${b.ref}`,
            heading: "We're holding these dates for you",
            intro: `Hello ${b.customer.name}, these dates are on hold for you${hold ? ` until ${hold}` : ""}. Please contact us before then to confirm.`,
          };
    case "CONFIRMED":
      return { subject: `Booking confirmed: ${b.ref}`, heading: "Your booking is confirmed", intro: `Hello ${b.customer.name}, your booking is confirmed. We look forward to welcoming you. Payment is made at the property unless we've agreed otherwise.` };
    case "DECLINED":
      return {
        subject: `About your request ${b.ref}`,
        heading: "We couldn't confirm your request",
        intro: `Hello ${b.customer.name}, sorry, we couldn't accept this request${b.cancelReason && b.cancelReason !== "Blocked sender" ? `: ${b.cancelReason}` : "."} Please contact us if you'd like to try other dates.`,
      };
    case "CANCELLED":
      return { subject: `Booking cancelled: ${b.ref}`, heading: "Your booking was cancelled", intro: `Hello ${b.customer.name}, this booking has been cancelled. If you didn't expect this, please contact us.` };
    case "EXPIRED":
      return { subject: `Request expired: ${b.ref}`, heading: "Your request has expired", intro: `Hello ${b.customer.name}, sorry, we weren't able to confirm your request in time, so the dates have been released. Please send a new request or contact us.` };
    default:
      return null; // Checked in, completed, no-show: no email.
  }
}

/**
 * Emails the guest about the booking's current status, once. Safe to call
 * any number of times: it records what was sent, and the frequent job retries failures.
 */
export async function notifyGuest(bookingId: string): Promise<"sent" | "skipped"> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
  if (!booking || booking.guestNotifiedStatus === booking.status) return "skipped";
  const settings = await getSettings();
  const message = guestMessage(booking, settings);
  const markDone = () =>
    prisma.booking.updateMany({ where: { id: bookingId, status: booking.status }, data: { guestNotifiedStatus: booking.status } });
  if (!message || !booking.customer.email) {
    await markDone();
    return "skipped";
  }
  const link = `${appUrl()}/b/${booking.accessToken}`;
  const summary = summaryRows(booking, settings);
  const contact = [booking.property.contactPhone ?? settings.contactPhone, booking.property.contactEmail ?? settings.contactEmail].filter(Boolean).join(" · ");
  const html = emailLayout(
    settings,
    message.heading,
    `<p style="line-height:1.5">${escapeHtml(message.intro)}</p>${summary.html}${button(link, "View your booking", settings.primaryColor)}
<p style="color:#666;font-size:13px">Keep this email: the link above is private to you.${contact ? ` Questions? ${escapeHtml(contact)}` : ""}</p>`,
  );
  const text = `${message.heading}\n\n${message.intro}\n\n${summary.text}\n\nView your booking: ${link}\n${contact ? `\nQuestions? ${contact}\n` : ""}`;
  await sendMail({ to: booking.customer.email, subject: `${message.subject} · ${settings.businessName}`, html, text });
  await markDone();
  return "sent";
}

/** Tells the property's staff about a new online request. */
export async function notifyStaffOfRequest(bookingId: string): Promise<void> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
  if (!booking || booking.staffNotifiedAt) return;
  const settings = await getSettings();
  const recipients = await staffEmailsForProperty(booking.propertyId);
  const link = `${appUrl()}/manage/bookings/${booking.id}`;
  const summary = summaryRows(booking, settings);
  const hold = booking.holdExpiresAt ? formatMoment(booking.holdExpiresAt, settings.timeZone, settings.locale) : "";
  const intro = `${booking.customer.name} (${booking.customer.phone}${booking.customer.email ? `, ${booking.customer.email}` : ""}) sent a booking request. The dates are held until ${hold}. Please confirm or decline before then.`;
  const html = emailLayout(
    settings,
    "New booking request",
    `<p style="line-height:1.5">${escapeHtml(intro)}</p>${summary.html}${booking.notes ? `<p style="color:#666">Note from guest: ${escapeHtml(booking.notes)}</p>` : ""}${button(link, "Open the request", settings.primaryColor)}`,
  );
  const text = `New booking request\n\n${intro}\n\n${summary.text}\n${booking.notes ? `\nNote from guest: ${booking.notes}\n` : ""}\nOpen: ${link}\n`;
  for (const to of recipients) {
    await sendMail({ to, subject: `New request ${booking.ref}: ${booking.customer.name}`, html, text });
  }
  await prisma.booking.update({ where: { id: bookingId }, data: { staffNotifiedAt: new Date() } });
}

/** Tells staff that a guest cancelled online. */
export async function notifyStaffOfGuestCancel(bookingId: string): Promise<void> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
  if (!booking) return;
  const settings = await getSettings();
  const paid = booking.payments.reduce((sum, p) => sum + p.amount, 0n);
  const link = `${appUrl()}/manage/bookings/${booking.id}`;
  const summary = summaryRows(booking, settings);
  const intro = `${booking.customer.name} cancelled booking ${booking.ref} online. The dates are free again.${paid > 0n ? ` They had paid ${formatMoney(paid, settings.currency, settings.locale)}; check your cancellation policy for any refund.` : ""}`;
  const html = emailLayout(settings, "A guest cancelled", `<p style="line-height:1.5">${escapeHtml(intro)}</p>${summary.html}${button(link, "Open the booking", settings.primaryColor)}`);
  for (const to of await staffEmailsForProperty(booking.propertyId)) {
    await sendMail({ to, subject: `Cancelled by guest: ${booking.ref}`, html, text: `${intro}\n\n${summary.text}\n\nOpen: ${link}\n` });
  }
}

/** Reminds staff about online requests whose hold runs out within 2 hours. */
export async function remindStaffOfHolds(now = new Date()): Promise<number> {
  const soon = new Date(now.getTime() + 2 * 3_600_000);
  const bookings = await prisma.booking.findMany({
    where: { status: "PENDING", source: "ONLINE", holdReminderSentAt: null, holdExpiresAt: { gt: now, lte: soon } },
    include: bookingInclude,
    take: 50,
  });
  if (bookings.length === 0) return 0;
  const settings = await getSettings();
  for (const b of bookings) {
    const hold = formatMoment(b.holdExpiresAt!, settings.timeZone, settings.locale);
    const link = `${appUrl()}/manage/bookings/${b.id}`;
    const summary = summaryRows(b, settings);
    const intro = `The request from ${b.customer.name} (${b.customer.phone}) is still waiting. Its hold runs out at ${hold}, then the dates open up again and the guest is told. Confirm, decline, or extend the hold.`;
    const html = emailLayout(settings, "A request is about to expire", `<p style="line-height:1.5">${escapeHtml(intro)}</p>${summary.html}${button(link, "Open the request", settings.primaryColor)}`);
    for (const to of await staffEmailsForProperty(b.propertyId)) {
      await sendMail({ to, subject: `Expiring soon: ${b.ref} (${b.customer.name})`, html, text: `${intro}\n\n${summary.text}\n\nOpen: ${link}\n` });
    }
    await prisma.booking.update({ where: { id: b.id }, data: { holdReminderSentAt: now } });
  }
  return bookings.length;
}

/** Sends emails that failed or haven't gone out yet (bookings changed in the last 3 days). */
export async function retryNotifications(now = new Date()): Promise<{ guest: number; staff: number }> {
  const since = new Date(now.getTime() - 3 * 86_400_000);
  const guestIds = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Booking"
    WHERE "guestNotifiedStatus" IS DISTINCT FROM "status" AND "updatedAt" > ${since}
    ORDER BY "updatedAt" LIMIT 50`;
  let guest = 0;
  for (const { id } of guestIds) {
    try {
      if ((await notifyGuest(id)) === "sent") guest++;
    } catch (error) {
      console.error(`[notify] guest email for booking ${id} failed`, error);
    }
  }
  const staffPending = await prisma.booking.findMany({
    where: { source: "ONLINE", staffNotifiedAt: null, createdAt: { gt: since } },
    select: { id: true },
    take: 50,
  });
  let staff = 0;
  for (const { id } of staffPending) {
    try {
      await notifyStaffOfRequest(id);
      staff++;
    } catch (error) {
      console.error(`[notify] staff email for booking ${id} failed`, error);
    }
  }
  return { guest, staff };
}

/** For use with after(): never lets an email problem break the page. */
export async function safely(task: () => Promise<unknown>, label: string) {
  try {
    await task();
  } catch (error) {
    console.error(`[notify] ${label} failed; the timed job will retry`, error);
  }
}
