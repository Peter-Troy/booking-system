import { describe, expect, it } from "vitest";
import { formatTimeOfDay, isValidTimeZone, parseTimeOfDay, timeToInput, windowLengthMinutes } from "./time";

describe("times of day", () => {
  it("parses HH:MM", () => {
    expect(parseTimeOfDay("14:00")).toBe(840);
    expect(parseTimeOfDay("9:30")).toBe(570);
    expect(parseTimeOfDay("00:00")).toBe(0);
    expect(parseTimeOfDay("23:59")).toBe(1439);
  });

  it("rejects invalid times", () => {
    expect(parseTimeOfDay("24:00")).toBeNull();
    expect(parseTimeOfDay("12:60")).toBeNull();
    expect(parseTimeOfDay("noon")).toBeNull();
    expect(parseTimeOfDay("")).toBeNull();
  });

  it("formats for inputs and for people", () => {
    expect(timeToInput(840)).toBe("14:00");
    expect(timeToInput(5)).toBe("00:05");
    expect(formatTimeOfDay(840, "en-US")).toBe("2:00 PM");
    expect(formatTimeOfDay(720, "en-US")).toBe("12:00 PM");
  });

  it("measures opening windows, including ones past midnight", () => {
    expect(windowLengthMinutes(8 * 60, 22 * 60)).toBe(14 * 60);
    expect(windowLengthMinutes(20 * 60, 2 * 60)).toBe(6 * 60);
    expect(windowLengthMinutes(0, 0)).toBe(24 * 60);
  });

  it("validates time zones", () => {
    expect(isValidTimeZone("Asia/Manila")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });
});
