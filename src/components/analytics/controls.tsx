import type { ReactNode } from "react";
import { CheckCircle2, Info, Lightbulb, TriangleAlert } from "lucide-react";
import "./analytics.css";

/** A short list of choices as one segmented control, for date ranges and views. */
export function RangePicker<T extends string>({ value, onChange, options, label = "Date range" }: { value: T; onChange: (v: T) => void; options: readonly { value: T; label: string }[]; label?: string }) {
  return (
    <div className="an-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

/** An on and off switch with its label. */
export function CompareToggle({ checked, onChange, label = "Compare with the previous period" }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="inline-flex items-center gap-2.5 text-[13px] font-semibold" style={{ color: "var(--an-muted)" }}>
      <span className="relative h-[22px] w-[38px] rounded-full transition-colors" style={{ background: checked ? "var(--an-1)" : "var(--an-line)" }}>
        <i className="absolute top-[3px] size-4 rounded-full bg-white shadow transition-all" style={{ left: checked ? 19 : 3 }} />
      </span>
      {label}
    </button>
  );
}

const TONE = {
  opportunity: { icon: Lightbulb, color: "var(--an-1)", soft: "var(--an-1-soft)" },
  warning: { icon: TriangleAlert, color: "var(--an-7)", soft: "var(--an-4-soft)" },
  good: { icon: CheckCircle2, color: "var(--an-3)", soft: "var(--an-3-soft)" },
  info: { icon: Info, color: "var(--an-8)", soft: "var(--an-tint)" },
} as const;

/** One finding in plain words, with the evidence behind it and one thing to do about it. */
export function InsightCard({ tone = "info", title, children, evidence, action }: { tone?: keyof typeof TONE; title: string; children?: ReactNode; evidence?: string; action?: { label: string; onClick: () => void } }) {
  const t = TONE[tone];
  const Icon = t.icon;
  return (
    <article className="flex gap-3 rounded-[22px] p-4" style={{ background: t.soft }}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: "var(--an-card)", color: t.color }}><Icon size={19} aria-hidden /></span>
      <div className="min-w-0">
        <h4 className="text-[14.5px] font-extrabold leading-snug" style={{ margin: 0 }}>{title}</h4>
        {children && <p className="mt-1 text-[13.5px] leading-snug" style={{ color: "var(--an-muted)" }}>{children}</p>}
        {evidence && <p className="mt-1.5 text-[12px] font-semibold" style={{ color: "var(--an-faint)" }}>{evidence}</p>}
        {action && <button type="button" className="an-btn mt-2.5" style={{ color: t.color }} onClick={action.onClick}>{action.label}</button>}
      </div>
    </article>
  );
}
