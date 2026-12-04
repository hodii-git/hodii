import { compactCount } from "@/lib/format-count";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SearchCard } from "@/components/ui/search-card";
import { Check } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MapPin } from "lucide-react";
import { Stars } from "@/components/agency/stars";
import { Pick } from "@/components/ui/pick";
import { Pager } from "@/components/property/results";
import { COUNTY_OPTIONS } from "@/lib/pick-options";
import { ASPECTS, ASPECT_KEYS, aspectLabel, type AspectKey } from "@/lib/neighbourhood";
import { neighbourhoodsQuery } from "@/lib/neighbourhoods.functions";

type Sort = "rating" | "reviews" | "listings" | "name";
type Search = { q?: string | undefined; county?: number | undefined; sort?: Sort | undefined; min?: number | undefined; aspect?: AspectKey | undefined; amin?: number | undefined; page?: number | undefined };
const SORTS: [Sort, string][] = [["rating", "Best rated"], ["reviews", "Most reviewed"], ["listings", "Most listings"], ["name", "A to Z"]];
const toParams = (s: Search) => ({ ...(s.q ? { q: s.q } : {}), ...(s.county ? { countyCode: s.county } : {}), sort: s.sort ?? "rating", ...(s.min ? { minRating: s.min } : {}), ...(s.aspect && s.amin ? { aspect: s.aspect, minAspect: s.amin } : {}), page: s.page ?? 1 });
const MINS = [{ value: "", label: "Any rating" }, { value: "3", label: "3 stars and up" }, { value: "4", label: "4 stars and up" }, { value: "4.5", label: "4.5 stars and up" }];

