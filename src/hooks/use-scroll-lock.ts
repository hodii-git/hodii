import { useEffect } from "react";

/**
 * Freezes the page behind an open dropdown, sheet or menu so it can neither scroll nor rubber-band while the list is open.
 * Counted, so two open layers never unlock each other. Scrolling still works inside any element that really has overflow
 * (the option list); everywhere else wheel and touch moves are swallowed. The scrollbar's width is kept as a gutter so the
 * page does not jump sideways on desktop.
 */
let locks = 0;
let saved: { overflow: string; gutter: string; behavior: string } | null = null;

const scrollsInside = (start: EventTarget | null): boolean => {
  let el = start instanceof Element ? start : null;
  while (el && el !== document.documentElement) {
    const s = getComputedStyle(el);
    if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
    el = el.parentElement;
  }
  return false;
};
const block = (e: Event) => { if (!scrollsInside(e.target)) e.preventDefault(); };

function lock() {
  if (locks++ > 0) return;
  const de = document.documentElement;
  saved = { overflow: de.style.overflow, gutter: de.style.scrollbarGutter, behavior: de.style.overscrollBehavior };
  if (window.innerWidth > de.clientWidth) de.style.scrollbarGutter = "stable";
  de.style.overflow = "hidden";
  de.style.overscrollBehavior = "none";
  document.addEventListener("touchmove", block, { passive: false });
  document.addEventListener("wheel", block, { passive: false });
}
function unlock() {
  if (--locks > 0) return;
  locks = 0;
  const de = document.documentElement;
  if (saved) { de.style.overflow = saved.overflow; de.style.scrollbarGutter = saved.gutter; de.style.overscrollBehavior = saved.behavior; saved = null; }
  document.removeEventListener("touchmove", block);
  document.removeEventListener("wheel", block);
}

export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    lock();
    return unlock;
  }, [active]);
}
