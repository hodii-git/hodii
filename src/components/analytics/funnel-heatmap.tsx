import { compact, percent } from "@/lib/analytics/format";
import { funnelRows, heatLevel } from "@/lib/analytics/derive";
import type { FunnelStep, MatrixResult } from "@/lib/analytics/types";
import "./analytics.css";

const STEPS = ["var(--an-1)", "var(--an-5)", "var(--an-6)", "var(--an-3)", "var(--an-4)", "var(--an-2)"] as const;

/** Steps from first sight to an outcome. Each has its count and a bar for how far it got; the step that lost the most is tagged. */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const { rows, biggestDrop } = funnelRows(steps);
  return (
    <ol className="grid gap-0" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((r, i) => {
        const c = STEPS[i % STEPS.length] as string;
        return (
          <li key={r.key}>
            {i > 0 && (
              <p className="my-2 flex items-center gap-2 pl-0.5 text-[12px] font-semibold" style={{ color: "var(--an-muted)" }}>
                <span aria-hidden>↓</span>{percent(r.rate)} carried on
                {biggestDrop === i && <span className="an-chip down">Biggest drop</span>}
              </p>
            )}
            <div style={{ animation: `an-rise 0.5s ${i * 80}ms both` }}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[14px] font-bold">{r.label}</span>
                <span className="shrink-0 text-[14px] font-extrabold">{compact(r.value)}<span className="ml-1.5 text-[11.5px] font-semibold" style={{ color: "var(--an-faint)" }}>{i === 0 ? "" : percent(r.overall, r.overall < 0.1 ? 1 : 0)}</span></span>
              </div>
              <div className="mt-1.5 h-[11px] overflow-hidden rounded-full" style={{ background: "var(--an-tint)" }}>
                <div style={{ width: `${Math.max(r.overall * 100, r.value > 0 ? 2.5 : 0)}%`, height: "100%", borderRadius: 999, background: `linear-gradient(90deg, color-mix(in oklab, ${c} 50%, transparent), ${c})`, transition: "width 0.8s cubic-bezier(0.2,0.8,0.2,1)" }} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** A grid of cells whose colour deepens with the value, for activity by day and hour. The busiest cell is outlined. */
export function Heatmap({ matrix, hourLabels = true }: { matrix: MatrixResult; hourLabels?: boolean }) {
  const max = Math.max(0, ...matrix.cells.flat());
  let peak = { r: -1, c: -1 };
  matrix.cells.forEach((row, r) => row.forEach((v, c) => { if (v === max && max > 0 && peak.r < 0) peak = { r, c }; }));
  const cols = matrix.cols.length;
  return (
    <div className="overflow-x-auto pb-1" role="img" aria-label={`Activity by ${matrix.rows.length} rows and ${cols} columns. Busiest: ${peak.r >= 0 ? `${matrix.rows[peak.r]} ${matrix.cols[peak.c]}` : "none"}`}>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `34px repeat(${cols}, minmax(14px, 1fr))`, minWidth: 34 + cols * 17 }}>
        <span />
        {matrix.cols.map((c, i) => <span key={c} className="text-center text-[10.5px] font-semibold" style={{ color: "var(--an-faint)", visibility: hourLabels && i % 3 === 0 ? "visible" : "hidden" }}>{c}</span>)}
        {matrix.rows.map((row, r) => (
          <div key={row} className="contents">
            <span className="self-center text-[11.5px] font-bold" style={{ color: "var(--an-muted)" }}>{row}</span>
            {matrix.cells[r]!.map((v, c) => {
              const l = heatLevel(v, max);
              return <i key={c} title={`${row} ${matrix.cols[c]} · ${v}`} className="block aspect-square rounded-[5px]" style={{ background: v === 0 ? "var(--an-tint)" : `color-mix(in oklab, var(--an-1) ${Math.round(14 + l * 86)}%, var(--an-tint))`, outline: peak.r === r && peak.c === c ? "2px solid var(--an-2)" : undefined, outlineOffset: 1, animation: `an-fade 0.4s ${(r * cols + c) * 4}ms both` }} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[11.5px] font-semibold" style={{ color: "var(--an-faint)" }}>
        <span>Quiet</span><i className="block h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg, var(--an-tint), var(--an-1))" }} /><span>Busy</span>
      </div>
    </div>
  );
}