export const Route = createFileRoute("/neighbourhoods/")({
  validateSearch: (s): Search => {
    const n = (v: unknown, max: number) => { const x = Number(v); return Number.isFinite(x) && x >= 1 && x <= max ? x : undefined; };
    return {
      ...(typeof s["q"] === "string" && s["q"].trim() ? { q: s["q"].trim().slice(0, 60) } : {}), ...(n(s["county"], 47) ? { county: Math.floor(n(s["county"], 47)!) } : {}),
      ...(SORTS.some(([k]) => k === s["sort"]) ? { sort: s["sort"] as Sort } : {}), ...(n(s["min"], 5) ? { min: n(s["min"], 5)! } : {}),
      ...(ASPECT_KEYS.includes(s["aspect"] as AspectKey) ? { aspect: s["aspect"] as AspectKey } : {}), ...(n(s["amin"], 5) ? { amin: n(s["amin"], 5)! } : {}), ...(n(s["page"], 100) && n(s["page"], 100)! > 1 ? { page: Math.floor(n(s["page"], 100)!) } : {}),
    };
  },
  head: () => ({ meta: [{ title: "Neighbourhoods in Kenya: ratings, reviews and chat — Hodii" }, { name: "description", content: "Compare neighbourhoods by security, amenities, transport and more, read what residents say and join the conversation." }] }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/neighbourhoods/" });
  const set = (next: Partial<Search>) => navigate({ search: { ...search, ...next, page: next.page } as Search, resetScroll: false, replace: true });
  const { data, isPending, isError } = useQuery({ ...neighbourhoodsQuery(toParams(search)), placeholderData: keepPreviousData });
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= 3 ? p : [...p, k]));
  const active = [search.county, search.min, search.aspect, search.sort && search.sort !== "rating"].filter(Boolean).length;
  return (
    <main className="mx-auto max-w-[112rem] px-4 pt-36 pb-32">
      <h1 className="text-2xl font-extrabold md:text-3xl">Neighbourhoods</h1>
      <p className="mt-2 text-muted-foreground">Find the right area, not just the right house. Ratings and chat come from people who know the place.</p>
      <SearchCard id="nb-q" label="Search neighbourhoods" placeholder="Search by area or county" q={search.q ?? ""} onQ={(q) => set({ q: q || undefined })} active={active} onClear={() => navigate({ search: {} as never, resetScroll: false, replace: true })} more={<>
        <Pick label="Rating" value={search.min ? String(search.min) : ""} onChange={(v) => set({ min: v ? Number(v) : undefined })} options={MINS} />
        <Pick label="Strong in" clearLabel="Anything" value={search.aspect ?? ""} onChange={(v) => set({ aspect: (v || undefined) as AspectKey | undefined, amin: v ? search.amin ?? 4 : undefined })} options={ASPECTS.map((a) => ({ value: a.key, label: a.label }))} />
        {search.aspect && <Pick label={`${aspectLabel(search.aspect)} score`} value={String(search.amin ?? 4)} onChange={(v) => set({ amin: Number(v) })} options={[{ value: "3", label: "3 and up" }, { value: "4", label: "4 and up" }, { value: "4.5", label: "4.5 and up" }]} />}
      </>}>
        <div className="w-44 shrink-0 sm:w-52"><Pick label="County" clearLabel="All counties" value={search.county ? String(search.county) : ""} onChange={(v) => set({ county: v ? Number(v) : undefined })} options={COUNTY_OPTIONS} searchable /></div>
        <div className="w-44 shrink-0 sm:w-52"><Pick label="Sort by" value={search.sort ?? "rating"} onChange={(v) => set({ sort: v as Sort })} options={SORTS.map(([k, l]) => ({ value: k, label: l }))} /></div>
      </SearchCard>
      {isPending ? <div className="mt-8 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-28 skeleton !rounded-2xl" />)}</div>
        : isError || !data ? <p role="alert" className="mt-8 rounded-2xl bg-[var(--surface)] p-10 text-center text-muted-foreground">Could not load neighbourhoods. Please try again.</p>
        : <>
          <p className="mt-6 text-sm font-semibold text-muted-foreground" aria-live="polite">{compactCount(data.total)} {data.total === 1 ? "neighbourhood" : "neighbourhoods"}. Tick up to 3 to compare.</p>
          {data.items.length === 0 ? <p className="mt-6 rounded-2xl bg-[var(--surface)] p-10 text-center text-muted-foreground">Nothing matches. Try a lower rating or clear a filter.</p> : (
            <ul className="mt-4 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
              {data.items.map((n) => (
                <li key={n.key} className="relative min-w-0">
                  <Link to="/neighbourhoods/$county/$area" params={{ county: n.countySlug, area: n.areaSlug }} className="agent-card flex h-full gap-4 rounded-2xl bg-card p-4 pr-14">
                    <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-2xl font-extrabold text-white" style={{ background: "var(--brand-gradient)" }}>{n.name[0]}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-extrabold">{n.name}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{n.county}</span></span>
                      <span className="mt-1 flex items-center gap-2 text-xs">{n.summary.overall ? <><Stars value={n.summary.overall} size={14} /><span className="font-bold">{n.summary.overall.toFixed(1)}</span><span className="text-muted-foreground">({n.summary.count})</span></> : <span className="text-muted-foreground">No reviews yet</span>}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{compactCount(n.listings)} {n.listings === 1 ? "listing" : "listings"}{n.summary.aspects.security ? ` · Security ${n.summary.aspects.security.avg.toFixed(1)}` : ""}</span>
                    </span>
                  </Link>
                  <button type="button" role="checkbox" aria-checked={picked.includes(n.key)} aria-label={`Compare ${n.name}`} disabled={!picked.includes(n.key) && picked.length >= 3} onClick={() => toggle(n.key)} className={`absolute right-3 top-3 grid size-8 place-items-center rounded-full border text-xs transition disabled:opacity-40 ${picked.includes(n.key) ? "border-transparent text-white" : "border-foreground/25 bg-card"}`} style={picked.includes(n.key) ? { background: "var(--brand-gradient)" } : undefined}>{picked.includes(n.key) && <Check className="size-4" aria-hidden />}</button>
                </li>
              ))}
            </ul>
          )}
          <Pager page={search.page ?? 1} pageSize={data.pageSize} total={data.total} onPage={(page) => { set({ page: page > 1 ? page : undefined }); window.scrollTo({ top: 0 }); }} />
        </>}
      {picked.length >= 2 && (
        <div data-floating className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 lg:bottom-5">
          <Link to="/neighbourhoods/compare" search={{ a: picked.join(",") }} className="inline-flex h-12 items-center rounded-full bg-foreground px-6 text-sm font-bold text-background shadow-xl">Compare {picked.length} neighbourhoods</Link>
        </div>
      )}
    </main>
  );
}
