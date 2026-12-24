import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { deltaLabel, formatValue } from "@/lib/analytics/format";
import type { Delta, Unit } from "@/lib/analytics/types";
import { areaPath, linear, smoothPath } from "./scales";
import { useCountUp, useUid } from "./hooks";
import { Panel } from "./panel";

/** The change against the previous period. `invert` is for measures where down is good, such as reply time. */
export function DeltaChip({ delta, invert = false, suffix }: { delta: Delta; invert?: boolean; suffix?: string }) {
  const dir = delta.abs === 0 ? "flat" : (delta.abs > 0) !== invert ? "up" : "down";
  const Icon = delta.abs === 0 ? Minus : delta.abs > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className={`an-chip ${dir}`}><Icon size={13} strokeWidth={2.6} aria-hidden />{deltaLabel(delta)}</span>
      {suffix ? <span className="text-[12px] font-semibold" style={{ color: "var(--an-muted)" }}>{suffix}</span> : null}
    </span>
  );
}

/** A small line under a number, to show its shape at a glance. */
export function Sparkline({ values, width = 108, height = 38, color = "var(--an-1)" }: { values: number[]; width?: number; height?: number; color?: string }) {
  const id = useUid("sp");
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const x = linear([0, values.length - 1], [2, width - 2]);
  const y = linear([min, max === min ? min + 1 : max], [height - 4, 4]);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const last = pts[pts.length - 1]!;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden style={{ overflow: "visible" }}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={areaPath(pts, height)} fill={`url(#${id})`} />
      <path d={smoothPath(pts)} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3.4" fill="var(--an-card)" stroke={color} strokeWidth="2.2" />
    </svg>
  );
}

/** A headline number with its change and shape. */
export function StatCard({ label, value, unit = "count", delta, invert, deltaSuffix = "vs last period", spark, icon, color = "var(--an-1)", hint }: {
  label: string; value: number; unit?: Unit; delta?: Delta; invert?: boolean; deltaSuffix?: string; spark?: number[]; icon?: ReactNode; color?: string; hint?: string;
}) {
  const shown = useCountUp(value);
  return (
    <Panel className="an-stat">
      <div className="an-stat-top">
        <div className="min-w-0">
          <p className="an-label flex items-center gap-1.5">{icon}{label}</p>
          <p className="an-big mt-2" aria-label={formatValue(value, unit)}>{formatValue(unit === "count" || unit === "kes" ? Math.round(shown) : shown, unit)}</p>
        </div>
        {spark && <div className="an-stat-spark"><Sparkline values={spark} color={color} /></div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {delta && <DeltaChip delta={delta} invert={invert ?? false} suffix={deltaSuffix} />}
        {hint && <span className="text-[12.5px]" style={{ color: "var(--an-muted)" }}>{hint}</span>}
      </div>
    </Panel>
  );
}
