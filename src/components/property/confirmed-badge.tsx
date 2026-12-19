import { CheckCircle2, Clock } from "lucide-react";
import { freshness } from "@/lib/freshness";

/**
 * "Confirmed available 2 days ago": when the agency last confirmed the listing is still on the market.
 * On cards only recent confirmations are shown, in short form. On the listing page every date is shown, and an old one is muted.
 */
export function ConfirmedBadge({ at, variant = "card", className = "" }: { at: string | null | undefined; variant?: "card" | "detail" | "pill"; className?: string }) {
  const f = freshness(at);
  if (f.tier === "unknown") return null;
  if (variant === "card" && f.tier === "stale") return null;
  const tone = f.tier === "fresh" ? "text-emerald-700 dark:text-emerald-400" : f.tier === "recent" ? "text-muted-foreground" : "text-muted-foreground/80";
  const Icon = f.tier === "fresh" ? CheckCircle2 : Clock;
  const base = variant === "pill" ? "rounded-full bg-muted px-3 py-1 text-xs font-bold" : variant === "detail" ? "text-sm font-semibold" : "text-[0.68rem] font-semibold leading-none sm:text-xs";
  return (
    <span suppressHydrationWarning title="The agency last confirmed this listing is still available" className={`inline-flex items-center gap-1 ${base} ${tone} ${className}`}>
      <Icon className="size-3 shrink-0" aria-hidden />
      {variant === "card" ? f.short : f.label}
    </span>
  );
}
