import { describe, expect, it } from "vitest";
import { areaPath, bandPath, linear, niceDomain, niceTicks, percentileRank, ringAngles, ringPath, smoothPath } from "@/components/analytics/scales";

describe("chart scales and ticks", () => {
  it("maps a domain to a range and back", () => {
    const s = linear([0, 100], [200, 0]);
    expect(s(0)).toBe(200);
    expect(s(100)).toBe(0);
    expect(s(25)).toBe(150);
    expect(s.invert(150)).toBe(25);
  });
  it("does not divide by zero on a flat domain", () => {
    expect(linear([5, 5], [0, 100])(5)).toBe(0);
  });
  it("puts ticks on round numbers", () => {
    expect(niceTicks(0, 100, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(0, 96_437, 4)).toEqual([0, 25000, 50000, 75000, 100000].slice(0, 4));
    expect(niceTicks(12, 87, 4)).toEqual([20, 40, 60, 80]);
  });
  it("widens a domain to whole ticks", () => {
    expect(niceDomain(12, 87, 4)).toEqual([0, 100]);
    expect(niceDomain(0, 0)).toEqual([0, 1]);
  });
  it("tolerates bad input", () => {
    expect(niceTicks(Number.NaN, 5)).toEqual([0]);
    expect(niceTicks(3, 3)).toEqual([3]);
  });
});

describe("chart shapes", () => {
  it("draws a smooth path through every point without overshooting", () => {
    const d = smoothPath([[0, 10], [10, 0], [20, 10]]);
    expect(d.startsWith("M0,10")).toBe(true);
    expect((d.match(/C/g) ?? []).length).toBe(2);
    const ys = [...d.matchAll(/,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10);
  });
  it("copes with no points and one point", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([[3, 4]])).toBe("M3,4");
    expect(areaPath([[0, 0]], 10)).toBe("");
  });
  it("closes an area down to its baseline", () => {
    const d = areaPath([[0, 5], [10, 2]], 20);
    expect(d.endsWith("L10,20L0,20Z")).toBe(true);
  });
  it("closes a band between two lines", () => {
    const d = bandPath([[0, 2], [10, 3]], [[0, 8], [10, 9]]);
    expect(d.startsWith("M0,2")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
  });
  it("sizes ring segments to their shares with a visible minimum and a gap", () => {
    const a = ringAngles([62, 25, 13], 0.04, 0.02);
    expect(a).toHaveLength(3);
    const spans = a.map((x) => x.end - x.start);
    expect(spans[0]! / spans[1]!).toBeCloseTo(62 / 25, 1);
    expect(a[1]!.start - a[0]!.end).toBeCloseTo(0.04, 5);
    const thin = ringAngles([1000, 1], 0, 0.02);
    expect(thin[1]!.end - thin[1]!.start).toBeGreaterThan(0.1);
  });
  it("gives nothing to draw for an empty ring", () => {
    expect(ringAngles([0, 0])).toEqual([{ start: 0, end: 0 }, { start: 0, end: 0 }]);
  });
  it("builds a ring segment path, and a full circle does not collapse", () => {
    expect(ringPath(50, 50, 40, 30, 0, Math.PI / 2)).toMatch(/^M50,10A40,40 0 0 1 90,50L80,50A30,30 0 0 0 50,20Z$/);
    expect(ringPath(50, 50, 40, 30, 0, Math.PI * 2)).toContain("A40,40");
  });
  it("ranks a value within a sorted sample", () => {
    const s = [10, 20, 30, 40];
    expect(percentileRank(s, 5)).toBe(0);
    expect(percentileRank(s, 20)).toBe(0.5);
    expect(percentileRank(s, 40)).toBe(1);
    expect(percentileRank([], 5)).toBe(0);
  });
});
