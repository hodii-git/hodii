/**
 * The shapes every analytics chart accepts. The metric engine returns one of these, and a chart never calculates
 * anything itself, so swapping a metric never means rewriting a chart.
 */
export type Unit = "count" | "kes" | "percent" | "minutes" | "days" | "ratio";

/** How much to trust a figure that comes from a sample of listings or events. */
export type Confidence = { level: "high" | "medium" | "low" | "insufficient"; sample: number; note?: string };

export type Delta = { abs: number; /** Null when the earlier value was zero, so a percentage would mean nothing. */ pct: number | null };

/** A number with its change against a comparison period. */
export type StatResult = { kind: "stat"; unit: Unit; value: number; delta?: Delta; spark?: number[]; confidence?: Confidence };

export type SeriesPoint = { /** Label for the x axis: a date or a name. */ x: string; y: number; /** Typical range around y (25th to 75th percentile) when the series is a median. */ band?: readonly [number, number] };
export type Series = { id: string; label: string; points: SeriesPoint[] };
/** Values over time or across ordered categories. `compare` is the same measure for the comparison period, aligned point by point. */
export type SeriesResult = { kind: "series"; unit: Unit; series: Series; compare?: Series; confidence?: Confidence };

export type BreakdownItem = { key: string; label: string; value: number; /** Optional second value for two-tone meters, for example "closed" against "projected". */ target?: number; hint?: string };
/** A whole split into parts. */
export type BreakdownResult = { kind: "breakdown"; unit: Unit; items: BreakdownItem[]; total: number; confidence?: Confidence };

export type Bin = { from: number; to: number; count: number };
export type Quantiles = { p10: number; p25: number; median: number; p75: number; p90: number };
/** How values spread, with the typical range and optional markers such as "this listing". */
export type DistributionResult = { kind: "distribution"; unit: Unit; bins: Bin[]; quantiles: Quantiles; markers: { label: string; value: number }[]; confidence?: Confidence };

export type MatrixResult = { kind: "matrix"; unit: Unit; rows: string[]; cols: string[]; /** cells[row][col] */ cells: number[][] };

export type FunnelStep = { key: string; label: string; value: number };
export type FunnelResult = { kind: "funnel"; steps: FunnelStep[] };

export type MetricResult = StatResult | SeriesResult | BreakdownResult | DistributionResult | MatrixResult | FunnelResult;
