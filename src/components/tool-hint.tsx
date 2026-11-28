import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A small label for a toolbar button, shown on hover, tap or long press. It is drawn in a portal with fixed positioning and clamped to the
 * screen, so a row that scrolls sideways, a sticky header or a rounded photo can never clip it. It sits under the button, or above when there is no room.
 * A long press shows the label without also pressing the button.
 */
export function useToolHint(text: string) {
  const [on, setOn] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const long = useRef(false);
  const target = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useEffect(() => () => { clearTimeout(t.current); clearTimeout(hold.current); }, []);

  const show = (ms = 2200, el?: HTMLElement | null) => { if (el) target.current = el; setOn(true); clearTimeout(t.current); t.current = setTimeout(() => setOn(false), ms); };
  const hide = () => { clearTimeout(t.current); clearTimeout(hold.current); setOn(false); };

  useLayoutEffect(() => {
    if (!on) { setPos(null); return; }
    const h = target.current, b = tip.current;
    if (!h || !b) return;
    const r = h.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, m = 8;
    const w = b.offsetWidth, ht = b.offsetHeight;
    const left = Math.max(m, Math.min(r.left + r.width / 2 - w / 2, vw - w - m));
    let top = r.bottom + 8;
    if (top + ht > vh - m) top = Math.max(m, r.top - ht - 8);
    setPos({ left, top });
  }, [on, text]);

  useEffect(() => {
    if (!on) return;
    const off = () => hide();
    window.addEventListener("scroll", off, { passive: true }); window.addEventListener("resize", off);
    return () => { window.removeEventListener("scroll", off); window.removeEventListener("resize", off); };
  }, [on]);

  const bubble: ReactNode = on && typeof document !== "undefined" ? createPortal(
    <span ref={tip} role="status" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
      className={`pointer-events-none fixed z-[200] max-w-[calc(100vw-16px)] whitespace-nowrap rounded-full border border-white/15 bg-[#141416]/95 px-3 py-1.5 text-[12px] font-semibold text-[#f3ead7] shadow-[0_8px_24px_rgb(0_0_0/0.55)] backdrop-blur-md transition-opacity duration-150 ${pos ? "opacity-100" : "opacity-0"}`}>{text}</span>,
    document.body) : null;

  return {
    show, hide, bubble,
    handlers: {
      onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(2600, e.currentTarget),
      onMouseLeave: hide,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse") return;
        const el = e.currentTarget; long.current = false; clearTimeout(hold.current);
        hold.current = setTimeout(() => { long.current = true; show(2400, el); }, 450);
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse") return; clearTimeout(hold.current); if (!long.current) show(1600, e.currentTarget); },
      onPointerCancel: () => { clearTimeout(hold.current); },
      onClickCapture: (e: React.MouseEvent<HTMLElement>) => { if (long.current) { long.current = false; e.preventDefault(); e.stopPropagation(); } },
      onContextMenu: (e: React.MouseEvent<HTMLElement>) => e.preventDefault(),
    },
  };
}
