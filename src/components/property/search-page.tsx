import { compactCount } from "@/lib/format-count";
import { useToolHint } from "@/components/tool-hint";
import { PROPERTY_TYPES } from "@/lib/mongodb/taxonomy";
import { PropertyGridSkeleton } from "@/components/property/property-card";
import { CLEAR_ALL } from "@/lib/criteria-chips";
import { LoaderBlock } from "@/components/loader";
import { X, RefreshCw } from "lucide-react";
import { RadiusEditor } from "@/components/property/radius-editor";
import { ShareButton } from "@/components/share-button";
import { ViewPill } from "@/components/property/view-pill";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { searchHeading } from "@/lib/search-title";
import { Pick } from "@/components/ui/pick";
import { LocationBar } from "@/components/property/near-you";
import { COUNTY_LIST } from "@/lib/mongodb/kenya";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HomeSearch } from "@/components/home/home-search";
import { ExploreBar, FiltersAiButtons } from "@/components/property/explore-bar";
import { SaveSearchButton } from "@/components/property/save-search";
import { InfiniteResults } from "@/components/property/infinite-results";
import { LayoutPill } from "@/components/property/layout-pill";
import { searchListings, searchQuery } from "@/lib/properties.functions";
import { paramsFromUrl, urlFromParams, type SearchUrl } from "@/lib/search-url";
import type { SearchParams } from "@/lib/listing-search";
import { trackSearch } from "@/lib/search-tracking";

