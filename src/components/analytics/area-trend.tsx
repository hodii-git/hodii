import { useMemo, useState, type PointerEvent } from "react";
import { formatValue } from "@/lib/analytics/format";
import type { Series, Unit } from "@/lib/analytics/types";
import { areaPath, bandPath, linear, niceDomain, niceTicks, smoothPath } from "./scales";
import { useUid, useWidth } from "./hooks";
import "./analytics.css";

/**
 * A line over time with an optional typical-range band (25th to 75th percentile) drawn as soft colour or as hatching,
 * a dotted comparison line, and a crosshair with a value bubble. The last point is selected until you touch the chart.
 */
export function AreaTrend({ series, compare, unit = "kes", height = 220, hatched = false, showBand = true, label = "Trend" }: {
  series: Series; compare?: Series; unit?: Unit; height?: number; hatched?: boolean; showBand?: boolean; label?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const uid = useUid("area");
  const pts = series.points;
  const n = pts.length;
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked !== null && picked < n ? picked : n - 1;
  const pad = { t: 38, r: 16, b: 26, l: 46 };
  const iw = Math.max(1, width - pad.l - pad.r);
  const base = height - pad.b;
  const hasBand = showBand && pts.some((p) => p.band);
  const values = useMemo(() => [...pts.map((p) => p.y), ...pts.flatMap((p) => (p.band ? [p.band[0], p.band[1]] : [])), ...(compare?.points.map((p) => p.y) ?? [])], [pts, compare]);
  const [lo, hi] = niceDomain(Math.min(...values), Math.max(...values), 3);
  const y = linear([lo, hi], [base, pad.t]);
  const x = linear([0, Math.max(1, n - 1)], [pad.l, pad.l + iw]);
  const line = pts.map((p, i) => [x(i), y(p.y)] as const);
  const upper = pts.map((p, i) => [x(i), y(p.band?.[1] ?? p.y)] as const);
  const lower = pts.map((p, i) => [x(i), y(p.band?.[0] ?? p.y)] as const);
  const cmp = compare ? compare.points.map((p, i) => [x(i), y(p.y)] as const) : null;
  const ticks = niceTicks(lo, hi, 3);
  const xEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));
  const s = pts[sel];
  const tip = s ? `${formatValue(s.y, unit, true)}` : "";
  const tw = Math.max(48, tip.length * 7.6 + 20);
  const tx = s ? Math.min(Math.max(x(sel) - tw / 2, 2), width - tw - 2) : 0;

  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - pad.l) / iw) * (n - 1))));
  };

  return (
    <div ref={ref} className="an" style={{ width: "100%" }}>
      <svg className="an-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: from ${pts[0] ? formatValue(pts[0].y, unit) : ""} to ${pts[n - 1] ? formatValue(pts[n - 1]!.y, unit) : ""}`}
        onPointerMove={(e) => e.pointerType === "mouse" && setPicked(at(e))} onPointerDown={(e) => setPicked(at(e))} onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}>
        <defs>
          <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--an-2)" stopOpacity="0.30" /><stop offset="1" stopColor="var(--an-2)" stopOpacity="0" /></linearGradient>
          <linearGradient id={`${uid}-line`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--an-2)" /><stop offset="1" stopColor="var(--an-6)" /></linearGradient>
          <pattern id={`${uid}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="var(--an-hatch)" strokeWidth="2.2" /></pattern>
          <linearGradient id={`${uid}-bandfade`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--an-2)" stopOpacity="0.9" /><stop offset="1" stopColor="var(--an-6)" stopOpacity="0.9" /></linearGradient>
          <mask id={`${uid}-mask`}><rect x="0" y="0" width={width} height={height} fill="#fff" /></mask>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line className="an-grid" x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end">{formatValue(t, unit, true).replace("KES ", "")}</text>
          </g>
        ))}
        {hasBand ? (
          <g style={{ animation: "an-fade 0.6s both" }}>
            <path d={bandPath(upper, lower)} fill={hatched ? `url(#${uid}-hatch)` : `url(#${uid}-bandfade)`} opacity={hatched ? 1 : 0.18} />
            <path d={smoothPath(upper)} fill="none" stroke="var(--an-hatch)" strokeWidth="1.4" strokeDasharray="2 4" />
            <path d={smoothPath(lower)} fill="none" stroke="var(--an-hatch)" strokeWidth="1.4" strokeDasharray="2 4" />
          </g>
        ) : <path d={areaPath(line, base)} fill={`url(#${uid}-fill)`} style={{ animation: "an-fade 0.6s both" }} />}
        {cmp && <path d={smoothPath(cmp)} fill="none" stroke="var(--an-faint)" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />}
        <path d={smoothPath(line)} fill="none" stroke={`url(#${uid}-line)`} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" style={{ animation: "an-draw 1s cubic-bezier(0.2,0.8,0.2,1) both", ["--len" as string]: 1 }} />
        {pts.map((p, i) => i % xEvery === 0 && <text key={p.x + i} x={x(i)} y={height - 7} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{p.x}</text>)}
        {s && (
          <g>
            <line x1={x(sel)} x2={x(sel)} y1={pad.t - 4} y2={base} stroke="var(--an-ink)" strokeWidth="1.4" strokeDasharray="3 4" opacity="0.55" />
            <circle cx={x(sel)} cy={y(s.y)} r="6.5" fill="var(--an-card)" stroke="var(--an-ink)" strokeWidth="2.6" />
            <g className="an-pop">
              <rect x={tx} y={pad.t - 36} width={tw} height={26} rx={13} fill="var(--an-ink)" />
              <text x={tx + tw / 2} y={pad.t - 18.5} textAnchor="middle" style={{ fill: "var(--an-card)", fontSize: 12, fontWeight: 800 }}>{tip}</text>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
