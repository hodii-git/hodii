import { Gem } from "lucide-react";

/** Shown with a listing's level in words (on the listing page and in the dashboard). Basic listings have none, so a badge always means someone paid and the site says so. */
export function TierBadge({ tier }: { tier: "silver" | "gold" }) {
  return (
    <span className={`metal ${tier === "gold" ? "metal-gold" : "metal-silver"} inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold`}>
      <Gem className="h-3 w-3" aria-hidden />{tier === "gold" ? "Gold" : "Silver"}
    </span>
  );
}
