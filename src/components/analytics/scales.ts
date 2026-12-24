/** The small amount of maths charts need: scales, tidy axis ticks, smooth lines and ring segments. Pure, so it is tested. */

export type Scale = ((v: number) => number) & { domain: readonly [number, number]; range: readonly [number, number]; invert: (px: number) => number };

export function linear(domain: readonly [number, number], range: readonly [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = ((v: number) => r0 + (v - d0) * k) as Scale;
  f.domain = domain;
  f.range = range;
  f.invert = (px: number) => (k === 0 ? d0 : d0 + (px - r0) / k);
  return f;
}

/** Axis ticks at round numbers (1, 2, 5 times a power of ten) covering min to max. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) return [min];
  const span = max - min;
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag);
  const start = Math.ceil(min / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 1e-6; v += step) out.push(Math.round(v / step) * step + 0);
  return out;
}

/** The first and last tick extend to cover the data, so a line never leaves the chart. */
export function niceDomain(min: number, max: number, count = 4): [number, number] {
  if (min === max) return [min === 0 ? 0 : Math.min(0, min), min === 0 ? 1 : max * 1.1];
  const t = niceTicks(min, max, count);
  const step = t.length > 1 ? (t[1] as number) - (t[0] as number) : (max - min) / count;
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step];
}

type Pt = readonly [number, number];

/** A smooth line through the points that never overshoots them (monotone cubic), as an SVG path. */
export function smoothPath(points: readonly Pt[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M${points[0]![0]},${points[0]![1]}`;
  const dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = points[i + 1]![0] - points[i]![0]; m[i] = dx[i] === 0 ? 0 : (points[i + 1]![1] - points[i]![1]) / (dx[i] as number); }
  t[0] = m[0] as number; t[n - 1] = m[n - 2] as number;
  for (let i = 1; i < n - 1; i++) t[i] = (m[i - 1] as number) * (m[i] as number) <= 0 ? 0 : ((m[i - 1] as number) + (m[i] as number)) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = (t[i] as number) / (m[i] as number), b = (t[i + 1] as number) / (m[i] as number), s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * (m[i] as number); t[i + 1] = k * b * (m[i] as number); }
  }
  let d = `M${points[0]![0]},${points[0]![1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] as number / 3;
    d += `C${points[i]![0] + h},${points[i]![1] + h * (t[i] as number)} ${points[i + 1]![0] - h},${points[i + 1]![1] - h * (t[i + 1] as number)} ${points[i + 1]![0]},${points[i + 1]![1]}`;
  }
  return d;
}

/** The closed shape between a line and a baseline, for a gradient fill under it. */
export function areaPath(points: readonly Pt[], baseline: number): string {
  if (points.length < 2) return "";
  return `${smoothPath(points)}L${points[points.length - 1]![0]},${baseline}L${points[0]![0]},${baseline}Z`;
}

/** The closed shape between an upper and a lower line, for a band such as the 25th to 75th percentile. */
export function bandPath(upper: readonly Pt[], lower: readonly Pt[]): string {
  if (upper.length < 2 || lower.length < 2) return "";
  const back = [...lower].reverse();
  return `${smoothPath(upper)}L${back[0]![0]},${back[0]![1]}${smoothPath(back).replace(/^M[^C]*/, "")}Z`;
}

/** An arc of a ring from startAngle to endAngle (radians, 0 at the top, clockwise). */
export function ringPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const full = end - start >= Math.PI * 2 - 1e-6;
  const e = full ? start + Math.PI * 2 - 1e-4 : end;
  const p = (r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
  const large = e - start > Math.PI ? 1 : 0;
  const [x0, y0] = p(outer, start), [x1, y1] = p(outer, e), [x2, y2] = p(inner, e), [x3, y3] = p(inner, start);
  return `M${x0},${y0}A${outer},${outer} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${inner},${inner} 0 ${large} 0 ${x3},${y3}Z`;
}

/** Shares that add up to the whole, each at least `min` of the ring so a thin slice stays visible. */
export function ringAngles(values: readonly number[], gap = 0.03, min = 0.02): { start: number; end: number }[] {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0) return values.map(() => ({ start: 0, end: 0 }));
  const usable = Math.PI * 2 - gap * values.length;
  const shares = values.map((v) => Math.max(min, Math.max(0, v) / total));
  const norm = shares.reduce((a, b) => a + b, 0);
  let a = gap / 2;
  return shares.map((s) => { const span = (s / norm) * usable; const out = { start: a, end: a + span }; a += span + gap; return out; });
}

/** Where a value falls in a sorted sample, 0 to 1: the share of the sample at or below it. */
export function percentileRank(sorted: readonly number[], v: number): number {
  if (sorted.length === 0) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if ((sorted[mid] as number) <= v) lo = mid + 1; else hi = mid; }
  return lo / sorted.length;
}
