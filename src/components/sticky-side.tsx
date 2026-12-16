import { useEffect, useRef, type ReactNode } from "react";

/**
 * A sidebar that stays put only once its whole bottom edge is on screen: it never sticks while its bottom is still below the fold.
 * With `pin` (a selector for one child) only that child stays: the content above it scrolls away under the header and the pinned part
 * settles at `offset`, so a tall card shrinks to just its useful part while you scroll.
 */
export function StickySide({ children, offset = 96, pin, className = "" }: { children: ReactNode; offset?: number; pin?: string | undefined; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => {
      const h = el.offsetHeight;
      const target = pin ? el.querySelector<HTMLElement>(pin) : null;
      // offsetTop is measured from this wrapper (it is the positioned parent), so it is the height of everything above the pinned part
      const lead = target ? target.offsetTop : 0;
      el.style.top = `${Math.min(offset - lead, window.innerHeight - h - 24)}px`;
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, [offset, pin]);
  return <div ref={ref} className={`lg:sticky lg:self-start ${className}`}>{children}</div>;
}
