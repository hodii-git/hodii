import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/hooks/use-scroll-lock";

type Box = { mode: "anchored" | "sheet"; top?: number; bottom?: number; left: number; width: number; maxHeight: number };

const same = (a: Box | null, b: Box) => !!a && a.mode === b.mode && a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.width === b.width && a.maxHeight === b.maxHeight;

/**
 * The open list of a dropdown. It is drawn on top of the page (never inside the filter box), so a clipped or scrolling parent cannot cut it off.
 *
 * - The page behind it is frozen while it is open, so nothing scrolls or shifts under it.
 * - On phones (under 640px) it becomes a bottom sheet with a dimmed backdrop: no anchor maths, no gap, never off-screen, and it rides up above the keyboard.
 * - On larger screens it sits directly under its button (or above when there is no room). Its place is re-measured every frame while it is open,
 *   so it stays glued to the button when the keyboard, a resize or another layer moves things.
 * Do not open one panel inside another: put the list inline instead (see the `inline` option of Pick).
 */
export function FloatingPanel({ anchor, open, onClose, children, minWidth = 192, className = "" }: { anchor: React.RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: ReactNode; minWidth?: number; className?: string }) {
  const [box, setBox] = useState<Box | null>(null);
  useScrollLock(open);

  const place = () => {
    const a = anchor.current; if (!a) return;
    const vv = window.visualViewport;
    const vw = vv?.width ?? window.innerWidth, vh = vv?.height ?? window.innerHeight, vt = vv?.offsetTop ?? 0, vl = vv?.offsetLeft ?? 0;
    // How much of the bottom of the screen the keyboard covers (fixed elements are laid out against the full-height page).
    const covered = Math.max(0, window.innerHeight - (vh + vt));
    const edge = 12, gap = 6;
    let next: Box;
    if (window.innerWidth < 640) {
      next = { mode: "sheet", left: Math.round(vl + 8), width: Math.round(vw - 16), bottom: Math.round(covered + 8), maxHeight: Math.round(Math.min(vh - 24, Math.max(240, vh * 0.72))) };
    } else {
      const r = a.getBoundingClientRect();
      const below = vt + vh - r.bottom - gap - edge, above = r.top - vt - gap - edge;
      const up = below < 220 && above > below;
      const width = Math.round(Math.min(Math.max(r.width, minWidth), vw - edge * 2));
      const left = Math.round(Math.max(vl + edge, Math.min(r.left, vl + vw - width - edge)));
      const room = Math.round(Math.min(Math.max(160, up ? above : below), 480));
      next = up ? { mode: "anchored", bottom: Math.round(window.innerHeight - r.top + gap), left, width, maxHeight: room } : { mode: "anchored", top: Math.round(r.bottom + gap), left, width, maxHeight: room };
    }
    setBox((prev) => (same(prev, next) ? prev : next));
  };

  useLayoutEffect(() => { if (open) place(); else setBox(null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const tick = () => { place(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open || !box || typeof document === "undefined") return null;
  const sheet = box.mode === "sheet";
  return createPortal(
    <>
      <div aria-hidden className={`fixed inset-0 z-[99] touch-none ${sheet ? "animate-in fade-in-0 bg-black/50 duration-150" : ""}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }} />
      <div data-floating data-floating-panel data-sheet={sheet || undefined} style={{ position: "fixed", zIndex: 100, left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.maxHeight }}
        className={`flex flex-col overflow-hidden overscroll-contain glass-menu p-1.5 text-popover-foreground animate-in fade-in-0 duration-150 ${sheet ? "slide-in-from-bottom-4 rounded-3xl" : "rounded-2xl"} ${className}`}>
        {sheet && <span aria-hidden className="mx-auto mb-1 mt-1 h-1 w-9 shrink-0 rounded-full bg-foreground/20" />}
        {children}
      </div>
    </>, document.body);
}
