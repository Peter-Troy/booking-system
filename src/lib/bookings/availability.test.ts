import { describe, expect, it } from "vitest";
import { weekStartOf } from "@/lib/time";
import { pickDate, type AvailabilityCalendar, type DateSelection } from "./availability";

const day = (state: "free" | "partly" | "closed" | "full", max = 0) => ({ state, max });
// Feb 1: up to 3 nights. Feb 4 is full, Feb 5 can't be arrived on, Feb 6 is open.
const calendar: AvailabilityCalendar = { first: "2027-02-01", days: [day("free", 3), day("free", 2), day("free", 1), day("full"), day("closed"), day("free", 9)] };
const none: DateSelection = { start: "", end: "", pickingEnd: false };

describe("picking dates on the calendar", () => {
  it("picks check-in, then a check-out within reach, then starts again", () => {
    const checkIn = pickDate("NIGHT", calendar, none, "2027-02-01")!;
    expect(checkIn).toEqual({ start: "2027-02-01", end: "", pickingEnd: true });
    // Checking out on Feb 4 works: the next guest arrives that day.
    const both = pickDate("NIGHT", calendar, checkIn, "2027-02-04")!;
    expect(both).toEqual({ start: "2027-02-01", end: "2027-02-04", pickingEnd: false });
    expect(pickDate("NIGHT", calendar, both, "2027-02-02")).toEqual({ start: "2027-02-02", end: "", pickingEnd: true });
  });

  it("never picks a stay across a booked date; a later free date starts a new stay", () => {
    const checkIn = pickDate("NIGHT", calendar, none, "2027-02-01")!;
    expect(pickDate("NIGHT", calendar, checkIn, "2027-02-05")).toBeNull();
    expect(pickDate("NIGHT", calendar, checkIn, "2027-02-06")).toEqual({ start: "2027-02-06", end: "", pickingEnd: true });
  });

  it("refuses full, closed and unknown dates", () => {
    for (const date of ["2027-02-04", "2027-02-05", "2027-01-31", "2027-02-07"]) expect(pickDate("NIGHT", calendar, none, date)).toBeNull();
  });

  it("treats one click as a one-day visit, and a second click as the last day", () => {
    const one = pickDate("DAY", calendar, none, "2027-02-01")!;
    expect(one).toEqual({ start: "2027-02-01", end: "2027-02-01", pickingEnd: true });
    expect(pickDate("DAY", calendar, one, "2027-02-03")).toEqual({ start: "2027-02-01", end: "2027-02-03", pickingEnd: false });
    expect(pickDate("DAY", calendar, one, "2027-02-04")).toBeNull();
  });

  it("picks a single date for events", () => {
    expect(pickDate("HOUR", calendar, none, "2027-02-02")).toEqual({ start: "2027-02-02", end: "", pickingEnd: false });
  });

  it("starts the week like the business's country does", () => {
    expect(weekStartOf("en-US")).toBe(0);
    expect(weekStartOf("en-GB")).toBe(1);
  });
});
