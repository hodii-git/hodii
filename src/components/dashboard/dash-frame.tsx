import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useBackClose } from "@/hooks/use-back-close";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, Menu, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { HodiiLogo } from "@/components/brand-logo";
import { WbFooter } from "@/components/wb/shell";
import { BRAND } from "@/lib/brand";

const L = Link as unknown as ComponentType<Record<string, unknown>>;

export type SideItem = {
  key: string; label: string; icon: ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;
  to?: string; params?: Record<string, string>; exact?: boolean; active?: boolean; onClick?: () => void;
  badge?: number; tour?: string; danger?: boolean;
  /** Not lit while the address ends with this, e.g. Listings while the "new listing" page (its own tab) is open. */
  avoid?: string;
  /** A filled button-style row, for the main action such as Add listing. */
  cta?: boolean;
  /** A pill-shaped row in the same muted greys, for a standalone action such as New agency. */
  pill?: boolean;
  /** Rows that open underneath this one when it is clicked. */
  sub?: { key: string; label: string; to: string; params?: Record<string, string> }[];
};
export type SideGroup = { title?: string; items: SideItem[] };

const MOBILE = "(max-width: 899px)";

/**
 * The frame every management area uses: a full-height menu on the left (it never scrolls and always has a collapse
 * button at the bottom), and on the right a header, the page and the footer. On phones the menu stays on the side
 * as a narrow icon strip and opens over the page when you tap the arrow.
 */
