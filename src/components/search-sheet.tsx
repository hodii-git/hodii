import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBackClose } from "@/hooks/use-back-close";
import { createPortal } from "react-dom";
import { RotateCcw, Sparkles, X } from "lucide-react";
import { setSheet, useSheetOpen } from "@/lib/search-sheet";

/**
 * Wraps the search card. On desktop it is just the card (and Ask AI opens it as a centred popup, sized like the filters popup).
 * On a phone it is hidden until the search bar (or the bottom bar's Search icon) opens it, then it slides up from the bottom and rests on the bottom bar.
 * The card stays mounted, so what was typed, picked or chatted is never lost by closing it.
 */
export function SearchSheet({ children, ai = false, keepHeight = false, onNew }: { children: ReactNode; ai?: boolean; /** Starts a fresh AI search. Shown beside the close button while the AI chat is open. */ onNew?: () => void; /** There is an active chat or filters that have not been reset: the sheet then reopens at the height the person left it. */ keepHeight?: boolean }) {
  const open = useSheetOpen();
  useBackClose(open, () => setSheet(false));
  const box = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  // While a box inside the sheet has the cursor the keyboard is up: the sheet then sits right on the keyboard, with no room kept for the bottom bar.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el || !open) { setTyping(false); return; }
    const field = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])") || t.isContentEditable);
    const on = (e: FocusEvent) => { if (field(e.target)) setTyping(true); };
    const off = (e: FocusEvent) => { if (!field(e.relatedTarget)) setTyping(false); };
    el.addEventListener("focusin", on); el.addEventListener("focusout", off);
    return () => { el.removeEventListener("focusin", on); el.removeEventListener("focusout", off); };
  }, [open]);
  const drag = useRef<{ y: number; h: number } | null>(null);
  // The default height is whatever fits the content (the CSS gives the sheet no fixed height). Closing the sheet drops any dragged height, so it always reopens that way and the user can drag it again.
  // The exception is an active chat or filters that were not reset: then it keeps the height it was left at.
  useEffect(() => { if (!open && !keepHeight) setH(null); }, [open, keepHeight]);
  // Switching into or out of Ask AI also starts from the default height.
  useEffect(() => { setH(null); }, [ai]);
  /** Drag the handle: pull down to shrink the sheet and see more listings, pull up to grow it. */
  /** The sheet is never taller than 650px, however tall the screen is. */
  const limits = () => { const cs = getComputedStyle(document.documentElement); const tab = parseFloat(cs.getPropertyValue("--tab-h")) || 0; const kb = parseFloat(cs.getPropertyValue("--kb")) || 0; return [140, Math.min(650, Math.max(220, Math.round(window.innerHeight - Math.max(tab, kb) - 96)))] as const; };
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  return (
    <div ref={anchor} className="m-anchor">
    <div ref={box} className="m-sheet" style={h && open ? { height: h, maxHeight: "none" } : undefined} data-open={open ? "true" : undefined} data-typing={open && typing ? "true" : undefined} data-ai={ai ? "true" : undefined} role={open ? "dialog" : undefined} aria-label={open ? "Search" : undefined}>
      <div className="m-grab" aria-hidden
        onPointerDown={(e) => { drag.current = { y: e.clientY, h: box.current?.offsetHeight ?? 300 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; const [lo, hi] = limits(); setH(Math.min(hi, Math.max(lo, d.h + (d.y - e.clientY)))); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      <div className="m-sheet-bar">
        <span className="flex items-center gap-2 text-base font-extrabold">{ai && <Sparkles className="ai-star size-5" aria-hidden />}{ai ? "AI search" : "Search"}</span>
        <span className="flex items-center gap-1.5">
          {ai && onNew && <button type="button" onClick={onNew} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muted-foreground transition hover:bg-foreground/10 hover:text-foreground"><RotateCcw className="size-3.5" aria-hidden />New search</button>}
          <button type="button" onClick={() => setSheet(false)} aria-label="Close search" className="close-circle"><X className="h-4 w-4" aria-hidden /></button>
        </span>
      </div>
      {children}
      {open && typeof document !== "undefined" && createPortal(<div aria-hidden className="m-sheet-scrim" onClick={() => setSheet(false)} />, document.body)}
    </div>
    </div>
  );
}
