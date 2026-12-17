import { useEffect, useRef, useState } from "react";
import { AllIcon, TYPE_ICON } from "@/components/pill-icons";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Send, X } from "lucide-react";
import { TypePills } from "@/components/property/type-pills";
import { PROPERTY_TYPES } from "@/lib/mongodb/taxonomy";
import { VoiceButton, stopVoiceIfRecording } from "@/components/property/voice-button";
import { pickCriteria, replaceCriteria } from "@/components/property/ai-search-panel";
import { ASK_AI_EVENT, shouldAskAi, understand } from "@/lib/query-intent";
import { paramsFromUrl, urlFromParams, type SearchUrl } from "@/lib/search-url";

/** Keep a person on the map when they search or filter from the header. */
const keepView = (s: SearchUrl) => ((s as Record<string, unknown>)["view"] === "map" ? { view: "map" } : {});

/** The search box that sits in the centre of the header on large screens. A word or a sentence both work, as on the home search. */
export function HeaderSearch({ compact = false }: { compact?: boolean } = {}) {
  const navigate = useNavigate();
  const search = useRouterState({ select: (s) => s.location.search }) as SearchUrl;
  const params = paramsFromUrl(search);
  const [text, setText] = useState(params.q ?? "");
  const applied = useRef(params.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if ((params.q ?? "") !== applied.current) { applied.current = params.q ?? ""; setText(params.q ?? ""); } }, [params.q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const run = (raw: string) => {
    const { understood: u } = understand(raw.trim());
    applied.current = u.criteria.q ?? "";
    const next = replaceCriteria({ ...pickCriteria(params), ...u.criteria, q: u.criteria.q });
    void navigate({ to: "/", search: { ...urlFromParams({ ...params, ...next, page: 1 }), ...keepView(search) }, replace: true, resetScroll: false });
  };
  return (
    <form role="search" className={`hdr-search${compact ? " hdr-search-compact" : ""} mx-auto flex w-full items-center gap-1.5 rounded-full bg-muted pl-6 pr-1.5 shadow-[0_10px_30px_-14px_rgb(0_0_0/0.8)] ring-1 ring-border transition-shadow`} onSubmit={(e) => { e.preventDefault(); if (stopVoiceIfRecording()) return; clearTimeout(timer.current); if (shouldAskAi(text)) { const t = text; setText(""); void navigate({ to: "/", search: { ...keepView(search) }, replace: false, resetScroll: false }).then(() => setTimeout(() => window.dispatchEvent(new CustomEvent(ASK_AI_EVENT, { detail: { text: t, handled: false } })), 50)); } else run(text); }}>
      <input data-bare type="search" value={text} aria-label="Search properties" placeholder="Try “2 bedroom in Kilimani under 80k” or a place"
        onChange={(e) => { const v = e.target.value; setText(v); clearTimeout(timer.current); timer.current = v.trim() === "" ? undefined : setTimeout(() => run(v), 800); if (v.trim() === "") run(""); }}
        className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:placeholder:text-[0.875rem] [&::-webkit-search-cancel-button]:hidden" />
      {text && <button type="button" aria-label="Clear search" onClick={() => { setText(""); run(""); }} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-foreground/5"><X className="size-4" aria-hidden /></button>}
      <VoiceButton inline onText={(t) => { setText(t); clearTimeout(timer.current); run(t); }} />
      <button type="submit" aria-label="Search" className="hdr-search-go grid shrink-0 place-items-center rounded-full text-white transition hover:brightness-110" style={{ background: "var(--brand-gradient)" }}><Send className="size-5" aria-hidden /></button>
    </form>
  );
}

/** The property types as one row of pills (the same look as on the phone) that scrolls sideways; used under the header on tablets and beside Filters on large screens. */
export function HeaderPills({ fade = "card" }: { fade?: "card" | "page" }) {
  const navigate = useNavigate();
  const search = useRouterState({ select: (s) => s.location.search }) as SearchUrl;
  const params = paramsFromUrl(search);
  const none = !params.propertyTypes?.length;
  const pill = "ld-pill shrink-0 whitespace-nowrap";
  const edge = fade === "page" ? "var(--background)" : "var(--card)";
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = row.current; if (!el) return;
    setMore({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => {
    measure();
    const el = row.current; if (!el) return;
    const ro = new ResizeObserver(measure); ro.observe(el);
    const t = window.setTimeout(measure, 400);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, []);
  const go = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * Math.max(240, (row.current?.clientWidth ?? 0) * 0.7), behavior: "smooth" });
  const chev = "pointer-events-auto hidden size-7 place-items-center rounded-full glass-chevron md:grid";
  return (
    <div className="relative min-w-0" style={{ "--fade-bg": edge } as React.CSSProperties}>
      <div className="pill-edge pill-edge-l" data-show={more.left || undefined} aria-hidden={!more.left}><button type="button" tabIndex={more.left ? 0 : -1} aria-label="Scroll left" onClick={() => go(-1)} className={chev}><ChevronLeft className="size-4" aria-hidden /></button></div>
      <div ref={row} onScroll={measure} role="group" aria-label="Property types" data-tour="type-pills" className="-ml-3 flex items-center gap-2 overflow-x-auto scroll-smooth py-1 pl-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 28px), transparent 100%)", maskImage: "linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 28px), transparent 100%)" }}>
        <button type="button" aria-pressed={none} onClick={() => void navigate({ to: "/", search: { ...urlFromParams({ ...params, propertyTypes: undefined, page: 1 }), ...keepView(search) }, replace: true, resetScroll: false })} className={`${pill} ${none ? "ld-pill-on" : ""}`}>All</button>
        <MobileTypePills pill={pill} />
      </div>
      <div className="pill-edge pill-edge-r" data-show={more.right || undefined} aria-hidden={!more.right}><button type="button" tabIndex={more.right ? 0 : -1} aria-label="Scroll right" onClick={() => go(1)} className={chev}><ChevronRight className="size-4" aria-hidden /></button></div>
    </div>
  );
}

/** The same property types as the chips, as small pills for the phone header's scrolling row (they read and change the address themselves). */
export function MobileTypePills({ pill, activeClass = "ld-pill-on", icons = false }: { pill: string; activeClass?: string; icons?: boolean }) {
  const navigate = useNavigate();
  const search = useRouterState({ select: (s) => s.location.search }) as SearchUrl;
  const params = paramsFromUrl(search);
  const sel = params.propertyTypes;
  const none = !sel?.length;
  const set = (v: string[] | undefined) => void navigate({ to: "/", search: { ...urlFromParams({ ...params, propertyTypes: v as typeof params.propertyTypes, page: 1 }), ...keepView(search) }, resetScroll: false });
  return (
    <>
      {icons && <button type="button" aria-pressed={none} onClick={() => set(undefined)} className={`${pill} ${none ? activeClass : ""}`}><AllIcon className="ap-ico" /><span>All</span></button>}
      {PROPERTY_TYPES.map((t) => {
        const a = !!sel?.includes(t.key);
        const Ico = TYPE_ICON[t.key];
        return <button key={t.key} type="button" aria-pressed={a} onClick={() => set(a ? undefined : [t.key])} className={`${pill} ${a ? activeClass : ""}`}>{icons ? <><Ico className="ap-ico" /><span>{t.label.split(" or ")[0]}</span></> : t.label.split(" or ")[0]}</button>;
      })}
    </>
  );
}
