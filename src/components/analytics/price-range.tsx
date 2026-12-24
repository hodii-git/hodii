import { formatValue } from "@/lib/analytics/format";
import { pricePosition } from "@/lib/analytics/derive";
import type { Bin, Quantiles, Unit } from "@/lib/analytics/types";
import { linear, niceTicks } from "./scales";
import { useUid, useWidth } from "./hooks";
import "./analytics.css";

const ZONE = { below: "var(--an-4)", typical: "var(--an-3)", above: "var(--an-2)" } as const;

/**
 * The typical price of comparable listings as a band (10th to 90th percentile light, 25th to 75th strong, the middle marked),
 * with a pin for the listing being looked at and plain words for where it sits.
 */
export function RangeBand({ quantiles, value, unit = "kes", label = "This listing", compact = false }: { quantiles: Quantiles; value?: number; unit?: Unit; label?: string; compact?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const uid = useUid("rb");
  const q = quantiles;
  const pad = (q.p90 - q.p10) * 0.28 || q.median * 0.2 || 1;
  const lo = Math.min(q.p10 - pad, (value ?? Infinity) - pad * 0.6);
  const hi = Math.max(q.p90 + pad, (value ?? -Infinity) + pad * 0.6);
  const m = { l: 14, r: 14 };
  const x = linear([lo, hi], [m.l, Math.max(m.l + 1, width - m.r)]);
  const pos = value !== undefined ? pricePosition(value, q) : null;
  const zoneColor = pos ? ZONE[pos.zone] : "var(--an-1)";
  const trackY = 62, trackH = 16;
  const txt = value !== undefined ? formatValue(value, unit, true) : "";
  const tw = Math.max(70, (label.length + txt.length) * 6.4 + 26);
  const px = value !== undefined ? Math.min(Math.max(x(value), m.l + tw / 2), width - m.r - tw / 2) : 0;
  const h = compact ? 108 : 128;
  return (
    <div ref={ref} className="an" style={{ width: "100%" }}>
      <svg className="an-svg" width={width} height={h} viewBox={`0 0 ${width} ${h}`} role="img" aria-label={`Typical range ${formatValue(q.p25, unit)} to ${formatValue(q.p75, unit)}, middle ${formatValue(q.median, unit)}${pos && value !== undefined ? `. ${label} ${formatValue(value, unit)}: ${pos.label}` : ""}`}>
        <defs><linearGradient id={`${uid}-core`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--an-1-hi)" /><stop offset="1" stopColor="var(--an-1)" /></linearGradient></defs>
        <rect x={x(q.p10)} y={trackY} width={Math.max(2, x(q.p90) - x(q.p10))} height={trackH} rx={trackH / 2} fill="var(--an-1-soft)" />
        <rect x={x(q.p25)} y={trackY} width={Math.max(2, x(q.p75) - x(q.p25))} height={trackH} rx={trackH / 2} fill={`url(#${uid}-core)`} style={{ transformOrigin: `${x(q.p25)}px 0`, animation: "an-fade 0.6s both" }} />
        <rect x={x(q.median) - 1.75} y={trackY - 4} width={3.5} height={trackH + 8} rx={1.75} fill="var(--an-card)" stroke="var(--an-ink)" strokeWidth="1.4" />
        {[[q.p25, "25%"], [q.median, "middle"], [q.p75, "75%"]].map(([v, t], i) => (
          <g key={t as string}><text x={x(v as number)} y={trackY + trackH + 22} textAnchor={i === 0 ? "middle" : i === 2 ? "middle" : "middle"}>{formatValue(v as number, unit, true).replace("KES ", "")}</text></g>
        ))}
        {value !== undefined && (
          <g style={{ animation: "an-fade 0.5s 0.2s both" }}>
            <line x1={x(value)} x2={x(value)} y1={trackY - 12} y2={trackY + trackH + 3} stroke={zoneColor} strokeWidth="2.2" strokeDasharray="2.5 3" />
            <circle cx={x(value)} cy={trackY + trackH / 2} r="8.5" fill="var(--an-card)" stroke={zoneColor} strokeWidth="3.2" />
            <g className="an-pop">
              <rect x={px - tw / 2} y={trackY - 44} width={tw} height={26} rx={13} fill="var(--an-ink)" />
              <text x={px} y={trackY - 26.5} textAnchor="middle" style={{ fill: "var(--an-card)", fontSize: 11.5, fontWeight: 800 }}>{label} · {txt}</text>
              <path d={`M${Math.min(Math.max(x(value), px - tw / 2 + 12), px + tw / 2 - 12) - 5},${trackY - 19}l5,6l5,-6z`} fill="var(--an-ink)" />
            </g>
          </g>
        )}
      </svg>
      {pos && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
          <span className="an-chip" style={{ background: `color-mix(in oklab, ${zoneColor} 16%, var(--an-card))`, color: zoneColor }}>{pos.label}</span>
          <span style={{ color: "var(--an-muted)" }}>{pos.detail}</span>
        </p>
      )}
    </div>
  );
}

