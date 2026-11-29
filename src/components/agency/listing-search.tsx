import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search, Send, Sparkles, X } from "lucide-react";
import { FilterBadge, FiltersIcon, countFilters } from "@/components/ui/filters-icon";
import { Button } from "@/components/ui/button";
import { HomeSearch } from "@/components/home/home-search";
import { VoiceButton } from "@/components/property/voice-button";
import { PlaceSuggest, placeWords } from "@/components/property/place-suggest";
import { pickCriteria, replaceCriteria } from "@/components/property/ai-search-panel";
import { understand } from "@/lib/query-intent";
import { CLEAR_ALL, hasFilters } from "@/lib/criteria-chips";
import { LISTING_TYPES } from "@/lib/mongodb/taxonomy";
import { filterSelection } from "@/lib/filter-selection";
import type { SearchParams } from "@/lib/listing-search";

/**
 * The search card of an agency's listings, drawn like the one on the agents and developers page and behaving like the homepage search:
 * type to search as you go, mic and send inside the bar, buy / rent / stay / developments in one scrolling pill, and
 * "More filters" and "Ask AI" open the very same pop-ups as the homepage.
 */
export function AgencyListingSearch({ value, onChange }: { value: SearchParams; onChange: (next: Partial<SearchParams>) => void }) {
  const [text, setText] = useState(value.q ?? "");
  const [notes, setNotes] = useState<string[]>([]);
  const [popup, setPopup] = useState<"ai" | "filters" | null>(null);
  const latest = useRef(value); latest.current = value;
  const applied = useRef(value.q ?? "");
  const fromText = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if ((value.q ?? "") !== applied.current) { applied.current = value.q ?? ""; setText(value.q ?? ""); } }, [value.q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** A word is a keyword search; a sentence becomes filters the person can change. Runs as they type. */
  const search = (raw: string) => {
    const { understood: u } = understand(raw.trim());
    const base = Object.fromEntries(Object.entries(pickCriteria(latest.current)).filter(([k]) => !fromText.current.includes(k)));
    fromText.current = Object.keys(u.criteria).filter((k) => k !== "q");
    applied.current = u.criteria.q ?? "";
    setNotes(u.notes);
    onChange(replaceCriteria({ ...base, ...u.criteria, q: u.criteria.q }));
  };
  const pickPlace = (h: import("@/lib/places.server").PlaceHit) => {
    const base = Object.fromEntries(Object.entries(pickCriteria(latest.current)).filter(([k]) => k !== "q" && k !== "countyCodes"));
    const rest = understand(text.trim()).understood.criteria; delete rest.q;
    setText(""); setNotes([]); fromText.current = Object.keys(rest);
    onChange(replaceCriteria({ ...base, ...rest, ...(h.kind === "county" ? { countyCodes: [h.countyCode!] } : h.kind === "area" ? { q: h.label, ...(h.countyCode ? { countyCodes: [h.countyCode] } : {}) } : {}) }) as Partial<SearchParams>);
    if (h.kind === "place" && h.lat !== undefined && h.lng !== undefined) onChange({ circle: { lat: h.lat, lng: h.lng, radiusM: 3000 }, page: 1 });
  };
  const clearAll = () => { clearTimeout(timer.current); setText(""); setNotes([]); fromText.current = []; applied.current = ""; onChange({ ...CLEAR_ALL }); };
  const openAi = () => { clearTimeout(timer.current); if (text.trim() && text.trim() !== applied.current) search(text); setPopup("ai"); };
  const n = countFilters(value);
  const county = value.countyCodes?.[0];
  const chip = (on: boolean) => `h-auto shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${on ? "seg-on" : "text-muted-foreground hover:text-foreground"}`;

  return (
    <>
    <form role="search" aria-label="Search this agency's listings" onSubmit={(e) => { e.preventDefault(); clearTimeout(timer.current); search(text); }} className="home-search glass-solid mt-6 flex flex-col gap-3 rounded-[2rem] p-3 sm:p-4">
      <div className="inline-flex max-w-full self-start overflow-x-auto rounded-full border border-border bg-muted p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Listing type">
        {[{ key: undefined as string | undefined, label: "All" }, ...LISTING_TYPES.map((t) => ({ key: t.key as string | undefined, label: t.short }))].map((t) => (
          <Button variant="ghost" key={t.label} type="button" role="tab" aria-selected={value.listingType === t.key} onClick={() => onChange({ listingType: (filterSelection(value.listingType ?? "", t.key ?? "", true) || undefined) as SearchParams["listingType"], priceMin: undefined, priceMax: undefined, page: 1 })} className={chip(value.listingType === t.key)}>{t.label}</Button>
        ))}
        <Link to="/developments" search={county ? { county } : {}} className="inline-flex shrink-0 items-center rounded-full px-3.5 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground">Developments</Link>
      </div>
      <div className="input-glass relative flex min-w-0 items-center gap-3 rounded-[1.5rem] px-5 py-3">
        <Search className="size-5 shrink-0" strokeWidth={1.7} aria-hidden />
        <label htmlFor="agency-listing-q" className="sr-only">Search this agency's listings</label>
        <input id="agency-listing-q" data-bare type="text" inputMode="search" maxLength={300} value={text} placeholder="Search homes, places…"
          onChange={(e) => { const v = e.target.value; setText(v); clearTimeout(timer.current); if (v.trim() === "") search(""); else timer.current = setTimeout(() => search(v), 800); }}
          className={`min-h-6 min-w-0 flex-1 bg-transparent ${text.length > 0 ? "pr-[8.6rem]" : "pr-[5.4rem]"} text-base leading-6 outline-hidden placeholder:text-muted-foreground md:text-[1.05rem]`} />
        {text.length > 0 && <button type="button" onClick={() => { clearTimeout(timer.current); setText(""); search(""); }} aria-label="Clear what I typed" title="Clear" className="close-circle absolute right-[5.9rem] top-1/2 -translate-y-1/2"><X className="size-4" /></button>}
        <span className="ai-mic inline-flex"><VoiceButton onText={(t) => { setText(t); search(t); }} /></span>
        <button type="submit" aria-label="Search" className="send-icon absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full"><Send className="size-5" aria-hidden /></button>
      </div>
      {placeWords(text).length >= 3 && <PlaceSuggest text={text} onPick={pickPlace} />}
      <div className="flex min-w-0 flex-row flex-nowrap items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" aria-haspopup="dialog" onClick={() => setPopup("filters")} className="input-glass flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold">
          <span className="relative grid shrink-0"><FiltersIcon className="size-[1.15rem] text-foreground" strokeWidth={2.4} /><FilterBadge n={n} /></span>
          <span className="whitespace-nowrap">Filters</span>
        </button>
        <button type="button" data-tour="ask-ai" aria-haspopup="dialog" onClick={openAi} className="xbtn relative inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold text-foreground transition active:scale-95 focus-visible:ring-2 focus-visible:ring-ring">
          <Sparkles className="size-4" style={{ stroke: "url(#hodii-grad)" }} aria-hidden />Ask AI
        </button>
        {(hasFilters(value) || text.length > 0) && <button type="button" data-tour="clear-all" onClick={clearAll} className="ml-auto inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground/25 bg-foreground/[0.04] px-4 text-sm font-bold text-foreground transition hover:border-foreground/45 hover:bg-foreground/10"><X className="size-4" aria-hidden />Clear all</button>}
      </div>
      {notes.length > 0 && <p className="px-2 text-sm text-muted-foreground">Understood: {notes.join(" · ")}</p>}
    </form>
    {/* Outside the form: the pop-ups hold forms of their own. */}
    <HomeSearch popup={popup} onPopupClose={() => setPopup(null)} value={value} onChange={onChange} />
    </>
  );
}
