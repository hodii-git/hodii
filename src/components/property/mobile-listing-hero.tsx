import { Link, useNavigate } from "@tanstack/react-router";
import { scrollToId } from "@/lib/scroll-to";
import { Car } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader } from "@/components/loader";
import { HodiiLogo } from "@/components/brand-logo";
import { BRAND } from "@/lib/brand";
import { IconHint } from "@/components/property/icon-hint";
import { OPEN_LISTING_SEARCH } from "@/components/property/listing-search";
import { BLUE_GRADIENT_H, PhoneGlyph, SendGlyph, WhatsAppGlyph } from "@/components/property/dock-icons";
import { useAuth } from "@/hooks/use-auth";
import { useCompare } from "@/lib/compare";
import { formatArea, formatPrice, listingTypeLabel, propertyTypeLabel } from "@/lib/format";
import { directionsUrl } from "@/lib/geo";
import { toggleSavedListing } from "@/lib/properties.functions";
import type { PropertyDetail } from "@/lib/property-dto";
import { visitorId } from "@/lib/visitor";

type Shortcut = { id: string; label: string };

export function MobileListingTopBar({ p }: { p: PropertyDetail }) {
  const compareCount = useCompare().length;
  const dealLabel = listingTypeLabel(p.listingType);
  const typeLabel = propertyTypeLabel(p.propertyType);
  const thirdLabel = p.areaName || p.county || (p.category ? p.category[0]!.toUpperCase() + p.category.slice(1) : "Kenya");
  const thirdSearch: Record<string, string> = p.location.countySlug
    ? { county: p.location.countySlug, ...(p.areaName ? { q: p.areaName } : {}) }
    : p.areaName ? { q: p.areaName } : {};

  const pill = "ld-pill shrink-0 whitespace-nowrap";
  return (
    <div className="ld-font sticky top-0 z-40 bg-[var(--t-bg)] lg:hidden"><div className="mx-auto flex w-full max-w-[82rem] items-center px-1.5 py-3 md:px-4 md:py-3.5">
      <Link to="/" aria-label={`${BRAND.name} home`} className="mr-3 hidden shrink-0 items-center gap-2.5 text-foreground md:flex"><HodiiLogo outline size="h-8 w-8" /><span className="brand-word font-display text-[1.05rem] font-semibold leading-none">{BRAND.name}</span></Link>
      <button type="button" aria-label="Filters" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(OPEN_LISTING_SEARCH))} style={{ color: "var(--t-text-hi)" }} className="grid size-10 shrink-0 place-items-center active:scale-95">
        <svg viewBox="0 0 28 28" className="size-[26px]" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden>
          <path d="M3 8h11M22 8h3M3 20h3M14 20h11" />
          <circle cx="18" cy="8" r="3.4" />
          <circle cx="10" cy="20" r="3.4" />
        </svg>
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-[10px] overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%)", maskImage: "linear-gradient(to right, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%)" }}>
        <Link to="/" search={{ for: p.listingType }} className={`${pill} ld-pill-on`}>{dealLabel}</Link>
        <Link to="/" search={{ type: p.propertyType }} className={pill}>{typeLabel}</Link>
        <Link to="/" search={thirdSearch} className={pill}>{thirdLabel}</Link>
        {p.county && p.areaName && p.location.countySlug && <Link to="/" search={{ county: p.location.countySlug }} className={pill}>{p.county}</Link>}
        {p.bedrooms !== null && p.bedrooms > 0 && <Link to="/" search={{ for: p.listingType, type: p.propertyType, ...(p.location.countySlug ? { county: p.location.countySlug } : {}) }} className={pill}>{p.bedrooms} Bed {typeLabel}</Link>}
        {p.category && <Link to="/" search={{ q: p.category }} className={pill}>{p.category[0]!.toUpperCase() + p.category.slice(1)}</Link>}
      </div>
      <button type="button" data-menu-trigger aria-label="Open menu" onClick={() => window.dispatchEvent(new CustomEvent("hodii:toggle-menu"))} className="relative grid size-10 shrink-0 place-items-center text-foreground active:scale-95">
        <svg viewBox="0 0 24 24" className="size-[26px]" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden><path d="M4 6.5h16M10 12h10M14 17.5h6" /></svg>
        {compareCount > 0 && <span className="absolute right-1 top-1 size-2 rounded-full bg-foreground" aria-hidden />}
      </button>
    </div></div>
  );
}

