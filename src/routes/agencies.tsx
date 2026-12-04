import { compactCount } from "@/lib/format-count";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { COUNTY_OPTIONS, toOptions } from "@/lib/pick-options";
import { Pick } from "@/components/ui/pick";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AGENCY_DEFAULT_PAGE_SIZE, AGENCY_GRID_GAP_REM, agencyColumns, agencyGridColumns, agencyPageSize } from "@/lib/agency-grid";
import { FiltersIcon } from "@/components/ui/filters-icon";
import { BadgeCheck, MapPin, Search, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceButton } from "@/components/property/voice-button";
import { POPUP_CARD, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Stars } from "@/components/agency/stars";
import { SearchCard as AgencySearch } from "@/components/ui/search-card";
import { Pager } from "@/components/property/results";
import { agencyDirectoryQuery } from "@/lib/properties.functions";
import { COUNTY_LIST } from "@/lib/mongodb/kenya";
import { AGENCY_KINDS } from "@/lib/mongodb/taxonomy";
import { absUrl } from "@/lib/site";

type Search = { q?: string | undefined; county?: number | undefined; kind?: string | undefined; verified?: boolean | undefined; sort?: "rating" | "listings" | "newest" | "name" | undefined; page?: number | undefined };
const SORTS = [["rating", "Best rated"], ["listings", "Most listings"], ["newest", "Newest"], ["name", "A to Z"]] as const;
const toParams = (s: Search) => ({ ...(s.q ? { q: s.q } : {}), ...(s.county ? { countyCode: s.county } : {}), ...(s.kind ? { kind: s.kind } : {}), ...(s.verified ? { verifiedOnly: true } : {}), sort: s.sort ?? "rating", page: s.page ?? 1 });

export const Route = createFileRoute("/agencies")({
  validateSearch: (s): Search => {
    const n = (v: unknown) => { const x = Number(v); return Number.isInteger(x) && x > 0 ? x : undefined; };
    return {
      ...(typeof s["q"] === "string" && s["q"].trim() ? { q: s["q"].trim().slice(0, 80) } : {}), ...(n(s["county"]) && n(s["county"])! <= 47 ? { county: n(s["county"])! } : {}),
      ...(typeof s["kind"] === "string" && AGENCY_KINDS.some((k) => k.key === s["kind"]) ? { kind: s["kind"] } : {}), ...(s["verified"] === true || s["verified"] === "true" || s["verified"] === "1" ? { verified: true } : {}),
      ...(SORTS.some(([k]) => k === s["sort"]) ? { sort: s["sort"] as NonNullable<Search["sort"]> } : {}), ...(n(s["page"]) && n(s["page"])! > 1 ? { page: n(s["page"])! } : {}),
    };
  },
  // Changing a filter or the search only swaps the results: the page stays put (no skeleton, no jump) until the new ones arrive.
  pendingMs: 600_000,
  loaderDeps: ({ search }) => ({ search }),
  // The server cannot know the screen, so it renders for a wide one; the page then measures its grid and asks again only if the page size differs.
  loader: ({ deps, context }) => context.queryClient.ensureQueryData(agencyDirectoryQuery({ ...toParams(deps.search), pageSize: AGENCY_DEFAULT_PAGE_SIZE })),
  head: () => ({ meta: [{ title: "Estate agents and property developers in Kenya — Hodii" }, { name: "description", content: "Find verified estate agencies, developers and property managers in Kenya. Read reviews and browse their listings." }], links: [{ rel: "canonical", href: absUrl("/agencies") }] }),
  component: Directory,
});

