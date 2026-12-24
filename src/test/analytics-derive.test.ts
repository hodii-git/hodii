import { describe, expect, it } from "vitest";
import { binsOf, funnelRows, heatLevel, pricePosition, quantilesOf, spreadOf } from "@/lib/analytics/derive";

const q = { p10: 10_000, p25: 14_000, median: 16_000, p75: 19_500, p90: 24_000 };

describe("where a price sits against comparables", () => {
  it("is typical inside the 25th to 75th percentile", () => {
    expect(pricePosition(16_500, q)).toMatchObject({ zone: "typical", far: false, label: "In the typical range", detail: "3% above the middle price" });
    expect(pricePosition(14_000, q).zone).toBe("typical");
    expect(pricePosition(19_500, q).zone).toBe("typical");
  });
  it("is above or below outside it, and says when it is far outside", () => {
    expect(pricePosition(21_000, q)).toMatchObject({ zone: "above", far: false, label: "Above the typical range" });
    expect(pricePosition(30_000, q)).toMatchObject({ zone: "above", far: true, label: "Well above the typical range" });
    expect(pricePosition(12_000, q)).toMatchObject({ zone: "below", far: false });
    expect(pricePosition(8_000, q)).toMatchObject({ zone: "below", far: true, detail: "50% below the middle price" });
  });
  it("copes with a zero median", () => {
    expect(pricePosition(5, { p10: 0, p25: 0, median: 0, p75: 0, p90: 0 }).fromMedian).toBe(0);
  });
  it("measures how tight the market is", () => {
    expect(spreadOf(q)).toBeCloseTo(0.34375, 5);
    expect(spreadOf({ p10: 0, p25: 0, median: 0, p75: 0, p90: 0 })).toBe(0);
  });
});

describe("funnel", () => {
  it("works out each step's carry-on rate and the biggest drop", () => {
    const { rows, biggestDrop } = funnelRows([{ key: "a", label: "Seen", value: 1000 }, { key: "b", label: "Opened", value: 400 }, { key: "c", label: "Saved", value: 100 }, { key: "d", label: "Enquired", value: 40 }]);
    expect(rows.map((r) => Math.round(r.rate * 100))).toEqual([100, 40, 25, 40]);
    expect(rows.map((r) => Math.round(r.overall * 100))).toEqual([100, 40, 10, 4]);
    expect(rows[2]!.lost).toBe(300);
    expect(biggestDrop).toBe(2);
  });
  it("handles empty and zero steps", () => {
    expect(funnelRows([])).toEqual({ rows: [], biggestDrop: null });
    const { rows, biggestDrop } = funnelRows([{ key: "a", label: "A", value: 0 }, { key: "b", label: "B", value: 0 }]);
    expect(rows.every((r) => r.rate === 0 || r.rate === 1)).toBe(true);
    expect(biggestDrop).toBeNull();
  });
});

describe("heat levels and distributions", () => {
  it("keeps quiet cells visible next to a busy one", () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(100, 100)).toBe(1);
    expect(heatLevel(25, 100)).toBeCloseTo(0.5, 5);
    expect(heatLevel(5, 0)).toBe(0);
  });
  it("finds quantiles by interpolation", () => {
    expect(quantilesOf([10, 20, 30, 40, 50])).toEqual({ p10: 14, p25: 20, median: 30, p75: 40, p90: 46 });
    expect(quantilesOf([])).toEqual({ p10: 0, p25: 0, median: 0, p75: 0, p90: 0 });
    expect(quantilesOf([7]).median).toBe(7);
  });
  it("bins values into equal-width buckets that hold every value", () => {
    const bins = binsOf([1, 2, 2, 3, 9, 10], 3);
    expect(bins).toHaveLength(3);
    expect(bins.reduce((a, b) => a + b.count, 0)).toBe(6);
    expect(bins[0]!.count).toBe(4);
    expect(bins[2]!.count).toBe(2);
    expect(binsOf([], 3)).toEqual([]);
    expect(binsOf([5, 5, 5], 4).reduce((a, b) => a + b.count, 0)).toBe(3);
  });
});
