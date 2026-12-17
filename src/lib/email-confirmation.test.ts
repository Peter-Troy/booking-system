import { describe, expect, it } from "vitest";
import { needsEmailConfirmation } from "./email-confirmation";

describe("confirming guest email addresses", () => {
  it("can be skipped on a PC, but only when asked", () => {
    expect(needsEmailConfirmation({ NODE_ENV: "development" })).toBe(true);
    expect(needsEmailConfirmation({ NODE_ENV: "development", SKIP_EMAIL_CONFIRMATION: "" })).toBe(true);
    expect(needsEmailConfirmation({ NODE_ENV: "development", SKIP_EMAIL_CONFIRMATION: "true" })).toBe(false);
  });

  it("can never be skipped on the live site", () => {
    expect(needsEmailConfirmation({ NODE_ENV: "production", SKIP_EMAIL_CONFIRMATION: "true" })).toBe(true);
  });
});
