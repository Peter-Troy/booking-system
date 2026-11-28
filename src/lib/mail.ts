import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

export type Mail = { to: string; subject: string; html: string; text: string };

/**
 * Sends an email through the SMTP service in the settings (SMTP_HOST etc.).
 * Without one (e.g. on your PC), the email is saved to storage/outbox instead,
 * so you can open it and check it.
 */
export async function sendMail(mail: Mail): Promise<{ delivered: boolean; savedTo?: string }> {
  const host = process.env.SMTP_HOST;
  if (host) {
    const port = Number(process.env.SMTP_PORT ?? 587);
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    await transport.sendMail({
      from: process.env.MAIL_FROM ?? "Bookings <bookings@example.com>",
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return { delivered: true };
  }

  const folder = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "./storage/uploads", "..", "outbox");
  await mkdir(folder, { recursive: true });
  const safeTo = mail.to.replace(/[^a-z0-9@.-]/gi, "_");
  const file = path.join(folder, `${new Date().toISOString().replace(/[:.]/g, "-")}-${safeTo}.html`);
  await writeFile(file, `<!-- To: ${mail.to} | Subject: ${mail.subject} -->\n${mail.html}`);
  console.info(`[mail] No SMTP set up; saved email for ${mail.to} to ${file}`);
  return { delivered: false, savedTo: file };
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
