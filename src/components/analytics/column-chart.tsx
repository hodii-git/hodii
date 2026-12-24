import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatValue } from "@/lib/analytics/format";
import type { SeriesPoint, Unit } from "@/lib/analytics/types";
import { linear, smoothPath } from "./scales";
import { useUid, useWidth } from "./hooks";
import "./analytics.css";

/** A column with a rounded top and a flat base. */
const column = (x: number, y: number, w: number, base: number, r: number) => {
  const rr = Math.max(0, Math.min(r, w / 2, base - y));
  return `M${x},${base}V${y + rr}A${rr},${rr} 0 0 1 ${x + rr},${y}H${x + w - rr}A${rr},${rr} 0 0 1 ${x + w},${y + rr}V${base}Z`;
};

const moving = (v: number[]) => v.map((_, i) => { const a = v.slice(Math.max(0, i - 1), i + 2); return a.reduce((s, n) => s + n, 0) / a.length; });

/**
 * Soft gradient columns with the selected one in strong colour and a value bubble above it, and an optional dotted trend line.
 * Tap, hover or use the arrow keys to move the highlight. The peak is highlighted until you choose another.
 */
export function ColumnChart({ points, unit = "count", height = 200, trend, label = "Values", bubble }: {
  points: SeriesPoint[]; unit?: Unit; height?: number; /** A dotted line over the columns: "smooth" for a moving average, or your own values (for example the previous period). */ trend?: "smooth" | SeriesPoint[] | undefined; label?: string; bubble?: (p: SeriesPoint, i: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const uid = useUid("col");
  const peak = useMemo(() => points.reduce((best, p, i) => (p.y > (points[best]?.y ?? -Infinity) ? i : best), 0), [points]);
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked !== null && picked < points.length ? picked : peak;
  const n = points.length;
  const pad = { t: 38, r: 4, b: 26, l: 4 };
  const iw = Math.max(1, width - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const base = pad.t + ih;
  const max = Math.max(1, ...points.map((p) => p.y), ...(Array.isArray(trend) ? trend.map((p) => p.y) : []));
  const y = linear([0, max * 1.1], [base, pad.t]);
  const slot = iw / Math.max(1, n);
  const bw = Math.min(40, slot * 0.6);
  const cx = (i: number) => pad.l + slot * (i + 0.5);
  const trendValues = trend === "smooth" ? moving(points.map((p) => p.y)) : Array.isArray(trend) ? trend.map((p) => p.y) : null;
  const trendPath = trendValues ? smoothPath(trendValues.map((v, i) => [cx(i), y(v)] as const)) : "";
  const every = slot < 30 ? Math.ceil(30 / Math.max(1, slot)) : 1;
  const selP = points[sel];
  const text = selP ? (bubble ? bubble(selP, sel) : formatValue(selP.y, unit, true)) : "";
  const bw2 = Math.max(34, text.length * 7.4 + 18);
  const bx = Math.min(Math.max(cx(sel) - bw2 / 2, 2), width - bw2 - 2);

  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - pad.l) / slot)));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") { setPicked(Math.min(n - 1, sel + 1)); e.preventDefault(); }
    if (e.key === "ArrowLeft") { setPicked(Math.max(0, sel - 1)); e.preventDefault(); }
    if (e.key === "Home") { setPicked(0); e.preventDefault(); }
    if (e.key === "End") { setPicked(n - 1); e.preventDefault(); }
  };

  return (
    <div ref={ref} className="an" style={{ width: "100%" }}>
      <svg className="an-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`${label}: ${points.map((p) => `${p.x} ${formatValue(p.y, unit)}`).join(", ")}`} tabIndex={0} onKeyDown={key}
        onPointerMove={(e) => e.pointerType === "mouse" && setPicked(at(e))} onPointerDown={(e) => setPicked(at(e))} onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}>
        <defs>
          <linearGradient id={`${uid}-soft`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--an-1-hi)" stopOpacity="0.62" /><stop offset="1" stopColor="var(--an-1-hi)" stopOpacity="0.05" /></linearGradient>
          <linearGradient id={`${uid}-hi`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--an-1)" /><stop offset="1" stopColor="var(--an-1-hi)" stopOpacity="0.28" /></linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} className="an-grid" x1={pad.l} x2={width - pad.r} y1={pad.t + ih * f} y2={pad.t + ih * f} />)}
        {points.map((p, i) => {
          const top = y(p.y);
          return (
            <g key={p.x + i}>
              <path className="an-bar an-bar-in" style={{ animationDelay: `${i * 35}ms` }} d={column(cx(i) - bw / 2, top, bw, base, 11)} fill={`url(#${uid}-${i === sel ? "hi" : "soft"})`} />
              {i % every === 0 && <text x={cx(i)} y={height - 7} textAnchor="middle" style={i === sel ? { fill: "var(--an-ink)", fontWeight: 700 } : undefined}>{p.x}</text>}
            </g>
          );
        })}
        {trendPath && <path d={trendPath} fill="none" stroke="var(--an-2)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 6" />}
        {selP && (
          <g className="an-pop" style={{ animation: "an-fade 0.25s both" }}>
            <rect x={bx} y={Math.max(2, y(selP.y) - 36)} width={bw2} height={26} rx={13} fill="var(--an-1)" />
            <path d={`M${cx(sel) - 5},${Math.max(2, y(selP.y) - 36) + 25}l5,6l5,-6z`} fill="var(--an-1)" />
            <text x={bx + bw2 / 2} y={Math.max(2, y(selP.y) - 36) + 17.5} textAnchor="middle" style={{ fill: "#fff", fontSize: 12, fontWeight: 800 }}>{text}</text>
          </g>
        )}
      </svg>
    </div>
  );
}