/** Fixed action dock: sits above the tab bar, fades out while scrolling and back in when scrolling stops. */
function useScrollFade() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setShown(y < last || y < 60);
      last = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    document.documentElement.dataset["dock"] = shown ? "shown" : "hidden";
    return () => { delete document.documentElement.dataset["dock"]; };
  }, [shown]);
  return shown;
}

export function MobileListingHeroBody({
  p,
  isSaved,
  onSavedChange,
  shown,
  busy,
  onReveal,
  shortcuts,
}: {
  p: PropertyDetail;
  isSaved: boolean;
  onSavedChange: (v: boolean) => void;
  shown: { phone: string; whatsapp: string } | null;
  busy: "phone" | "whatsapp" | null;
  onReveal: (via: "phone" | "whatsapp") => Promise<void>;
  shortcuts: Shortcut[];
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [activeShort, setActiveShort] = useState(shortcuts[0]?.id ?? "");
  const dockShown = useScrollFade();

  const scrollTo = (id: string, focusInput = false) => scrollToId(id, { focusInput });

  const handleSave = async () => {
    if (!user) { navigate({ to: "/auth", search: { redirect: window.location.pathname + window.location.search } }); return; }
    const next = !isSaved;
    setSaving(true);
    onSavedChange(next);
    try {
      const r = await toggleSavedListing({ data: { propertyId: p.id, visitorId: visitorId() } });
      onSavedChange(r.saved);
      toast.success(r.saved ? "Saved to your account" : "Removed from saved");
      qc.invalidateQueries({ queryKey: ["saved"] });
    } catch (err) {
      onSavedChange(!next);
      toast.error(err instanceof Error ? err.message : "Could not save this listing");
    } finally { setSaving(false); }
  };

  // Location button. One tap takes you down to the map. A second tap (a quick double tap, or any later tap while you are still around the map)
  // does what "Take me there" does and opens directions. A double tap skips the scroll and goes straight to directions.
  const mapStep = useRef({ at: 0, timer: 0, armedUntil: 0 });
  const takeMeThere = () => { if (p.location.point) window.open(directionsUrl(p.location.point.lat, p.location.point.lng), "_blank", "noopener,noreferrer"); else toast("Location details are shown below"); };
  const handleLocation = () => {
    const s = mapStep.current, now = Date.now();
    if (now - s.at < 400 || now < s.armedUntil) { window.clearTimeout(s.timer); s.at = 0; s.armedUntil = 0; takeMeThere(); return; }
    s.at = now; s.armedUntil = now + 15_000;
    // The scroll waits a moment so a double tap can cancel it.
    s.timer = window.setTimeout(() => { if (!scrollTo("map") && !scrollTo("near")) takeMeThere(); }, 260);
  };

  // After the number is revealed, bring the Agent phone card into the middle of the screen. The card is drawn by React a moment after
  // the reveal finishes, so keep looking for it for about 2 seconds instead of checking once (checking once found nothing and never scrolled).
  const scrollToPhoneCard = () => {
    let tries = 0;
    const tick = () => {
      if (scrollToId("agent-phone", { block: "center", exact: true })) return;
      if (++tries < 40) window.setTimeout(tick, 50);
    };
    tick();
  };

  // Call button. One tap shows the number (and brings the phone card into view); tapping again calls. A quick double tap shows the number
  // and calls as soon as it is ready, without scrolling anywhere.
  const shownNow = useRef(shown);
  shownNow.current = shown;
  const phoneTap = useRef({ at: 0, callWhenReady: false });
  const callWhenReady = async () => {
    for (let i = 0; i < 60 && !shownNow.current?.phone; i++) await new Promise((r) => window.setTimeout(r, 50));
    const number = shownNow.current?.phone;
    if (number) window.location.href = `tel:${number}`;
  };
  const handlePhone = async () => {
    const s = phoneTap.current, now = Date.now();
    const double = now - s.at < 400; s.at = now;
    if (shown?.phone) { window.location.href = `tel:${shown.phone}`; return; }
    if (double || busy === "phone") { s.callWhenReady = true; return; }   // the number is already being fetched by the first tap: call when it arrives
    s.callWhenReady = false;
    await onReveal("phone");
    if (s.callWhenReady) { s.callWhenReady = false; await callWhenReady(); return; }
    scrollToPhoneCard();
  };

  const locText = [p.areaName, p.county].filter(Boolean).join(", ");
  const bedText = p.bedrooms === null ? null : p.bedrooms === 0 ? "Studio" : `${p.bedrooms} ${p.bedrooms === 1 ? "Bed" : "Beds"}`;
  const bathText = p.bathrooms === null ? null : `${p.bathrooms} ${p.bathrooms === 1 ? "Bath" : "Baths"}`;
  const sizeText = p.sizeSqm ? formatArea(p.sizeSqm) : null;
  const parkText = !sizeText && p.parking !== null ? `${p.parking} Parking` : null;
  const desc = (p.description || "").replace(/\s+/g, " ").trim();

  return (
    <div className="ld-font">
      {/* Pulled up over the photo by about two title lines (2 x 1.28rem x 1.2), so the photo's fade ends where line 2 ends. */}
      <div className="relative z-[2] -mt-[2.2rem] px-4 pb-3 md:mt-4 md:px-8 lg:mt-4 lg:px-0 lg:max-w-[52rem]">
        <div className="pointer-events-none flex min-h-[3.072rem] items-end md:hidden">
          <h1 className="line-clamp-2 text-[1.2rem] font-bold leading-[1.2] text-[var(--t-text-hi)] md:text-[1.75rem] md:leading-[1.2]">{p.title}</h1>
        </div>
        {desc && <p className="mt-2 line-clamp-3 text-[0.88rem] md:mt-3 md:line-clamp-4 md:text-[1.1rem] font-normal leading-[1.38] text-[var(--t-text-2)]">{desc}</p>}

        <div className="mt-6 flex min-w-0 flex-nowrap items-center gap-5 whitespace-nowrap md:hidden">
          <p className="min-w-0 shrink truncate text-[clamp(0.9rem,4.8vw,1.14rem)] md:text-[1.6rem] font-bold leading-tight text-[var(--price-text)]">{formatPrice(p.price)}</p>
          {locText && (
            <>
              <span className="h-[22px] w-[1.5px] shrink-0 bg-[var(--t-muted-2)]" aria-hidden />
              <p className="flex min-w-0 shrink items-center gap-2.5 text-[clamp(0.76rem,3.9vw,0.9rem)] md:text-[1.1rem] font-normal text-[var(--t-text-hi)]">
                <svg viewBox="0 0 24 24" className="size-[1.15em] shrink-0" aria-hidden><path fill="currentColor" d="M12 1.8a7.6 7.6 0 0 0-7.6 7.6c0 5.6 7.6 13 7.6 13s7.6-7.4 7.6-13A7.6 7.6 0 0 0 12 1.8Zm0 10.6a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" /></svg>
                <span className="truncate">{locText}</span>
              </p>
            </>
          )}
        </div>

        {(bedText || bathText || sizeText || parkText) && (
          <div className="mt-6 flex flex-nowrap items-center justify-between gap-5 whitespace-nowrap text-[clamp(0.72rem,3.7vw,0.84rem)] md:hidden md:justify-start md:gap-10 md:text-[1.05rem] font-normal text-[var(--t-text-2)]">
            {bedText && <span className="inline-flex min-w-0 items-center gap-3"><svg viewBox="0 0 28 20" className="h-[1.1em] w-[1.55em] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden><path d="M2 3v15M26 11v7M2 15h24M2 11h24M6 11V7.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5V11M15 11V7.5A1.5 1.5 0 0 1 16.5 6h4A1.5 1.5 0 0 1 22 7.5V11" /></svg><span className="truncate">{bedText}</span></span>}
            {bathText && <span className="inline-flex min-w-0 items-center gap-3"><svg viewBox="0 0 26 22" className="h-[1.2em] w-[1.4em] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 11h22M4 11v3.5A5.5 5.5 0 0 0 9.5 20h7a5.5 5.5 0 0 0 5.5-5.5V11M7 20l-1 1.5M19 20l1 1.5M6 11V4.5A2.5 2.5 0 0 1 8.5 2c1.2 0 2 .8 2.3 1.8M9 5.5h3.5" /></svg><span className="truncate">{bathText}</span></span>}
            {sizeText && <span className="inline-flex min-w-0 items-center gap-3"><svg viewBox="0 0 24 24" className="size-[1.2em] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M3 3l5 5M21 3l-5 5M21 21l-5-5M3 21l5-5" /></svg><span className="truncate">{sizeText}</span></span>}
            {parkText && <span className="inline-flex min-w-0 items-center gap-3"><Car className="size-[1.2em] shrink-0" strokeWidth={1.9} aria-hidden /><span className="truncate">{parkText}</span></span>}
          </div>
        )}
      </div>

      <div className={`listing-dock pointer-events-none fixed inset-x-0 z-[44] px-3.5 pb-3 pt-10 transition-[opacity,transform] duration-700 ease-in-out md:pointer-events-auto md:static md:z-auto md:px-8 md:pb-2 md:pt-4 md:!translate-y-0 md:!bg-none md:!opacity-100 ${dockShown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`} style={{ bottom: "var(--tab-h, 58px)", background: "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--t-bg) 55%, transparent) 38%, color-mix(in srgb, var(--t-bg) 92%, transparent) 72%, var(--t-bg) 100%)" }}>
        <div className={`flex items-center justify-between md:pointer-events-auto md:max-w-[30rem] md:justify-start md:gap-7 ${dockShown ? "pointer-events-auto" : "pointer-events-none"}`}>
          <IconHint label="View location" side="top">
            <button type="button" onClick={handleLocation} aria-label="View location" className="ld-action-btn ld-action-sm">
              <svg viewBox="0 0 32 32" className="size-[24px]" aria-hidden>
                <ellipse cx="16" cy="27.5" rx="7.5" ry="2.6" fill="none" stroke="#f5b50a" strokeWidth="2.2" />
                <path fill="#f5b50a" d="M16 2.5a9.2 9.2 0 0 0-9.2 9.2c0 6.6 9.2 15.3 9.2 15.3s9.2-8.7 9.2-15.3A9.2 9.2 0 0 0 16 2.5Z" />
                <circle cx="16" cy="11.6" r="3.6" fill="#1c1c1e" />
              </svg>
            </button>
          </IconHint>
          <IconHint label={isSaved ? "Remove from saved" : "Save this property"} side="top">
            <button type="button" onClick={handleSave} disabled={saving} aria-pressed={isSaved} aria-label={isSaved ? "Remove from saved" : "Save this property"} className="ld-action-btn ld-action-lg">
              <svg viewBox="0 0 32 32" className="size-[34px]" aria-hidden><path fill={isSaved ? "url(#hodii-grad)" : "var(--t-text)"} d="M16 28.2S3 20.4 3 11.4A6.9 6.9 0 0 1 9.9 4.5c2.6 0 4.8 1.4 6.1 3.4 1.3-2 3.5-3.4 6.1-3.4A6.9 6.9 0 0 1 29 11.4c0 9-13 16.8-13 16.8Z" /></svg>
            </button>
          </IconHint>
          <IconHint label={shown?.phone ? "Call the agent" : "Show phone number"} side="top">
            <button type="button" onClick={handlePhone} disabled={busy === "whatsapp"} aria-label={shown?.phone ? `Call ${shown.phone}` : "Show phone number"} className="ld-action-btn ld-action-sm disabled:opacity-60">
              {busy === "phone" ? <Loader size="xs" /> : <PhoneGlyph className="size-[24px]" />}
            </button>
          </IconHint>
          <IconHint label="Contact on WhatsApp" side="top">
            <button type="button" onClick={() => onReveal("whatsapp")} disabled={busy !== null} aria-label="Contact on WhatsApp" className="ld-action-btn ld-action-lg disabled:opacity-60">
              {busy === "whatsapp" ? <Loader size="xs" /> : <WhatsAppGlyph className="size-[34px]" />}
            </button>
          </IconHint>
          <IconHint label="Send an enquiry" side="top">
            <button type="button" onClick={() => scrollTo("enquiry-form", true) || scrollTo("contact")} aria-label="Send an enquiry" className="ld-action-btn ld-action-sm">
              <SendGlyph className="size-[24px]" />
            </button>
          </IconHint>
        </div>
      </div>

      <div className={`px-3 md:px-6 ${shown?.phone ? "pb-7" : "pb-2"}`}>
        {shown?.phone && (
          <div id="agent-phone" className="mt-7 flex scroll-mt-24 items-center md:max-w-[30rem] justify-between gap-3 rounded-2xl border border-border bg-[var(--ld-surface)] px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Agent phone</p>
              <p className="truncate text-sm font-bold text-foreground">{shown.phone}</p>
            </div>
            <a href={`tel:${shown.phone}`} style={{ background: BLUE_GRADIENT_H }} className="shrink-0 rounded-full px-4 py-1.5 text-xs font-extrabold text-white">Call now</a>
          </div>
        )}
      </div>

      {/* 4 quick-jump shortcut pills to scroll down to the cards below */}
      {shortcuts.length > 0 && (
        <div className="border-t border-border px-3 py-3 md:px-6">
          <div className="grid grid-cols-4 gap-1.5 md:max-w-[30rem] md:gap-2">
            {shortcuts.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => { setActiveShort(s.id); scrollTo(s.id); }}
                className={`truncate rounded-full border px-2 py-1.5 text-center text-[12px] font-semibold transition active:scale-95 ${activeShort === s.id ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border bg-[var(--ld-surface)] text-muted-foreground"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}