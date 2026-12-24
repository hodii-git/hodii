/**
 * Realistic sample data in the shapes the engine will return, for previews and tests of the chart kit.
 * Deterministic: the same numbers every time.
 */
import { binsOf, quantilesOf } from "./derive";
import type { BreakdownResult, DistributionResult, FunnelResult, MatrixResult, Series, SeriesResult } from "./types";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const leadsThisWeek: SeriesResult = {
  kind: "series", unit: "count",
  series: { id: "leads", label: "Leads", points: [38, 31, 44, 29, 62, 35, 41].map((y, i) => ({ x: WEEK[i]!, y })) },
  compare: { id: "prev", label: "Previous week", points: [30, 33, 36, 34, 41, 28, 33].map((y, i) => ({ x: WEEK[i]!, y })) },
  confidence: { level: "high", sample: 280 },
};

/** Median monthly rent of 2-bedroom apartments in one area, with the 25th to 75th percentile band. */
export const rentTrend: SeriesResult = (() => {
  const mid = [78_500, 79_000, 79_800, 81_000, 80_400, 82_500, 83_000, 84_200, 83_600, 85_000, 86_300, 85_500];
  const series: Series = { id: "median", label: "Median rent", points: mid.map((y, i) => ({ x: MONTHS[i]!, y, band: [Math.round(y * 0.86), Math.round(y * 1.17)] as const })) };
  const prev: Series = { id: "prev", label: "A year earlier", points: mid.map((y, i) => ({ x: MONTHS[i]!, y: Math.round(y * (0.94 - i * 0.0015)) })) };
  return { kind: "series", unit: "kes", series, compare: prev, confidence: { level: "medium", sample: 23, note: "Based on 23 comparable listings in the area over the last 12 months" } };
})();

export const portfolio: BreakdownResult = {
  kind: "breakdown", unit: "count", total: 74,
  items: [
    { key: "live", label: "Live", value: 46 },
    { key: "confirm", label: "Needs confirming", value: 19 },
    { key: "paused", label: "Paused", value: 9 },
  ],
  confidence: { level: "high", sample: 74 },
};

export const agents = [
  { key: "a1", name: "Emily Gray", sub: "Kilimani · Lavington", value: 42, target: 50, tag: "Top" },
  { key: "a2", name: "Bruce Walker", sub: "Westlands", value: 31, target: 50 },
  { key: "a3", name: "Amina Hassan", sub: "Kileleshwa", value: 24, target: 40 },
  { key: "a4", name: "Peter Otieno", sub: "Karen · Langata", value: 13, target: 40 },
];

export const topListings = [
  { id: "l1", title: "Azure Horizon Villa", area: "Karen, Nairobi", price: "KES 185,000 / mo", views: 1284, tone: "var(--an-1)" },
  { id: "l2", title: "The Cedar Pavilion", area: "Lavington, Nairobi", price: "KES 96,000 / mo", views: 942, tone: "var(--an-3)" },
  { id: "l3", title: "Metropolitan Edge", area: "Westlands, Nairobi", price: "KES 74,500 / mo", views: 701, tone: "var(--an-2)" },
];

const r = rng(7);
/** 64 comparable monthly rents (KES) for 1-bedroom apartments in one area. */
export const rentSample = Array.from({ length: 64 }, () => Math.round((10_500 + (r() + r() + r()) * 4_800) / 500) * 500);
export const rentDistribution: DistributionResult = (() => {
  const quantiles = quantilesOf(rentSample);
  return { kind: "distribution", unit: "kes", bins: binsOf(rentSample, 14), quantiles, markers: [{ label: "This listing", value: 16_500 }], confidence: { level: "high", sample: rentSample.length, note: "64 similar 1-bedroom listings within 2 km" } };
})();

export const funnel: FunnelResult = {
  kind: "funnel",
  steps: [
    { key: "imp", label: "Seen in search", value: 18_400 },
    { key: "view", label: "Opened", value: 5_120 },
    { key: "save", label: "Saved", value: 640 },
    { key: "contact", label: "Called or messaged", value: 310 },
    { key: "enq", label: "Sent an enquiry", value: 140 },
    { key: "closed", label: "Let or sold", value: 18 },
  ],
};

export const activity: MatrixResult = (() => {
  const g = rng(21);
  const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}`);
  const cells = WEEK.map((_, d) => hours.map((_, h) => {
    const evening = Math.exp(-((h - 19) ** 2) / 10) * 1.0 + Math.exp(-((h - 12.5) ** 2) / 8) * 0.55 + Math.exp(-((h - 8) ** 2) / 6) * 0.3;
    const weekend = d >= 5 ? 1.25 : 1;
    return Math.round((evening * weekend * 34 + g() * 5) * (h < 5 ? 0.25 : 1));
  }));
  return { kind: "matrix", unit: "count", rows: WEEK, cols: hours, cells };
})();

export const stats = {
  leads: { value: 1284, prev: 1084, spark: [820, 910, 880, 990, 1040, 1100, 1180, 1284] },
  views: { value: 38_240, prev: 35_100, spark: [26, 28, 27, 31, 33, 34, 36, 38].map((v) => v * 1000) },
  saves: { value: 1120, prev: 1180, spark: [1200, 1180, 1150, 1210, 1160, 1130, 1140, 1120] },
  reply: { value: 42, prev: 61, spark: [70, 66, 61, 58, 52, 49, 45, 42] },
};
