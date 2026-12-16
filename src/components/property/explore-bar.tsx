import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { FilterBadge, FiltersIcon, countFilters } from "@/components/ui/filters-icon";
import { HomeSearch } from "@/components/home/home-search";
import type { AiResult } from "@/components/property/ai-search-panel";
import type { SearchParams } from "@/lib/listing-search";


/**
 * Large screens: the property-type chips on the content side, then Filters and Ask AI at the end of the row.
 * Both buttons open a full overlay popup; Ask AI shows the same card as the phone's search sheet.
 * Below large screens the chips stay under the header and the phone search sheet is used instead, so this renders nothing there.
 */
export function ExploreBar({ value, onChange, result, deferred = false }: { value: SearchParams; onChange: (next: Partial<SearchParams>) => void; result?: AiResult; deferred?: boolean }) {
  const [popup, setPopup] = useState<"ai" | "filters" | null>(null);
  // The phone header's filters icon and round AI button open the same popups.
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<string>).detail; if (d === "ai" || d === "filters") setPopup(d); };
    window.addEventListener("hodii:open-popup", on);
    return () => window.removeEventListener("hodii:open-popup", on);
  }, []);
  return (
    <>
      <HomeSearch popup={popup} onPopupClose={() => setPopup(null)} value={value} onChange={onChange} deferred={deferred} {...(result ? { result } : {})} />
    </>
  );
}

/** Filters and Ask AI, the same size and look as the other toolbar buttons beside them. They open the popups the explore bar holds. */
export function FiltersAiButtons({ value }: { value: SearchParams }) {
  const n = countFilters(value);
  const open = (d: "ai" | "filters") => window.dispatchEvent(new CustomEvent("hodii:open-popup", { detail: d }));
  return (
    <>
      <button type="button" data-tour="filters" onClick={() => open("filters")} aria-haspopup="dialog" className="tool-btn tool-btn-wide max-lg:hidden">
        <span className="relative grid"><FiltersIcon className="size-4" strokeWidth={2.4} /><FilterBadge n={n} /></span>Filters
      </button>
      <button type="button" data-tour="ask-ai" onClick={() => open("ai")} aria-haspopup="dialog" className="tool-btn tool-btn-wide max-lg:hidden">
        <Sparkles className="size-4" style={{ stroke: "url(#hodii-grad)" }} aria-hidden />Ask AI
      </button>
    </>
  );
}
