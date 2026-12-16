import { useEffect, useRef, type ReactNode } from "react";

/**
 * A card that stays on screen below the site header while a long page scrolls past it.
 *
 * Without `collapse` it simply sticks once its whole bottom edge is on screen. With `collapse` (a selector for a child) the card is one
 * piece until the part below that child reaches the header: from then on the child is hidden (the wrapper gets `data-collapsed`, and
 * children react with `group-data-[collapsed]:`), so the card shrinks to just the useful part and that part stays pinned under the header.
 *
 * "Below the header" is the header's real bottom edge, read live: the header changes height as the page scrolls.
 */
export function StickySide({ children, gap = 12, collapse, className = "" }: { children: ReactNode; gap?: number; collapse?: string | undefined; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; const cell = el?.parentElement; if (!el || !cell) return;
    const wide = window.matchMedia("(min-width: 900px)");
    let lead = 0;                                                                   // height of everything above the pinned part, measured while it is showing
    const edge = () => { const h = document.querySelector<HTMLElement>('header[data-tour="search"]'); return Math.max(0, h ? h.getBoundingClientRect().bottom : 0) + gap; };
    const fit = () => {
      if (!wide.matches) { el.removeAttribute("data-collapsed"); el.style.top = ""; return; }
      const edgeY = edge();
      const head = collapse ? el.querySelector<HTMLElement>(collapse) : null;
      let collapsed = el.hasAttribute("data-collapsed");
      const pinned = head?.nextElementSibling as HTMLElement | null | undefined;      // the part that stays; its offsetTop is measured from this wrapper
      if (pinned && !collapsed) lead = pinned.offsetTop;
      if (head && pinned) {
        // Where the pinned part would be if nothing stuck: the cell's own top plus what sits above it. Once that reaches the header, collapse.
        const natural = cell.getBoundingClientRect().top + lead;
        const want = natural <= edgeY + 0.5;
        if (want !== collapsed) { el.toggleAttribute("data-collapsed", want); collapsed = want; }
      }
      const h = el.offsetHeight;
      const top = head && !collapsed ? edgeY - lead : Math.min(edgeY, window.innerHeight - h - 24);
      el.style.top = `${top}px`;
    };
    let raf = 0; const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
    fit();
    const ro = new ResizeObserver(soon); ro.observe(el); const hdr = document.querySelector('header[data-tour="search"]'); if (hdr) ro.observe(hdr);
    window.addEventListener("scroll", soon, { passive: true }); window.addEventListener("resize", soon);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("scroll", soon); window.removeEventListener("resize", soon); };
  }, [gap, collapse]);
  return <div ref={ref} className={`group lg:sticky lg:self-start ${className}`}>{children}</div>;
}
