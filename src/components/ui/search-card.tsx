import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FiltersIcon } from "@/components/ui/filters-icon";
import { VoiceButton } from "@/components/property/voice-button";
import { POPUP_CARD, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The homepage search card, copied: type to search (it updates by itself), mic and send inside the bar, filters beneath with the rest in a pop-up. */
export function SearchCard({ q, onQ, children, more, onClear, active, label = "Search agents and developers", placeholder = "Search agents and developers by name", id = "agency-q" }: { label?: string; placeholder?: string; id?: string; q: string; onQ: (q: string) => void; children: ReactNode; more: ReactNode; onClear: () => void; active: number }) {
  const [text, setText] = useState(q);
  const [moreOpen, setMoreOpen] = useState(false);
  const applied = useRef(q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (q !== applied.current) { applied.current = q; setText(q); } }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = (v: string, wait = 800) => { setText(v); clearTimeout(timer.current); const t = v.trim(); const go = () => { if (t !== applied.current) { applied.current = t; onQ(t); } }; if (t === "") go(); else timer.current = setTimeout(go, wait); };
  const clearAll = () => { clearTimeout(timer.current); setText(""); applied.current = ""; onClear(); };
  return (
    <form role="search" aria-label={label} onSubmit={(e) => { e.preventDefault(); run(text, 0); }} className="calm-fields agency-search home-search mt-6 flex flex-col gap-3 rounded-[2rem] p-3 sm:p-4">
      <div data-multi="" className="input-glass relative flex min-w-0 items-center gap-3 rounded-[1.5rem] px-5 py-3">
        <Search className="size-5 shrink-0" strokeWidth={1.7} aria-hidden />
        <label htmlFor={id} className="sr-only">{label}</label>
        <input id={id} data-bare type="text" inputMode="search" maxLength={120} value={text} onChange={(e) => run(e.target.value)} placeholder={placeholder} className="min-h-6 min-w-0 flex-1 bg-transparent pr-[5.4rem] text-base leading-6 outline-hidden placeholder:text-muted-foreground md:text-[1.05rem]" />
        <span className="ai-mic inline-flex"><VoiceButton onText={(t) => run(t, 0)} /></span>
        <button type="submit" aria-label="Search" className="send-icon absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full"><Send className="size-5" aria-hidden /></button>
      </div>
      <div className="flex min-w-0 flex-row flex-nowrap items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="input-glass flex w-auto shrink-0 items-center rounded-xl px-3">
          <Button variant="ghost" type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)} className="flex h-10 items-center gap-2 bg-transparent p-0 text-sm hover:bg-transparent">
            <FiltersIcon className="size-[1.1rem] shrink-0" strokeWidth={2.4} />
            <span className="relative whitespace-nowrap pr-2 font-semibold">Filters{active > 0 && <span className="cta absolute -right-0.5 -top-3 grid h-[1.1rem] min-w-[1.1rem] place-items-center rounded-full px-1 text-[0.65rem] font-bold leading-none">{active}</span>}</span>
          </Button>
        </div>
        {children}
        {(active > 0 || text) && <button type="button" data-tour="clear-all" onClick={clearAll} className="ml-auto inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground/25 bg-foreground/[0.04] px-4 text-sm font-bold text-foreground transition hover:border-foreground/45 hover:bg-foreground/10"><X className="size-4" aria-hidden />Clear all</button>}
      </div>
      {moreOpen && typeof document !== "undefined" && createPortal(<div aria-hidden className="popup-scrim fixed inset-0 z-[55]" onClick={() => setMoreOpen(false)} />, document.body)}
      <Dialog open={moreOpen} onOpenChange={setMoreOpen} modal={false}>
        <DialogContent className={`${POPUP_CARD} z-[81] sm:max-w-md`}>
          <DialogHeader className="text-left"><DialogTitle>Filters</DialogTitle><DialogDescription className="sr-only">Sort and narrow the results</DialogDescription></DialogHeader>
          <div className="mt-2 flex flex-col gap-3">{more}</div>
        </DialogContent>
      </Dialog>
    </form>
  );
}

