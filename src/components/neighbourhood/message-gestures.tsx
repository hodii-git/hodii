import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CornerUpLeft } from "lucide-react";

export type MenuItem = { key: string; label: string; icon: ComponentType<{ className?: string }>; danger?: boolean; run: () => void };

const SWIPE = 56;   // how far to drag before it counts
const HOLD_MS = 450; // how long to press before the menu opens
const MAX_PULL = 84;

/**
 * Wraps a chat bubble so nothing sits under it by default.
 * - Tap or long-press: a small pop-up of icons (reply, delete or report) floats beside the bubble.
 * - Swipe left: replies straight away. Swipe right: opens the same pop-up.
 * Vertical scrolling is left alone: only a mostly sideways drag is taken over.
 */
export function MessageGestures({ own, items, onSwipeReply, children }: { own: boolean; items: MenuItem[]; onSwipeReply?: (() => void) | undefined; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState(0);
  const [menu, setMenu] = useState<{ top: number; bottom: number; left: number; right: number } | null>(null);
  const t = useRef({ x: 0, y: 0, axis: "" as "" | "x" | "y", timer: 0, held: false, moved: false });

  const openMenu = () => {
    if (!items.length) return;
    const r = box.current?.getBoundingClientRect();
    if (r) setMenu({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  };
  const clear = () => { window.clearTimeout(t.current.timer); };

  const onTouchStart = (e: React.TouchEvent) => {
    const p = e.touches[0]!; Object.assign(t.current, { x: p.clientX, y: p.clientY, axis: "", held: false, moved: false });
    clear();
    t.current.timer = window.setTimeout(() => { t.current.held = true; navigator.vibrate?.(8); openMenu(); }, HOLD_MS);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const p = e.touches[0]!; const dx = p.clientX - t.current.x, dy = p.clientY - t.current.y;
    if (!t.current.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { t.current.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y"; clear(); }
    if (t.current.axis === "x") { t.current.moved = true; setPull(Math.max(-MAX_PULL, Math.min(MAX_PULL, dx))); }
    else if (t.current.axis === "y") t.current.moved = true;
  };
  const onTouchEnd = () => {
    clear();
    if (t.current.axis === "x") {
      if (pull <= -SWIPE && onSwipeReply) { navigator.vibrate?.(8); onSwipeReply(); }
      else if (pull >= SWIPE) openMenu();
    }
    setPull(0);
  };
  const onClick = () => {
    // A press that was a swipe, a scroll or a long-press has already done its job.
    if (t.current.moved || t.current.held) { t.current.moved = false; t.current.held = false; return; }
    if (menu) setMenu(null); else openMenu();
  };

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const away = (e: Event) => { const el = e.target as HTMLElement | null; if (!el?.closest?.("[data-msg-menu]")) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", esc); window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [menu]);
  useEffect(() => clear, []);

  const hint = Math.min(1, Math.abs(pull) / SWIPE);
  const above = menu ? menu.top > 120 : true;
  return (
    <div ref={box} className="relative select-none" style={{ touchAction: "pan-y", WebkitTouchCallout: "none" }}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={() => { clear(); setPull(0); }}
      onClick={onClick} onContextMenu={(e) => { if (items.length) { e.preventDefault(); openMenu(); } }}>
      {pull < 0 && onSwipeReply && <span aria-hidden className="pointer-events-none absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-muted text-foreground" style={{ opacity: hint, transform: `translateY(-50%) scale(${0.6 + hint * 0.4})` }}><CornerUpLeft className="size-4" /></span>}
      <div style={{ transform: pull ? `translateX(${pull}px)` : undefined, transition: pull ? "none" : "transform .18s ease" }}>{children}</div>
      {menu && createPortal(
        <div data-msg-menu role="menu" aria-label="Message actions" className="fixed z-[80] flex items-center gap-0.5 rounded-full border border-border bg-popover p-1 text-popover-foreground shadow-xl"
          style={{ top: above ? menu.top - 46 : menu.bottom + 6, ...(own ? { right: Math.max(8, window.innerWidth - menu.right) } : { left: Math.max(8, menu.left) }) }}>
          {items.map((it) => { const I = it.icon; return (
            <button key={it.key} type="button" role="menuitem" aria-label={it.label} title={it.label} onClick={(e) => { e.stopPropagation(); setMenu(null); it.run(); }}
              className={`grid size-10 place-items-center rounded-full transition hover:bg-muted ${it.danger ? "text-destructive" : ""}`}><I className="size-[18px]" /></button>
          ); })}
        </div>, document.body)}
    </div>
  );
}