const SearchMap = lazy(() => import("@/components/property/search-map").then((m) => ({ default: m.SearchMap })));
const SORTS = [["relevance", "Best match"], ["newest", "Newest"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["size_desc", "Largest"]] as const;
/** The whole search experience (filters, results, map). It lives on the homepage; the old /properties address redirects here. */
export function SearchPage({ search, go, seed }: { search: SearchUrl; seed?: number | undefined; go: (s: SearchUrl, o?: { resetScroll?: boolean }) => void }) {
  const params = { ...paramsFromUrl(search), ...(seed !== undefined ? { seed } : {}) };
  const q = useQuery({ ...searchQuery(params), placeholderData: keepPreviousData });
  const result = q.data;
  const updating = q.isPlaceholderData || (q.isFetching && !!result);
  const heading = searchHeading(params);
  // "3 properties in Kenya for rent in Kiambu": the number leads the title once results are in.
  const total = !result || result.unavailable ? null : result.nearest ? 0 : result.total;
  useEffect(() => { if (!q.isFetching && total !== null) trackSearch(params, total); }, [q.isFetching, total, params]);
  const countTitle = total === null ? heading.title : (() => {
    const t = heading.title; const one = total === 1;
    const lead = t.replace(/^(\d+\+ bedroom )?(\S+)/, (_m, b: string | undefined, w: string) => `${b ?? ""}${one ? (PROPERTY_TYPES.find((x) => x.plural === w)?.label ?? (w === "Properties" ? "Property" : w)) : w}`);
    return `${lead.charAt(0).toLowerCase()}${lead.slice(1)}`;
  })();
  const countBadge = total === null ? null : compactCount(total);
  const aiResult = result && !result.unavailable ? { total: result.nearest ? 0 : result.total, ...(result.nearest ? { nearest: result.nearest } : {}), loading: updating } : undefined;
  const map = search.view === "map";
  const [wide, setWide] = useState(false);
  useEffect(() => { const mq = window.matchMedia("(min-width: 900px)"); const f = () => setWide(mq.matches); f(); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  // On large screens the map is fixed to the right, from just below the property types to the bottom of the screen. It starts level with the bottom of that row
  // and rides up with it as the page scrolls, until it meets the (collapsing) header.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!map || !wide) return;
    const root = document.documentElement; const head = document.querySelector(".solid-head"); let raf = 0;
    const place = () => {
      raf = 0; const b = bar.current; if (!b) return;
      const hh = parseFloat(root.style.getPropertyValue("--head-h")) || 0;
      const v = `${Math.round(Math.max(b.getBoundingClientRect().bottom + 12, hh + 12))}px`;
      if (root.style.getPropertyValue("--map-top") !== v) root.style.setProperty("--map-top", v);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(place); };
    place(); window.addEventListener("scroll", ask, { passive: true }); window.addEventListener("resize", ask); window.addEventListener("load", ask);
    // The header's size and the page's top padding are published on <html> as it settles and collapses; follow them.
    const ro = new ResizeObserver(ask); if (head) ro.observe(head); ro.observe(document.body);
    const mo = new MutationObserver(ask); mo.observe(root, { attributes: true, attributeFilter: ["style"] });
    const t = [150, 500, 1200].map((ms) => window.setTimeout(ask, ms));
    return () => { cancelAnimationFrame(raf); t.forEach(clearTimeout); window.removeEventListener("scroll", ask); window.removeEventListener("resize", ask); window.removeEventListener("load", ask); ro.disconnect(); mo.disconnect(); root.style.removeProperty("--map-top"); };
  }, [map, wide]);
  const change = (next: Partial<SearchParams>) => go({ ...urlFromParams({ ...params, ...next }), ...(map ? { view: "map" } : {}) }, { resetScroll: next.page === undefined });
  const setView = (v: "list" | "map") => go({ ...urlFromParams(params), ...(v === "map" ? { view: "map" } : {}) });
  // Drawing a new area replaces the old one; an empty object clears it.
  const setGeo = (g: Pick<SearchParams, "circle" | "polygon">) => change({ circle: undefined, polygon: undefined, ...g, page: 1 });
  // What the location dropdown says it is looking near.
  const countyName = params.countyCodes?.[0] ? COUNTY_LIST.find((c) => c.code === params.countyCodes![0])?.name : undefined;
  const areaName = params.areaSlugs?.length ? params.areaSlugs[0]!.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : undefined;
  const placeLabel = params.circle ? (params.circle.label ?? "you") : params.polygon ? "your drawn area" : areaName ?? countyName ?? null;
  // The location pill is the first button in the row. It stays a pill (pin + place name) and turns into a round pin only when the row has no room left for it.
  const toolRow = useRef<HTMLDivElement>(null);
  const sortHint = useToolHint("Sort results");
  const [iconOnly, setIconOnly] = useState(false);
  const pillWide = useRef(0);
  useLayoutEffect(() => { setIconOnly(false); }, [placeLabel]);
  useLayoutEffect(() => {
    const row = toolRow.current; if (!row) return;
    const fit = () => {
      // On a phone the tools wrap onto two lines, so the location pill always has room for its words.
      if (window.matchMedia("(max-width: 639px)").matches) { if (iconOnly) setIconOnly(false); return; }
      const pill = row.querySelector<HTMLElement>("[data-loc-pill]"); if (!pill) return;
      const kids = (Array.from(row.children) as HTMLElement[]).filter((k) => k.offsetWidth > 0);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const used = kids.reduce((n, k) => n + k.offsetWidth, 0) + gap * (kids.length - 1);
      if (!iconOnly) { pillWide.current = pill.offsetWidth; if (used > row.clientWidth + 1) setIconOnly(true); }
      else if (pillWide.current && used - pill.offsetWidth + pillWide.current <= row.clientWidth - 2) setIconOnly(false);
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(row);
    return () => ro.disconnect();
  }, [iconOnly, placeLabel]);

  return (
    <main className={`props-page pt-[calc(var(--head-full,var(--head-h,9.75rem))+1rem)] pb-24 max-md:px-4 min-[900px]:pt-[calc(var(--head-full,var(--head-h,11rem))+.25rem)]`}>
      <div className="mx-auto max-w-[112rem]">
        <div className="mx-auto mt-4 max-w-4xl lg:hidden"><HomeSearch value={params} onChange={change} result={aiResult} /></div>
      </div>
      <div className={`mx-auto mt-6 max-w-[112rem] md:mt-8 ${map ? "lg:pr-[calc(min(34rem,40vw)+1.5rem)]" : ""}`}>
      {map && <aside className="map-aside max-lg:mb-6 lg:fixed lg:bottom-4 lg:right-4 lg:top-[var(--map-top,calc(var(--head-full,11rem)+5.5rem))] lg:z-30 lg:flex lg:w-[min(34rem,40vw)] lg:flex-col xl:right-[max(1rem,calc((100vw-112rem)/2+1rem))]">
        <Suspense fallback={<LoaderBlock className="py-10" />}><SearchMap params={params} onGeo={setGeo} /></Suspense>
      </aside>}
      <div className="min-w-0">
      <div ref={bar} className="mb-4 max-sm:mb-2 lg:mb-5"><ExploreBar value={params} onChange={change} result={aiResult} /></div>
      <div className={`-mt-1 max-sm:-mt-2 mb-3 ${map ? "2xl:flex 2xl:items-end 2xl:justify-between 2xl:gap-4" : "md:flex md:items-end md:justify-between md:gap-4"}`}>
        <div className="min-w-0">
          <h1 title={`${countBadge ? countBadge + " " : ""}${countTitle}`} className="listings-title flex items-center gap-2.5 font-display text-xl font-extrabold leading-tight md:text-base">{countBadge && <span className="count-chip ap-pill" aria-label={`${countBadge} results`}>{countBadge}</span>}<span className="line-clamp-1 min-w-0">{countBadge ? countTitle : heading.title}</span></h1>
        </div>
        <div ref={toolRow} className={`flex items-center gap-1.5 pb-1 pt-3 flex-nowrap sm:gap-2 sm:justify-between sm:overflow-x-auto sm:gap-3 ${map ? "2xl:shrink-0 2xl:justify-end 2xl:pt-0" : "md:shrink-0 md:justify-end md:pt-0"} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
          <LocationBar className="max-sm:min-w-0 max-sm:!flex-[3_1_auto] sm:flex-1 sm:justify-end" withLayout={false} compact={iconOnly} label={placeLabel} onChange={() => undefined} onFilters={(f) => change({ ...f, page: 1 })} />
          <span data-tour="layout" className="inline-flex"><LayoutPill /></span>
          <FiltersAiButtons value={params} />
          <span className="inline-flex"><SaveSearchButton params={params} /></span>
          <span className="inline-flex"><ShareButton title={heading.title} /></span>
          <div className="shrink-0" data-tour="sort" onClick={sortHint.hide} {...sortHint.handlers}>{sortHint.bubble}<Pick label="Sort by" iconOnly={<RefreshCw />} value={params.sort} onChange={(v) => change({ sort: v as SearchParams["sort"], page: 1 })} options={SORTS.map(([k, l]) => ({ value: k, label: l }))} className="tool-btn !h-10 !w-10 !justify-center !rounded-full !border-0 !p-0" /></div>
        </div>
      </div>
      {!map && (params.circle || params.polygon) && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm">
          <span className="text-sm font-bold">{params.circle ? "Within" : "Inside the area you drew"}</span>
          {params.circle && <RadiusEditor radiusM={params.circle.radiusM} onChange={(m) => change({ circle: { ...params.circle!, radiusM: m }, page: 1 })} compact />}
          {params.circle && <span className="text-sm text-muted-foreground">of your pin</span>}
          <button type="button" onClick={() => setView("map")} className="ml-auto text-sm font-bold text-primary">Edit on map</button>
          <button type="button" onClick={() => setGeo({})} aria-label="Remove area" className="close-circle"><X className="size-4" aria-hidden /></button>
        </div>
      )}
      <div className={`mt-4 transition-opacity ${updating ? "opacity-60" : ""}`} aria-busy={updating}>
        {result ? <InfiniteResults onClearAll={() => change({ ...CLEAR_ALL, circle: undefined, polygon: undefined, page: 1 })} first={result} unavailable={result.unavailable} resetKey={JSON.stringify({ ...urlFromParams({ ...params, page: 1 }) })} fetchPage={(page) => searchListings({ data: { ...params, page } })} />
          : q.isError ? <p role="alert" className="rounded-2xl border border-border p-6 text-center text-muted-foreground">Could not load results. <button type="button" className="font-bold underline" onClick={() => q.refetch()}>Try again</button></p>
          : <PropertyGridSkeleton count={8} />}
      </div>
      </div>
      </div>
    <ViewPill map={map} onChange={setView} />
    </main>
  );
}