/** How many columns the grid has right now, measured from its own width so the page size can fill whole rows. null until measured. */
function useGridColumns(ref: RefObject<HTMLElement | null>) {
  const [cols, setCols] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCols(agencyColumns(el.clientWidth, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return cols;
}

function Directory() {
  const loaded = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/agencies" });
  const gridRef = useRef<HTMLDivElement>(null);
  const cols = useGridColumns(gridRef);
  const pageSize = cols ? agencyPageSize(cols) : AGENCY_DEFAULT_PAGE_SIZE;
  // Same key as the loader's while the size is the default, so nothing is fetched twice; a different size swaps in once it arrives.
  const { data: fetched } = useQuery({ ...agencyDirectoryQuery({ ...toParams(search), pageSize }), placeholderData: keepPreviousData });
  const data = fetched ?? loaded;
  const set = (next: Partial<Search>) => navigate({ search: { ...search, ...next, page: next.page } as Search, resetScroll: false, replace: true });
  return (
    <main className="mx-auto max-w-[112rem] px-4 pt-36 pb-24">
      <h1 className="text-2xl font-extrabold md:text-3xl">Agents and developers</h1>
      <p className="mt-2 text-muted-foreground">Find who you are dealing with before you get in touch.</p>
      <AgencySearch q={search.q ?? ""} onQ={(q) => set({ q: q || undefined })} active={[search.county, search.kind, search.verified, search.sort && search.sort !== "rating"].filter(Boolean).length} onClear={() => navigate({ search: {} as never, resetScroll: false, replace: true })} more={<>
        <Pick label="Sort by" value={search.sort ?? "rating"} onChange={(v) => set({ sort: v as Search["sort"] })} options={SORTS.map(([k, l]) => ({ value: k, label: l }))} />
        <button type="button" aria-pressed={!!search.verified} onClick={() => set({ verified: search.verified ? undefined : true })} className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold ${search.verified ? "bg-foreground text-background" : "bg-card shadow-[var(--btn-shadow)]"}`}><BadgeCheck className="size-4" aria-hidden />Verified only</button>
      </>}>
        <div className="w-44 shrink-0 sm:w-52"><Pick label="County" clearLabel="All counties" value={search.county ? String(search.county) : ""} onChange={(v) => set({ county: v ? Number(v) : undefined })} options={COUNTY_OPTIONS} searchable /></div>
        <div className="w-44 shrink-0 sm:w-52"><Pick label="Type" clearLabel="All types" value={search.kind ?? ""} onChange={(v) => set({ kind: v || undefined })} options={toOptions(AGENCY_KINDS)} /></div>
      </AgencySearch>
      <p className="mt-6 text-sm font-semibold text-muted-foreground" aria-live="polite">{compactCount(data.total)} {data.total === 1 ? "agency" : "agencies"}</p>
      <div ref={gridRef}>
      {data.items.length === 0 ? <p className="mt-6 rounded-2xl bg-[var(--surface)] p-10 text-center text-muted-foreground">No agencies match. Try a different county or clear the filters.</p> : (
        <ul className="mt-4 grid" style={{ gridTemplateColumns: agencyGridColumns, gap: `${AGENCY_GRID_GAP_REM}rem` }}>
          {data.items.map((a) => (
            <li key={a.slug} className="min-w-0">
              <Link to="/agency/$slug" params={{ slug: a.slug }} className="agent-card flex h-full gap-4 rounded-2xl bg-card p-4">
                {a.logo ? <img src={a.logo} alt="" width={64} height={64} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl bg-white object-contain p-1" /> : <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-muted text-2xl font-extrabold">{a.name[0]}</span>}
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-extrabold"><span className="truncate">{a.name}</span>{a.verified && <BadgeCheck className="size-4 shrink-0 text-primary" aria-label="Verified" />}</span>
                  {a.tagline && <span className="line-clamp-1 block text-xs text-muted-foreground">{a.tagline}</span>}
                  <span className="mt-1 flex items-center gap-2 text-xs">{a.rating ? <><Stars value={a.rating.avg} size={14} /><span className="font-bold">{a.rating.avg.toFixed(1)}</span><span className="text-muted-foreground">({a.rating.count})</span></> : <span className="text-muted-foreground">No reviews yet</span>}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">{(a.area || a.countyCode) && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{a.area ?? COUNTY_LIST.find((c) => c.code === a.countyCode)?.name}</span>}<span>{compactCount(a.listings)} {a.listings === 1 ? "listing" : "listings"}</span></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </div>
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => { set({ page: page > 1 ? page : undefined }); window.scrollTo({ top: 0 }); }} />
    </main>
  );
}
