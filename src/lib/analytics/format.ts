import type { Delta, Unit } from "./types";

const KENYA = "en-KE";

/** 1,250 → 1.3K, 2,400,000 → 2.4M. Keeps one decimal only when it matters. */
export function compact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const fmt = (v: number, s: string) => `${sign}${(Math.round(v * 10) / 10).toString().replace(/\.0$/, "")}${s}`;
  if (a >= 1_000_000_000) return fmt(a / 1_000_000_000, "B");
  if (a >= 1_000_000) return fmt(a / 1_000_000, "M");
  if (a >= 10_000) return fmt(a / 1_000, "K");
  if (a >= 1_000) return `${sign}${new Intl.NumberFormat(KENYA).format(Math.round(a))}`;
  return `${sign}${Math.round(a * 10) / 10}`.replace(/\.0$/, "");
}

export const kes = (n: number, short = false) => (short ? `KES ${compact(n)}` : `KES ${new Intl.NumberFormat(KENYA, { maximumFractionDigits: 0 }).format(Math.round(n))}`);

/** 0.184 → "18.4%" with one digit, "18%" with none. A tiny negative never shows as "-0%". */
export function percent(n: number, digits = 0): string {
  const f = 10 ** digits;
  const v = Math.round(n * 100 * f) / f;
  return `${(v === 0 ? 0 : v).toFixed(digits)}%`;
}

export function duration(minutes: number): string {
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = minutes / 60;
  if (h < 48) return `${Math.round(h * 10) / 10} h`.replace(".0 h", " h");
  return `${Math.round(h / 24)} days`;
}

/** A value in its unit. `short` abbreviates large numbers for tight spaces such as chart axes. */
export function formatValue(value: number, unit: Unit, short = false): string {
  switch (unit) {
    case "kes": return kes(value, short);
    case "percent": return percent(value, Math.abs(value) < 0.1 ? 1 : 0);
    case "minutes": return duration(value);
    case "days": return `${Math.round(value)} ${Math.round(value) === 1 ? "day" : "days"}`;
    case "ratio": return (Math.round(value * 100) / 100).toString();
    default: return short ? compact(value) : new Intl.NumberFormat(KENYA).format(Math.round(value));
  }
}

/** The change between two periods. A percentage is left out when the earlier value was zero. */
export function deltaOf(current: number, previous: number): Delta {
  const abs = current - previous;
  return { abs, pct: previous === 0 ? null : abs / Math.abs(previous) };
}

/** "+18.4%", "-3%", or "New" when there was nothing before. */
export function deltaLabel(d: Delta): string {
  if (d.pct === null) return d.abs === 0 ? "No change" : "New";
  const v = Math.round(d.pct * 1000) / 10;
  return `${v > 0 ? "+" : ""}${Math.abs(v) >= 10 ? Math.round(v) : v}%`.replace("+0%", "0%");
}

/** How trustworthy a figure is, from the number of listings or events behind it and how widely they spread. */
export function confidenceFrom(sample: number, spread = 0): { level: "high" | "medium" | "low" | "insufficient"; sample: number } {
  if (sample < 5) return { level: "insufficient", sample };
  if (sample < 10) return { level: "low", sample };
  if (sample >= 25 && spread < 0.6) return { level: "high", sample };
  return { level: "medium", sample };
}