export function DashFrame({ brand, groups, bar, children, footer = "site", extra, label, logo = true, homeTo, onHome }: {
  /** For areas whose pages are tabs rather than addresses (the admin): what the logo and profile card do, instead of following a link. */ onHome?: () => void;
  /** Where the logo at the top of the collapsed menu goes: the dashboard home, never the public site. */ homeTo?: { to: string; params?: Record<string, string> };
  /** Show the logo at the top of the collapsed menu. The admin has none. */ logo?: boolean;
  brand: ReactNode; groups: SideGroup[]; bar: ReactNode; children: ReactNode; footer?: "site" | "slim"; extra?: ReactNode; label: string;
}) {
  const path = useRouterState({ select: (st) => st.location.pathname });
  const off = (it: SideItem) => !!it.avoid && path.endsWith(it.avoid);
  const [open, setOpen] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [openSub, setOpenSub] = useState<string | null>(null);
  // Phones: the slim rail can be hidden completely, and comes back only when the person opens it.
  useEffect(() => {
    const mq = window.matchMedia(MOBILE);
    const apply = () => {
      setMobile(mq.matches);
      if (mq.matches) setOpen(false);
      else { try { setOpen(localStorage.getItem("hodii.side") !== "1"); } catch { setOpen(true); } }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const toggle = () => setOpen((o) => { if (!mobile) { try { localStorage.setItem("hodii.side", o ? "1" : "0"); } catch { /* private mode */ } } return !o; });
  const overlay = mobile && open;
  useBackClose(overlay, () => setOpen(false));
  const hiddenAll = mobile;
  const wide = open;
  // The profile card and the logo at the top of the menu: going to the dashboard home closes the phone menu; when you are already
  // on the home page there is nowhere to go, so the same tap opens the menu (and closes it again on a phone if it is already open).
  const homePath = homeTo ? homeTo.to.replace(/\$(\w+)/g, (_m, k: string) => homeTo.params?.[k] ?? "") : null;
  const atHome = !!homePath && path.replace(/\/$/, "") === homePath.replace(/\/$/, "");
  const onHomeTap = (e: { preventDefault: () => void }) => {
    if (onHome) {
      e.preventDefault();
      onHome();
      if (mobile) setOpen(false);
    } else if (atHome) {
      e.preventDefault();
      if (mobile) setOpen((o) => !o);
      else if (!open) { setOpen(true); try { localStorage.setItem("hodii.side", "0"); } catch { /* private mode */ } }
    } else if (mobile) setOpen(false);
  };

  // Phone bottom bar: Menu on the far left (opens the full list), then the first four real pages from the menu with the first one on the far right.
  const pages = groups.flatMap((g) => g.items).filter((it) => !it.sub && !it.danger && (it.to || it.onClick)).slice(0, 4);
  const barItems = pages.length > 1 ? [...pages.slice(1), pages[0]!] : pages;
  // Exactly the look of the main phone tab bar on the other pages.
  const barBtn = "flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[0.7rem] font-medium transition-colors";
  const barOn = `${barBtn} text-primary`;
  const barOff = `${barBtn} text-muted-foreground hover:text-foreground`;
  const ico = (active: boolean) => ({ className: `size-[22px] ${active ? "text-primary" : ""}`, strokeWidth: active ? 2.2 : 1.8, "aria-hidden": true as const });
  const bar_ = useRef<HTMLElement>(null);
  // The real height of the bar goes into --tab-h so the tour pill, compare strip and feedback button float above it and the footer leaves room for it.
  useEffect(() => {
    if (!mobile) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--tab-h", `${bar_.current?.offsetHeight ?? 58}px`);
    set();
    const ro = typeof ResizeObserver !== "undefined" && bar_.current ? new ResizeObserver(set) : null;
    if (ro && bar_.current) ro.observe(bar_.current);
    return () => { ro?.disconnect(); root.style.removeProperty("--tab-h"); };
  }, [mobile]);
  // Desktop: tell the floating guide how wide the menu is so it sits beside it, not on top of it.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-dash", "");
    root.style.setProperty("--dash-side-w", mobile ? "0px" : open ? "16.5rem" : "4.5rem");
    return () => { root.removeAttribute("data-dash"); root.style.removeProperty("--dash-side-w"); };
  }, [mobile, open]);

  const row = (it: SideItem) => {
    if (it.sub) {
      const isOpen = openSub === it.key && wide;
      return (
        <div key={it.key}>
          <button type="button" title={it.label} aria-expanded={isOpen} onClick={() => { if (!wide) { setOpen(true); setOpenSub(it.key); } else setOpenSub(isOpen ? null : it.key); }}
            className={`flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground ${wide ? "" : "justify-center px-0"}`}>
            <it.icon className="size-[19px] shrink-0" aria-hidden />
            {wide && <><span className="truncate">{it.label}</span><ChevronDown className={`ml-auto size-4 transition ${isOpen ? "rotate-180" : ""}`} aria-hidden /></>}
          </button>
          {isOpen && <div className="ml-3 mt-2 space-y-2">
            {it.sub.map((s) => <L key={s.key} to={s.to} {...(s.params ? { params: s.params } : {})} onClick={() => mobile && setOpen(false)} className="pill-soft flex h-10 items-center gap-2 rounded-full bg-card px-2 pr-4 text-sm font-semibold text-foreground" activeProps={{ className: "pill-soft flex h-10 items-center gap-2 rounded-full bg-primary px-2 pr-4 text-sm font-bold text-primary-foreground" }}><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground/[0.06] text-xs font-extrabold">{s.label.slice(0, 1).toUpperCase()}</span><span className="truncate">{s.label}</span></L>)}
          </div>}
        </div>
      );
    }
    if (it.cta) {
      return <L key={it.key} to={it.to} {...(it.params ? { params: it.params } : {})} title={it.label} data-tour={it.tour} onClick={() => mobile && setOpen(false)}
        className={`flex h-11 items-center gap-3 rounded-xl border border-[rgb(var(--t-ov)/0.15)] !bg-[var(--t-bg)] px-3 text-sm font-bold !text-[var(--t-text-hi)] transition hover:border-[rgb(var(--t-ov)/0.40)] active:scale-[.98] ${wide ? "" : "justify-center px-0"}`}><it.icon className="size-[19px] shrink-0" aria-hidden />{wide && <span className="truncate">{it.label}</span>}{!wide && <span className="sr-only">{it.label}</span>}</L>;
    }
    const shape = it.pill ? "rounded-full bg-foreground/[0.06] active:scale-[.98]" : "rounded-xl";
    const base = `relative flex h-11 items-center gap-3 ${shape} px-3 text-sm font-semibold transition ${wide ? "" : "justify-center px-0"} ${it.danger ? "text-red-600 hover:bg-red-50" : it.pill ? "text-muted-foreground hover:bg-foreground/10 hover:text-foreground" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"}`;
    const on = "bg-foreground/10 !text-primary";
    const inner = (
      <>
        <it.icon className="size-[19px] shrink-0" aria-hidden />
        {wide && <span className="truncate">{it.label}</span>}
        {!!it.badge && it.badge > 0 && (wide
          ? <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">{it.badge}</span>
          : <span aria-hidden className="absolute right-2 top-1.5 size-2 rounded-full bg-primary" />)}
        {!wide && <span className="sr-only">{it.label}{it.badge ? `, ${it.badge}` : ""}</span>}
      </>
    );
    if (it.to) {
      return <L key={it.key} to={it.to} {...(it.params ? { params: it.params } : {})} activeOptions={{ exact: !!it.exact }} title={it.label} data-tour={it.tour} onClick={() => mobile && setOpen(false)}
        className={base} activeProps={off(it) ? { className: base } : { className: `${base} ${on}`, "aria-current": "page" }}>{inner}</L>;
    }
    return <button key={it.key} type="button" title={it.label} data-tour={it.tour} aria-current={it.active ? "page" : undefined} onClick={() => { it.onClick?.(); if (mobile) setOpen(false); }} className={`w-full ${base} ${it.active ? on : ""}`}>{inner}</button>;
  };

  return (
    <div className="dash-frame flex min-h-dvh w-full">
      {overlay && <button type="button" aria-label="Close menu" className="fixed inset-0 z-[55] bg-[var(--scrim)]" onClick={() => setOpen(false)} />}
      {/* The spacer keeps the page from jumping when the menu opens over it on a phone. */}
      <div className={`relative shrink-0 transition-[width] duration-300 ${hiddenAll ? "w-0 overflow-hidden" : mobile ? "w-[4.25rem]" : open ? "w-[16.5rem]" : "w-[4.5rem]"}`}>
        <aside aria-label={label} className={`${mobile && !open ? "hidden " : ""}dash-side flex flex-col border-r border-border bg-card/95 backdrop-blur-xl transition-[width] duration-300 ${overlay ? "fixed inset-y-0 left-0 z-[60] w-[17rem] !bg-card shadow-2xl" : "sticky top-0 h-dvh w-full"}`}>
          {!wide && logo && (
          <div className="flex h-16 shrink-0 items-center justify-center border-b border-border">
            <L {...(homeTo ? { to: homeTo.to, ...(homeTo.params ? { params: homeTo.params } : {}) } : { to: "/" })} aria-label="Dashboard home" onClick={onHomeTap} className="flex items-center gap-2 font-extrabold"><HodiiLogo outline size="h-8 w-8" />{wide && <span className="brand-word text-[1.05rem]">{BRAND.name}</span>}</L>
          </div>
          )}
          {wide && <div className="shrink-0 px-3 pb-1 pt-4" onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) onHomeTap(e); }}>{brand}</div>}
          <nav aria-label={label} className="dash-nav min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-2.5 pad-fixed">
            {groups.map((g, i) => g.items.length > 0 && (
              <div key={g.title ?? i} className="space-y-1">
                {g.title && wide && <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">{g.title}</p>}
                {g.items.map(row)}
              </div>
            ))}
            {extra && wide && <div className="space-y-2 pt-1">{extra}</div>}
          </nav>
          <div className="shrink-0 space-y-1 p-2.5">
            {mobile && <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground/[0.08] px-5 text-sm font-bold text-foreground transition hover:bg-foreground/15">
              <X className="size-[19px] shrink-0" aria-hidden />{wide && <span>Close menu</span>}
            </button>}
            <button type="button" onClick={toggle} aria-expanded={open} aria-label={open ? "Collapse menu" : "Expand menu"}
              className={`${mobile ? "hidden " : ""}flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground ${wide ? "" : "justify-center px-0"}`}>
              {open ? <PanelLeftClose className="size-[19px] shrink-0" aria-hidden /> : <PanelLeftOpen className="size-[19px] shrink-0" aria-hidden />}
              {wide && <span>Collapse menu</span>}
            </button>
          </div>
        </aside>
      </div>
      <div className="flex min-w-0 flex-1 flex-col" style={{ ["--site-w" as string]: "100%", ...(mobile ? { paddingBottom: "var(--tab-h, 0px)" } : {}) }}>
        {bar}
        <main id="main" className="dash-main mx-auto w-full max-w-[96rem] flex-1 px-4 pb-6 pt-6 max-lg:pb-8 md:px-8">
          {children}
        </main>
        {footer === "site"
          ? <div className="px-3 md:px-6"><WbFooter /></div>
          : <footer className="px-4 pb-6 text-center text-xs text-muted-foreground md:px-8">© {new Date().getFullYear()} {BRAND.legalName}</footer>}
      </div>
      {mobile && (
        <nav ref={bar_} aria-label={`${label} quick links`} data-floating className="dash-bottombar mobile-tabbar mobile-tabbar-dark fixed inset-x-0 bottom-0 z-[45] flex items-center justify-around border-t border-[rgb(var(--t-ov)/0.1)] bg-[var(--t-bg)] px-1 pb-[env(safe-area-inset-bottom)]">
          <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label="Open menu" data-tour="tab-menu" className={open ? barOn : barOff}><Menu {...ico(open)} />Menu</button>
          {barItems.map((it) => {
            const inner = (active: boolean) => (<><span className="relative"><it.icon {...ico(active)} />{!!it.badge && it.badge > 0 && <span className="absolute -right-3 -top-2 grid min-w-[1.15rem] place-items-center rounded-full bg-[#fbbf24] px-1 text-[0.6rem] font-extrabold leading-[1.1rem] text-black" aria-label={`${it.badge > 99 ? "More than 99" : it.badge} new`}>{it.badge > 99 ? "99+" : it.badge}</span>}</span><span className="max-w-full truncate px-1">{it.label}</span></>);
            return it.to
              ? <L key={it.key} to={it.to} {...(it.params ? { params: it.params } : {})} activeOptions={{ exact: !!it.exact }} className={barOff} activeProps={off(it) ? { className: barOff } : { className: barOn, "aria-current": "page" }}>{({ isActive }: { isActive: boolean }) => inner(isActive && !off(it))}</L>
              : <button key={it.key} type="button" onClick={it.onClick} aria-current={it.active ? "page" : undefined} className={it.active ? barOn : barOff}>{inner(!!it.active)}</button>;
          })}
        </nav>
      )}
    </div>
  );
}
