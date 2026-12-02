import { BarChart3, Home, KeyRound, ListChecks } from "lucide-react";
import { kes, type AgencyStats, type Split } from "@/lib/agency-stats";

/** A two-part ring: sale in the brand colour, rental in grey, with the number in the middle. Pure SVG, so it costs nothing to load. */
function Donut({ sale, rental, size = 96, label }: { sale: number; rental: number; size?: number; label: string }) {
  const total = sale + rental, r = 15.9155, c = 2 * Math.PI * r;
  const salePart = total ? (sale / total) * c : 0;
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} role="img" aria-label={label} className="shrink-0 -rotate-90">
      <circle cx="20" cy="20" r={r} fill="none" strokeWidth="6" className="stroke-foreground/15" />
      {salePart > 0 && <circle cx="20" cy="20" r={r} fill="none" strokeWidth="6" strokeDasharray={`${salePart} ${c - salePart}`} strokeLinecap="butt" stroke="#fd267a" />}
      {rental > 0 && sale > 0 && <circle cx="20" cy="20" r={r} fill="none" strokeWidth="6" strokeDasharray={`${c - salePart} ${salePart}`} strokeDashoffset={-salePart} stroke="#a1a1aa" />}
      {rental > 0 && sale === 0 && <circle cx="20" cy="20" r={r} fill="none" strokeWidth="6" stroke="#a1a1aa" />}
    </svg>
  );
}

const Legend = ({ colour, name, part }: { colour: string; name: string; part: Split | null }) => !part ? null : (
  <div>
    <p className="flex items-center gap-1.5 text-sm font-bold"><span aria-hidden className="size-2.5 rounded-full" style={{ background: colour }} />{name} <span className="font-semibold text-muted-foreground">{part.share}%</span></p>
    <ul className="mt-1 space-y-0.5 pl-4 text-sm text-muted-foreground">{part.items.map((i) => <li key={i.label}><span className="font-semibold text-foreground">{i.count}</span> {i.label}</li>)}</ul>
  </div>
);

const Card = ({ icon, title, big, small }: { icon: React.ReactNode; title: string; big: string; small?: string | undefined }) => (
  <div className="rounded-2xl border border-border bg-card p-4">
    <p className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">{icon}{title}</p>
    <p className="mt-2 text-2xl font-extrabold tracking-tight">{big}</p>
    {small && <p className="mt-1 text-xs text-muted-foreground">{small}</p>}
  </div>
);

/** Listing statistics on an agency profile. Worked out from the agency's live listings; with none, it says so instead of showing numbers. */
export function AgencyStatsSection({ stats, name }: { stats: AgencyStats; name: string }) {
  return (
    <section aria-labelledby="stats-h" className="mt-10">
      <h2 id="stats-h" className="text-2xl font-extrabold">Listing statistics</h2>
      {stats.total === 0 ? (
        <div className="empty-card mt-4"><p className="flex items-center justify-center gap-2 text-sm font-semibold text-muted-foreground"><BarChart3 className="size-4" aria-hidden />No live listings yet</p><p className="mt-1 text-center text-xs text-muted-foreground">Statistics for {name} appear here as soon as it has listings on Hodii.</p></div>
      ) : (
        <>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{stats.summary}</p>
          <div className="mt-4 grid items-start gap-3 sm:grid-cols-3">
            <Card icon={<ListChecks className="size-4" aria-hidden />} title="Active listings" big={String(stats.total)} small={[stats.sale.count ? `${stats.sale.count} for sale` : "", stats.rent.count ? `${stats.rent.count} to rent` : ""].filter(Boolean).join(" · ")} />
            <Card icon={<Home className="size-4" aria-hidden />} title="Sale prices" big={stats.sale.count && stats.sale.min != null ? kes(stats.sale.min) : "None"} small={stats.sale.count && stats.sale.max != null ? `up to ${kes(stats.sale.max)}` : "No homes for sale"} />
            <Card icon={<KeyRound className="size-4" aria-hidden />} title="Rental prices" big={stats.rent.count && stats.rent.min != null ? kes(stats.rent.min) : "None"} small={stats.rent.count && stats.rent.max != null ? `up to ${kes(stats.rent.max)}` : "Nothing to rent"} />
          </div>
          <ul className="mt-4 grid items-start gap-3 sm:grid-cols-2">
            {stats.groups.map((g) => (
              <li key={g.group} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
                <div className="relative">
                  <Donut sale={g.sale?.count ?? 0} rental={g.rental?.count ?? 0} label={`${g.group}: ${g.sale?.share ?? 0}% for sale, ${g.rental?.share ?? 0}% to rent`} />
                  <span className="pointer-events-none absolute inset-0 grid place-items-center text-lg font-extrabold">{g.total}</span>
                </div>
                <div className="min-w-0 space-y-2">
                  <h3 className="text-base font-extrabold">{g.group}</h3>
                  <Legend colour="#fd267a" name="Sale" part={g.sale} />
                  <Legend colour="#a1a1aa" name="Rental" part={g.rental} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
