import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";
import { guestAuth } from "@/lib/guest-auth";

/** The signed-in guest (optional accounts), or null. Call inside <Suspense> or a server action. */
export const getCurrentGuest = cache(async () => {
  await connection();
  const session = await guestAuth.api.getSession({ headers: await headers() });
  if (!session || !session.user.emailVerified) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email.toLowerCase(), phone: session.user.phone ?? null };
});
