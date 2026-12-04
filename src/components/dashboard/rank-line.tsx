import type { RankInfo } from "@/lib/promotions";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

/** Under a listing in the dashboard: where its level comes from (boost, or the package with its id and details) and until when. Nothing for Basic. */
export function RankLine({ rank }: { rank: RankInfo }) {
  if (rank.level === "none") return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
      {rank.boost && <p>Boost ({rank.boost.level === "gold" ? "Gold" : "Silver"}) until {day(rank.boost.until)}{rank.boost.free ? " · free from Hodii" : ""}</p>}
      {rank.package && (
        <p>
          {rank.package.level === "gold" ? "Gold" : "Silver"} package {rank.package.id ? `#${rank.package.id.slice(0, 8)}` : "(older package)"} until {day(rank.package.until)}
          {rank.package.meta ? ` · ${rank.package.meta.used} of ${rank.package.meta.slots} slots used · ${rank.package.meta.source === "handover" ? "free with your new agency" : "bought"}` : ""}
        </p>
      )}
    </div>
  );
}
