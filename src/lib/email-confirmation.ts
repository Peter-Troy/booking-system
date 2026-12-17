/**
 * Whether guests must confirm their email address before using an account.
 * An account shows every booking made with its email address, so without this anyone could
 * sign up with someone else's address and see their bookings. SKIP_EMAIL_CONFIRMATION="true"
 * turns it off for trying things out on your PC; the live site ignores it.
 */
export function needsEmailConfirmation(env: { NODE_ENV?: string; SKIP_EMAIL_CONFIRMATION?: string } = process.env): boolean {
  return env.NODE_ENV === "production" || env.SKIP_EMAIL_CONFIRMATION !== "true";
}
