import "server-only";
import { prisma } from "@/lib/db";
import { getDayLists, type DayList, type DayRow } from "@/lib/dal/operations";
import { escapeHtml, sendMail } from "@/lib/mail";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { releaseExpiredHolds } from "@/lib/bookings/service";
import { todayLocal } from "@/lib/bookings/time";
import { remindStaffOfHolds, retryNotifications } from "@/lib/notify";

/**
 * Every few minutes:
 * - pending bookings whose hold ran out stop holding their dates,
 * - staff are reminded about requests that are about to expire,
 * - guest and staff emails that haven't gone out yet are sent (e.g. "your request expired").
 */
export async function runFrequentJobs(now = new Date()) {
  const expired = await prisma.$transaction((tx) => releaseExpiredHolds(tx, now));
  const reminders = await remindStaffOfHolds(now);
  const emails = await retryNotifications(now);
  return { expiredHolds: expired.length, holdReminders: reminders, guestEmails: emails.guest, staffAlerts: emails.staff };
}

type Fmt = { timeZone: string; locale: string; currency: string };

function rowText(r: DayRow, when: string, f: Fmt) {
  const due = r.balance > 0n ? `${formatMoney(r.balance, f.currency, f.locale)} due` : "paid";
  return `${when}  ${r.guestName} (${r.guestPhone}) · ${r.unitType} ${r.unit} · ${r.guests} guests · ${due}${r.notes ? ` · ${r.notes}` : ""}`;
}

/** The "next 7 days" email for one property, as HTML and plain text. */
export function buildSummary(propertyName: string, businessName: string, appUrl: string, lists: DayList[], f: Fmt) {
  const time = (d: Date) => new Intl.DateTimeFormat(f.locale, { hour: "numeric", minute: "2-digit", timeZone: f.timeZone }).format(d);
  const dayName = (day: string) =>
    new Intl.DateTimeFormat(f.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

  const sections = lists.map((list) => {
    const groups: [string, DayRow[], (r: DayRow) => string][] = [
      ["Arriving", list.arrivals, (r) => time(r.startAt)],
      ["Leaving", list.departures, (r) => time(r.endAt)],
      ["Events", list.events, (r) => `${time(r.startAt)}–${time(r.endAt)}`],
    ];
    return { day: dayName(list.day), groups: groups.filter(([, rows]) => rows.length > 0) };
  });

  const text = [
    `${businessName}: ${propertyName}, next 7 days`,
    "",
    ...sections.flatMap((s) => [
      s.day.toUpperCase(),
      ...(s.groups.length === 0 ? ["  Nothing booked"] : []),
      ...s.groups.flatMap(([title, rows, when]) => [
        `${title} (${rows.length})`,
        ...(rows.length ? rows.map((r) => `  ${rowText(r, when(r), f)}`) : ["  none"]),
      ]),
      "",
    ]),
    `Open the calendar: ${appUrl}/manage/calendar`,
  ].join("\n");

  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:680px">
<p style="color:#666;margin:0">${escapeHtml(businessName)}</p>
<h1 style="font-size:20px;margin:4px 0 16px">${escapeHtml(propertyName)}: next 7 days</h1>
${sections
  .map(
    (s) => `<h2 style="font-size:16px;border-bottom:1px solid #ddd;padding-bottom:4px">${escapeHtml(s.day)}</h2>
${s.groups.length === 0 ? `<p style="color:#666;margin:0">Nothing booked</p>` : ""}${s.groups
  .map(
    ([title, rows, when]) => `<p style="margin:8px 0 4px;font-weight:bold">${title} (${rows.length})</p>
${
  rows.length
    ? `<table style="border-collapse:collapse;width:100%;font-size:14px">${rows
        .map(
          (r) =>
            `<tr><td style="padding:3px 8px 3px 0;white-space:nowrap">${escapeHtml(when(r))}</td><td style="padding:3px 8px 3px 0">${escapeHtml(r.guestName)} · ${escapeHtml(r.guestPhone)}${r.notes ? `<br><span style="color:#666">${escapeHtml(r.notes)}</span>` : ""}</td><td style="padding:3px 8px 3px 0">${escapeHtml(`${r.unitType} ${r.unit}`)}</td><td style="padding:3px 0;text-align:right">${r.balance > 0n ? escapeHtml(`${formatMoney(r.balance, f.currency, f.locale)} due`) : "paid"}</td></tr>`,
        )
        .join("")}</table>`
    : `<p style="color:#666;margin:0">None</p>`
}`,
  )
  .join("")}`,
  )
  .join("")}
<p style="margin-top:24px"><a href="${escapeHtml(appUrl)}/manage/calendar">Open the calendar</a></p>
<p style="color:#666;font-size:12px">Keep this email as a backup list in case the internet or the system is down.</p>
</body></html>`;

  return { subject: `${propertyName}: next 7 days`, html, text };
}

/** Every morning: each property's next 7 days, to admins and the staff who work there. */
export async function runDailySummaries(now = new Date()) {
  const settings = await getSettings();
  const f = { timeZone: settings.timeZone, locale: settings.locale, currency: settings.currency };
  const appUrl = process.env.BETTER_AUTH_URL ?? "";
  const today = todayLocal(settings.timeZone, now);

  const [properties, staff] = await Promise.all([
    prisma.property.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.staffUser.findMany({
      where: { NOT: { banned: true } },
      select: { email: true, role: true, propertyAccess: { select: { propertyId: true } } },
    }),
  ]);

  let sent = 0;
  let saved = 0;
  for (const property of properties) {
    const recipients = staff
      .filter((s) => s.role === "admin" || s.propertyAccess.some((a) => a.propertyId === property.id))
      .map((s) => s.email);
    if (recipients.length === 0) continue;
    const lists = await getDayLists([property.id], today, 7, settings.timeZone);
    const mail = buildSummary(property.name, settings.businessName, appUrl, lists, f);
    for (const to of recipients) {
      const result = await sendMail({ to, ...mail });
      if (result.delivered) sent++;
      else saved++;
    }
  }
  return { properties: properties.length, sent, savedToOutbox: saved };
}
