import { describe, expect, it } from "vitest";
import { compact, confidenceFrom, deltaLabel, deltaOf, duration, formatValue, kes, percent } from "@/lib/analytics/format";

describe("analytics number formatting", () => {
  it("abbreviates large numbers and keeps small ones whole", () => {
    expect(compact(950)).toBe("950");
    expect(compact(1250)).toBe("1,250");
    expect(compact(24_500)).toBe("24.5K");
    expect(compact(2_400_000)).toBe("2.4M");
    expect(compact(-18_000)).toBe("-18K");
  });
  it("writes shillings in full or short", () => {
    expect(kes(85000)).toBe("KES 85,000");
    expect(kes(2_400_000, true)).toBe("KES 2.4M");
    expect(kes(2_450_000, true)).toBe("KES 2.5M");
  });
  it("shows a percentage, with a decimal only for small ones", () => {
    expect(percent(0.184, 1)).toBe("18.4%");
    expect(formatValue(0.62, "percent")).toBe("62%");
    expect(formatValue(0.034, "percent")).toBe("3.4%");
  });
  it("says a time in words that fit", () => {
    expect(duration(0.4)).toBe("under a minute");
    expect(duration(12)).toBe("12 min");
    expect(duration(150)).toBe("2.5 h");
    expect(duration(60 * 24 * 5)).toBe("5 days");
  });
  it("formats each unit", () => {
    expect(formatValue(1234, "count")).toBe("1,234");
    expect(formatValue(1234, "count", true)).toBe("1,234");
    expect(formatValue(1, "days")).toBe("1 day");
    expect(formatValue(14, "days")).toBe("14 days");
    expect(formatValue(2.456, "ratio")).toBe("2.46");
  });
  it("works out a change, and says so when there was nothing before", () => {
    expect(deltaOf(118, 100)).toEqual({ abs: 18, pct: 0.18 });
    expect(deltaOf(5, 0)).toEqual({ abs: 5, pct: null });
    expect(deltaLabel(deltaOf(118.4, 100))).toBe("+18%");
    expect(deltaLabel(deltaOf(103.4, 100))).toBe("+3.4%");
    expect(deltaLabel(deltaOf(97, 100))).toBe("-3%");
    expect(deltaLabel(deltaOf(5, 0))).toBe("New");
    expect(deltaLabel(deltaOf(0, 0))).toBe("No change");
  });
  it("rates confidence from the sample size", () => {
    expect(confidenceFrom(3).level).toBe("insufficient");
    expect(confidenceFrom(7).level).toBe("low");
    expect(confidenceFrom(14).level).toBe("medium");
    expect(confidenceFrom(40, 0.3).level).toBe("high");
    expect(confidenceFrom(40, 0.9).level).toBe("medium");
  });
});
