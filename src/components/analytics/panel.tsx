import type { ReactNode } from "react";
import { MoreHorizontal, SearchX, TriangleAlert } from "lucide-react";
import type { Confidence } from "@/lib/analytics/types";
import "./analytics.css";

const LEVEL = {
  high: { dot: "var(--an-3)", text: "High confidence" },
  medium: { dot: "var(--an-4)", text: "Medium confidence" },
  low: { dot: "var(--an-7)", text: "Low confidence" },
  insufficient: { dot: "var(--an-8)", text: "Not enough data" },
} as const;

/** How sure we are of a figure, and how many listings or events it rests on. */
export function ConfidenceChip({ confidence, noun = "listings" }: { confidence: Confidence; noun?: string }) {
  const l = LEVEL[confidence.level];
  return (
    <span className="inline-flex items-center gap-1.5" title={confidence.note}>
      <i className="an-dot" style={{ background: l.dot }} aria-hidden />
      <span>{l.text}</span>
      <span aria-hidden>·</span>
      <span>{confidence.sample.toLocaleString("en-KE")} {confidence.sample === 1 ? noun.replace(/s$/, "") : noun}</span>
    </span>
  );
}

/** Wrap every analytics page or module in this: it carries the colours, and `theme` forces light or dark when needed. */
export function AnalyticsRoot({ children, theme, className = "", style }: { children: ReactNode; theme?: "light" | "dark" | undefined; className?: string; style?: React.CSSProperties }) {
  return <div className={`an an-root ${theme === "light" ? "an-light" : theme === "dark" ? "an-dark" : ""} ${className}`} style={style}>{children}</div>;
}

export type PanelState = "ready" | "loading" | "empty" | "error";

/** The frame around every chart: title, optional menu, loading and empty states, and the confidence footer. */
export function Panel({
  title, subtitle, action, children, footer, confidence, noun, state = "ready", emptyText = "Nothing to show for this period yet.", errorText = "We could not load this. Try again in a moment.", tint = false, className = "", style, minHeight = 160,
}: {
  title?: string; subtitle?: string; action?: ReactNode | "menu"; children?: ReactNode; footer?: ReactNode; confidence?: Confidence; noun?: string; state?: PanelState;
  emptyText?: string; errorText?: string; tint?: boolean; className?: string; style?: React.CSSProperties; minHeight?: number;
}) {
  return (
    <section className={`an-panel ${tint ? "tint" : ""} ${className}`} style={style} aria-busy={state === "loading"}>
      {(title || action) && (
        <header className="an-panel-head">
          <div className="min-w-0">
            {title && <h3 className="an-title">{title}</h3>}
            {subtitle && <p className="an-sub">{subtitle}</p>}
          </div>
          {action === "menu" ? <button type="button" className="an-icon-btn" aria-label="More options"><MoreHorizontal size={18} /></button> : action}
        </header>
      )}
      {state === "loading" && <div className="an-skel" style={{ minHeight }} role="status" aria-label="Loading" />}
      {state === "empty" && <div className="an-empty" style={{ minHeight }}><SearchX size={22} aria-hidden /><p>{emptyText}</p></div>}
      {state === "error" && <div className="an-empty" style={{ minHeight }} role="alert"><TriangleAlert size={22} aria-hidden /><p>{errorText}</p></div>}
      {state === "ready" && children}
      {state === "ready" && (footer || confidence) && (
        <footer className="an-foot">
          {confidence ? <ConfidenceChip confidence={confidence} {...(noun ? { noun } : {})} /> : <span />}
          {footer}
        </footer>
      )}
    </section>
  );
}
