import { useState } from "react";
import { formatValue, percent } from "@/lib/analytics/format";
import type { BreakdownItem, Unit } from "@/lib/analytics/types";
import { ringAngles, ringPath } from "./scales";
import { useUid } from "./hooks";
import "./analytics.css";

export const PALETTE = ["var(--an-1)", "var(--an-3)", "var(--an-2)", "var(--an-4)", "var(--an-5)", "var(--an-6)", "var(--an-7)", "var(--an-8)"] as const;

/**
 * A ring with a big centre number and a legend that shows each part's share. Hover, tap or focus a row to isolate it.
 * `hatchKey` draws one part with diagonal hatching, for "not yet" or "unknown" parts.
 */
export function Donut({ items, unit = "count", centerValue, centerLabel, size = 190, hatchKey, colors = PALETTE, label = "Breakdown" }: {
  items: BreakdownItem[]; unit?: Unit; centerValue?: string; centerLabel?: string; size?: number; hatchKey?: string; colors?: readonly string[]; label?: string;
}) {
  const uid = useUid("donut");
  const [active, setActive] = useState<string | null>(null);
  const total = items.reduce((a, b) => a + b.value, 0);
  const angles = ringAngles(items.map((i) => i.value), 0.045, 0.025);
  const r = size / 2, thick = size * 0.17, round = 5;
  const color = (i: number) => colors[i % colors.length] as string;
  return (
    <div className="an flex flex-wrap items-center justify-center gap-x-6 gap-y-4" role="group" aria-label={label}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="an-svg" role="img" aria-label={items.map((i) => `${i.label} ${percent(total ? i.value / total : 0)}`).join(", ")}>
          <defs>
            {items.map((it, i) => it.key === hatchKey && (
              <pattern key={it.key} id={`${uid}-${i}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="color-mix(in oklab, currentColor 16%, transparent)" /><line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="2.4" />
              </pattern>
            ))}
          </defs>
          {total === 0 && <circle cx={r} cy={r} r={r - thick / 2} fill="none" stroke="var(--an-line)" strokeWidth={thick} />}
          {items.map((it, i) => {
            const a = angles[i]!;
            if (a.end <= a.start) return null;
            const faded = active && active !== it.key;
            const hatch = it.key === hatchKey;
            return (
              <g key={it.key} style={{ color: color(i), opacity: faded ? 0.28 : 1, transition: "opacity 0.2s", transformOrigin: "50% 50%", animation: `an-fade 0.5s ${i * 70}ms both` }}
                onPointerEnter={() => setActive(it.key)} onPointerLeave={() => setActive(null)} onClick={() => setActive(active === it.key ? null : it.key)}>
                <path d={ringPath(r, r, r - round, r - thick + round, a.start, a.end)} fill={hatch ? `url(#${uid}-${i})` : "currentColor"} stroke={hatch ? "currentColor" : "currentColor"} strokeWidth={round * 2} strokeLinejoin="round" />
              </g>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="an-big" style={{ fontSize: size * 0.27 }}>{centerValue ?? formatValue(total, unit, true)}</p>
            {centerLabel && <p className="an-label" style={{ marginTop: 2 }}>{centerLabel}</p>}
          </div>
        </div>
      </div>
      <ul className="grid min-w-[9rem] flex-1 gap-3" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {items.map((it, i) => (
          <li key={it.key}>
            <button type="button" className="an-row w-full text-left" style={{ gridTemplateColumns: "20px 1fr auto", opacity: active && active !== it.key ? 0.4 : 1, transition: "opacity 0.2s" }}
              onPointerEnter={() => setActive(it.key)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(it.key)} onBlur={() => setActive(null)}>
              <i className="an-dot" style={{ width: 14, height: 14, borderRadius: 5, background: it.key === hatchKey ? `repeating-linear-gradient(45deg, ${color(i)} 0 2px, transparent 2px 4px)` : color(i) }} />
              <span className="min-w-0"><span className="an-label block truncate" style={{ color: "var(--an-muted)" }}>{it.label}</span></span>
              <span className="text-right"><b style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em" }}>{percent(total ? it.value / total : 0)}</b></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
