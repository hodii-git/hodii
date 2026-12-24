import { formatValue } from "@/lib/analytics/format";
import type { Unit } from "@/lib/analytics/types";
import "./analytics.css";

/** A row of thin segments that fills up to a value, with a lighter fill up to a projection (closed against projected, replied against received). */
export function SegmentMeter({ done, projected, total, segments = 28, color = "var(--an-3)", projectedColor, label }: {
  done: number; projected?: number; total: number; segments?: number; color?: string; projectedColor?: string; label?: string;
}) {
  const safe = Math.max(1, total);
  const d = Math.min(segments, Math.round((done / safe) * segments));
  const p = Math.min(segments, Math.max(d, Math.round(((projected ?? 0) / safe) * segments)));
  return (
    <div className="an-meter" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label ?? "Progress"}>
      {Array.from({ length: segments }, (_, i) => (
        <i key={i} style={{ background: i < d ? color : i < p ? (projectedColor ?? `color-mix(in oklab, ${color} 32%, transparent)`) : undefined, transitionDelay: `${i * 12}ms` }} />
      ))}
    </div>
  );
}

export type LeaderRow = { key: string; name: string; sub?: string; /** An image address, or leave out to show initials. */ image?: string; value: number; target?: number; tag?: string };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const TONES = ["var(--an-1)", "var(--an-2)", "var(--an-3)", "var(--an-4)", "var(--an-6)"] as const;

/** A ranked list. Each row has a person or listing, the main figure, and a segmented meter against its target. */
export function Leaderboard({ rows, unit = "count", valueLabel, meter = "target", colors = TONES, highlightFirst = true }: {
  rows: LeaderRow[]; unit?: Unit; valueLabel?: (r: LeaderRow) => string; meter?: "target" | "share" | "none"; colors?: readonly string[]; highlightFirst?: boolean;
}) {
  const max = Math.max(1, ...rows.map((r) => r.target ?? r.value));
  return (
    <ol className="grid gap-2.5" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((r, i) => {
        const c = colors[i % colors.length] as string;
        return (
          <li key={r.key} className="rounded-[18px] p-3" style={{ background: highlightFirst && i === 0 ? "var(--an-tint)" : "transparent", animation: `an-rise 0.5s ${i * 70}ms both` }}>
            <div className="an-row" style={{ gridTemplateColumns: "auto 1fr auto" }}>
              {r.image ? <img src={r.image} alt="" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full text-[13px] font-extrabold" style={{ background: `color-mix(in oklab, ${c} 18%, var(--an-card))`, color: c }}>{initials(r.name)}</span>}
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-bold leading-tight">{r.name}{r.tag && <span className="an-chip ml-2 align-middle" style={{ background: "var(--an-4-soft)", color: "var(--an-4)" }}>{r.tag}</span>}</p>
                {r.sub && <p className="an-sub truncate">{r.sub}</p>}
              </div>
              <p className="text-right text-[15px] font-extrabold">{valueLabel ? valueLabel(r) : formatValue(r.value, unit, true)}</p>
            </div>
            {meter !== "none" && <div className="mt-2.5"><SegmentMeter done={r.value} projected={meter === "target" ? (r.target ?? r.value) : r.value} total={meter === "target" ? (r.target ?? r.value) : max} color={c} label={`${r.name} progress`} /></div>}
          </li>
        );
      })}
    </ol>
  );
}
