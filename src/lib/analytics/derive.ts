import type { FunnelStep, Quantiles } from "./types";

export type PricePosition = {
  zone: "below" | "typical" | "above";
  /** How far the value sits beyond the typical range's edge in the same direction, when it is outside. */
  far: boolean;
  label: string;
  /** Plain words for how far from the middle price: "12% above the middle price". */
  detail: string;
  /** The value's distance from the median as a fraction (0.12 is 12% above). */
  fromMedian: number;
};

/** Where a price sits against comparable listings: below, inside or above the typical range, and how far from the middle. */
export function pricePosition(value: number, q: Quantiles): PricePosition {
  const fromMedian = q.median === 0 ? 0 : (value - q.median) / q.median;
  const pct = Math.round(Math.abs(fromMedian) * 100);
  const zone: PricePosition["zone"] = value < q.p25 ? "below" : value > q.p75 ? "above" : "typical";
  const far = zone === "below" ? value < q.p10 : zone === "above" ? value > q.p90 : false;
  const label = zone === "below" ? (far ? "Well below the typical range" : "Below the typical range") : zone === "above" ? (far ? "Well above the typical range" : "Above the typical range") : "In the typical range";
  const detail = pct === 0 ? "At the middle price" : `${pct}% ${fromMedian > 0 ? "above" : "below"} the middle price`;
  return { zone, far, label, detail, fromMedian };
}

export type FunnelRow = FunnelStep & { /** Share of the previous step that carried on. 1 for the first step. */ rate: number; /** Share of the first step that got this far. */ overall: number; /** How many were lost since the previous step. */ lost: number };

/** Each step's conversion from the one before, and which step lost the largest share of people (never the first). */
export function funnelRows(steps: readonly FunnelStep[]): { rows: FunnelRow[]; biggestDrop: number | null } {
  const first = steps[0]?.value ?? 0;
  let worst: number | null = null, worstLoss = 0;
  const rows = steps.map((s, i) => {
    const prev = i === 0 ? s.value : (steps[i - 1] as FunnelStep).value;
    const rate = i === 0 ? 1 : prev === 0 ? 0 : s.value / prev;
    const lost = i === 0 ? 0 : Math.max(0, prev - s.value);
    if (i > 0 && prev > 0 && 1 - rate > worstLoss) { worstLoss = 1 - rate; worst = i; }
    return { ...s, rate, overall: first === 0 ? 0 : s.value / first, lost };
  });
  return { rows, biggestDrop: worst };
}

/** 0 to 1, with a square root so quiet cells stay visible next to a very busy one. */
export function heatLevel(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.sqrt(Math.min(1, value / max));
}

/** How wide the typical range is compared with the middle price: small means a tight market. Used to judge confidence. */
export function spreadOf(q: Quantiles): number {
  return q.median === 0 ? 0 : (q.p75 - q.p25) / q.median;
}

/** The quantiles of a list of numbers, by linear interpolation. Empty input gives zeros. */
export function quantilesOf(values: readonly number[]): Quantiles {
  if (values.length === 0) return { p10: 0, p25: 0, median: 0, p75: 0, p90: 0 };
  const s = [...values].sort((a, b) => a - b);
  const at = (p: number) => { const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return (s[lo] as number) + ((s[hi] as number) - (s[lo] as number)) * (i - lo); };
  return { p10: at(0.1), p25: at(0.25), median: at(0.5), p75: at(0.75), p90: at(0.9) };
}

/** Equal-width bins across the values' range, for a histogram. */
export function binsOf(values: readonly number[], count = 12): { from: number; to: number; count: number }[] {
  if (values.length === 0) return [];
  const min = Math.min(...values), max = Math.max(...values);
  const span = max === min ? 1 : max - min;
  const w = span / count;
  const bins = Array.from({ length: count }, (_, i) => ({ from: min + i * w, to: min + (i + 1) * w, count: 0 }));
  for (const v of values) bins[Math.min(count - 1, Math.floor((v - min) / w))]!.count++;
  return bins;
}
