import { describe, expect, it } from "vitest";
import { getNewYearCountdown } from "../src/lib/new-year";

describe("Cartygo New Year countdown", () => {
  it("displays padded local intervals leading up to midnight in India", () => {
    expect(getNewYearCountdown(Date.parse("2026-12-29T22:57:57+05:30"))).toEqual({
      days: "02", hours: "01", minutes: "02", seconds: "03",
    });
  });

  it("shows the last second right up to the start of 2027 IST", () => {
    expect(getNewYearCountdown(Date.parse("2026-12-31T18:29:59.999Z"))).toEqual({
      days: "00", hours: "00", minutes: "00", seconds: "01",
    });
  });

  it("stops at midnight IST and stays finished", () => {
    expect(getNewYearCountdown(Date.parse("2026-12-31T18:30:00Z"))).toBeNull();
    expect(getNewYearCountdown(Date.parse("2027-01-05T12:00:00Z"))).toBeNull();
  });
});
