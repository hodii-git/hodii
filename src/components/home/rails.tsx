import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, MapPin, Star } from "lucide-react";
import { PropertyCard } from "@/components/property/property-card";
import type { AgencyTile, AreaTile, ListingRail, Rail, SeeAll } from "@/lib/feed/types";
import { compactCount } from "@/lib/format-count";

/** "See all" goes to a search, to the shelf's own page, or to the agents and neighbourhoods directories. */
function SeeAllLink({ to, label }: { to: SeeAll; label: string }) {
  const cls = "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold text-foreground transition hover:bg-foreground/[0.06]";
  const body = <>See all<ArrowRight className="size-4" aria-hidden /><span className="sr-only"> {label}</span></>;
  if (to.to === "search") return <Link to="/" search={to.search} className={cls}>{body}</Link>;
  if (to.to === "collection") return <Link to="/collections/$id" params={{ id: to.id }} className={cls}>{body}</Link>;
  if (to.to === "agencies") return <Link to="/agencies" className={cls}>{body}</Link>;
  return <Link to="/neighbourhoods" className={cls}>{body}</Link>;
}

/** A shelf: title and "See all" above, a row of cards that scrolls sideways and snaps, with arrows on a computer. */
export function Shelf({ id, title, subtitle, seeAll, children }: { id: string; title: string; subtitle?: string | undefined; seeAll: SeeAll; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const measure = () => { const el = row.current; if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 }); };
  useEffect(() => { measure(); const el = row.current; if (!el) return; const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect(); }, []);
  const go = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * Math.round((row.current.clientWidth || 600) * 0.85), behavior: "smooth" });
  return (
    <section aria-labelledby={`shelf-${id}`} className="group/shelf relative">
      <div className="mb-3 flex items-end justify-between gap-3 px-4 md:px-0">
        <div className="min-w-0">
          <h2 id={`shelf-${id}`} className="truncate text-lg font-bold leading-tight sm:text-xl">{title}</h2>
          {subtitle && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden items-center gap-1.5 md:flex" aria-hidden>
            <button type="button" tabIndex={-1} onClick={() => go(-1)} disabled={edge.start} className="grid size-8 place-items-center rounded-full border border-border bg-card text-foreground shadow-sm transition enabled:hover:scale-105 disabled:opacity-30"><ChevronLeft className="size-4" /></button>
            <button type="button" tabIndex={-1} onClick={() => go(1)} disabled={edge.end} className="grid size-8 place-items-center rounded-full border border-border bg-card text-foreground shadow-sm transition enabled:hover:scale-105 disabled:opacity-30"><ChevronRight className="size-4" /></button>
          </div>
          <SeeAllLink to={seeAll} label={title} />
        </div>
      </div>
      <ul ref={row} onScroll={measure} className="-mb-2 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 [scrollbar-width:none] md:scroll-px-0 md:px-0 [&::-webkit-scrollbar]:hidden">{children}</ul>
    </section>
  );
}

const ITEM = "snap-start shrink-0";

function ListingShelf({ rail }: { rail: ListingRail }) {
  return (
    <Shelf id={rail.id} title={rail.title} subtitle={rail.subtitle} seeAll={rail.seeAll}>
      {rail.items.map((c, i) => (
        <li key={c.id} className={`${ITEM} card-cq w-[64vw] max-w-[16.5rem] sm:w-[15rem] lg:w-[14.25rem]`}>
          <PropertyCard p={c} priority={i < 2} />
          {rail.reasons?.[c.id] && <p className="mt-1.5 line-clamp-2 px-1 text-xs leading-snug text-muted-foreground">{rail.reasons[c.id]}</p>}
        </li>
      ))}
    </Shelf>
  );
}

function AgencyCard({ a }: { a: AgencyTile }) {
  return (
    <li className={`${ITEM} w-[72vw] max-w-[17rem] sm:w-[16rem]`}>
      <Link to="/agency/$slug" params={{ slug: a.slug }} className="surface flex h-full flex-col gap-3 rounded-3xl p-4 transition hover:-translate-y-0.5">
        <div className="flex items-center gap-3">
          {a.logo ? <img src={a.logo} alt="" loading="lazy" className="size-12 shrink-0 rounded-full border border-border bg-white object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--brand-gradient)] text-lg font-bold text-white">{a.name.charAt(0).toUpperCase()}</span>}
          <div className="min-w-0">
            <p className="flex items-center gap-1 font-bold leading-tight"><span className="truncate">{a.name}</span>{a.verified && <BadgeCheck className="size-4 shrink-0 text-primary" aria-label="Verified" />}</p>
            {a.rating ? <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"><Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />{a.rating.avg.toFixed(1)} <span>({a.rating.count})</span></p> : <p className="mt-0.5 text-sm text-muted-foreground">New on Hodii</p>}
          </div>
        </div>
        {a.tagline && <p className="line-clamp-2 text-sm text-muted-foreground">{a.tagline}</p>}
        <p className="mt-auto flex items-center gap-1.5 text-sm font-semibold"><span>{compactCount(a.listings)} listings</span>{a.area && <><span className="text-muted-foreground" aria-hidden>·</span><span className="flex min-w-0 items-center gap-1 text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{a.area}</span></span></>}</p>
      </Link>
    </li>
  );
}

function AreaCard({ a }: { a: AreaTile }) {
  return (
    <li className={`${ITEM} w-[56vw] max-w-[14rem] sm:w-[13rem]`}>
      <Link to="/neighbourhoods/$county/$area" params={{ county: a.countySlug, area: a.areaSlug }} className="surface flex h-full min-h-[8.5rem] flex-col justify-between gap-3 rounded-3xl p-4 transition hover:-translate-y-0.5">
        <div className="min-w-0"><p className="truncate text-base font-bold leading-tight">{a.name}</p><p className="mt-0.5 truncate text-sm text-muted-foreground">{a.county}</p></div>
        <div className="flex items-end justify-between gap-2 text-sm">
          {a.rating !== null ? <span className="inline-flex items-center gap-1 font-semibold"><Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />{a.rating.toFixed(1)}<span className="font-normal text-muted-foreground">({a.reviews})</span></span> : <span className="text-muted-foreground">Be the first to rate</span>}
          <span className="text-muted-foreground">{compactCount(a.listings)} homes</span>
        </div>
      </Link>
    </li>
  );
}

export function RailView({ rail }: { rail: Rail }) {
  if (rail.kind === "listings") return <ListingShelf rail={rail} />;
  if (rail.kind === "agencies") return <Shelf id={rail.id} title={rail.title} subtitle={rail.subtitle} seeAll={rail.seeAll}>{rail.items.map((a) => <AgencyCard key={a.slug} a={a} />)}</Shelf>;
  return <Shelf id={rail.id} title={rail.title} subtitle={rail.subtitle} seeAll={rail.seeAll}>{rail.items.map((a) => <AreaCard key={a.key} a={a} />)}</Shelf>;
}

export function RailSkeleton() {
  return (
    <div aria-hidden className="px-4 md:px-0">
      <div className="mb-3 h-6 w-48 skeleton !rounded-lg" />
      <div className="flex gap-3 overflow-hidden">{Array.from({ length: 5 }, (_, i) => <div key={i} className="w-[64vw] max-w-[16.5rem] shrink-0 sm:w-[15rem] lg:w-[14.25rem]"><div className="skeleton aspect-[4/3] !rounded-2xl" /><div className="mt-2 h-4 w-24 skeleton !rounded-md" /><div className="mt-1.5 h-3 w-40 skeleton !rounded-md" /></div>)}</div>
    </div>
  );
}