/** A histogram of comparable prices, with the typical range shaded, the middle marked and a pin for one listing. */
export function Distribution({ bins, quantiles, value, unit = "kes", height = 170, label = "This listing" }: { bins: Bin[]; quantiles: Quantiles; value?: number; unit?: Unit; height?: number; label?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const uid = useUid("dist");
  if (bins.length === 0) return <div ref={ref} />;
  const pad = { t: 34, r: 10, b: 24, l: 10 };
  const lo = bins[0]!.from, hi = bins[bins.length - 1]!.to;
  const x = linear([lo, hi], [pad.l, Math.max(pad.l + 1, width - pad.r)]);
  const base = height - pad.b;
  const maxC = Math.max(1, ...bins.map((b) => b.count));
  const y = linear([0, maxC * 1.08], [base, pad.t]);
  const bw = Math.max(2, (x(hi) - x(lo)) / bins.length - 3);
  const inBin = (b: Bin) => value !== undefined && value >= b.from && (value < b.to || b === bins[bins.length - 1]);
  const ticks = niceTicks(lo, hi, 3);
  const vx = value !== undefined ? Math.min(Math.max(x(value), pad.l), width - pad.r) : 0;
  const txt = value !== undefined ? `${label} · ${formatValue(value, unit, true)}` : "";
  const tw = Math.max(80, txt.length * 6.4 + 22);
  return (
    <div ref={ref} className="an" style={{ width: "100%" }}>
      <svg className="an-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Spread of prices. Typical range ${formatValue(quantiles.p25, unit)} to ${formatValue(quantiles.p75, unit)}`}>
        <defs>
          <linearGradient id={`${uid}-bar`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--an-1-hi)" stopOpacity="0.85" /><stop offset="1" stopColor="var(--an-1-hi)" stopOpacity="0.15" /></linearGradient>
          <linearGradient id={`${uid}-on`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--an-2)" /><stop offset="1" stopColor="var(--an-2-hi)" stopOpacity="0.4" /></linearGradient>
        </defs>
        <rect x={x(quantiles.p25)} y={pad.t - 6} width={Math.max(2, x(quantiles.p75) - x(quantiles.p25))} height={base - pad.t + 6} rx={12} fill="var(--an-1-soft)" opacity="0.7" />
        {bins.map((b, i) => <rect key={i} className="an-bar an-bar-in" style={{ animationDelay: `${i * 30}ms` }} x={x(b.from) + 1.5} y={y(b.count)} width={bw} height={Math.max(0, base - y(b.count))} rx={Math.min(7, bw / 2)} fill={`url(#${uid}-${inBin(b) ? "on" : "bar"})`} />)}
        <line x1={x(quantiles.median)} x2={x(quantiles.median)} y1={pad.t - 6} y2={base} stroke="var(--an-ink)" strokeWidth="1.6" strokeDasharray="3 4" opacity="0.6" />
        {ticks.map((t) => <text key={t} x={x(t)} y={height - 6} textAnchor="middle">{formatValue(t, unit, true).replace("KES ", "")}</text>)}
        {value !== undefined && (
          <g className="an-pop">
            <rect x={Math.min(Math.max(vx - tw / 2, 2), width - tw - 2)} y={2} width={tw} height={26} rx={13} fill="var(--an-ink)" />
            <text x={Math.min(Math.max(vx - tw / 2, 2), width - tw - 2) + tw / 2} y={19.5} textAnchor="middle" style={{ fill: "var(--an-card)", fontSize: 11.5, fontWeight: 800 }}>{txt}</text>
            <line x1={vx} x2={vx} y1={30} y2={base} stroke="var(--an-2)" strokeWidth="2" strokeDasharray="2.5 3" />
          </g>
        )}
      </svg>
    </div>
  );
}
