import { describe, expect, it } from "vitest";
import { freshness, needsConfirmation } from "@/lib/freshness";

const NOW = Date.parse("2026-12-20T09:00:00Z");
const ago = (d: number, h = 0) => new Date(NOW - d * 86_400_000 - h * 3_600_000);

describe("how recently availability was confirmed", () => {
  it("says today and yesterday in words", () => {
    expect(freshness(ago(0, 3), NOW)).toMatchObject({ tier: "fresh", label: "Confirmed available today", short: "Confirmed today" });
    expect(freshness(ago(1, 2), NOW)).toMatchObject({ tier: "fresh", label: "Confirmed available yesterday" });
  });
  it("counts whole days up to a week as fresh", () => {
    expect(freshness(ago(5), NOW)).toMatchObject({ tier: "fresh", days: 5, label: "Confirmed available 5 days ago", short: "Confirmed 5d ago" });
    expect(freshness(ago(7), NOW).tier).toBe("fresh");
  });
  it("calls 8 to 30 days recent", () => {
    expect(freshness(ago(8), NOW).tier).toBe("recent");
    expect(freshness(ago(30), NOW)).toMatchObject({ tier: "recent", label: "Confirmed available 30 days ago" });
  });
  it("shows only the date once it is older than 30 days", () => {
    expect(freshness(ago(31), NOW)).toMatchObject({ tier: "stale", label: "Last confirmed 19 Nov 2026", short: "19 Nov 2026" });
  });
  it("shows nothing when there is no date", () => {
    for (const v of [null, undefined, "not a date"]) expect(freshness(v as never, NOW)).toEqual({ tier: "unknown", days: null, label: "", short: "" });
  });
  it("never goes negative if a clock is slightly ahead", () => {
    expect(freshness(new Date(NOW + 60_000), NOW)).toMatchObject({ tier: "fresh", days: 0 });
  });
  it("asks for a confirmation after 14 days, and when there never was one", () => {
    expect(needsConfirmation(ago(13), NOW)).toBe(false);
    expect(needsConfirmation(ago(14), NOW)).toBe(true);
    expect(needsConfirmation(null, NOW)).toBe(true);
  });
});
