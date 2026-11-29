/**
 * Scrolls the card an anchor id belongs to into view, leaving room for any fixed or sticky header.
 * Ids often sit on a card's heading; scrolling to the whole card keeps its top edge visible, and
 * measuring the real header height means nothing slides underneath it on phones.
 * Returns false when no element has that id (or it is not on screen), so callers can fall back.
 */
export function scrollToId(id: string, opts: { focusInput?: boolean; block?: "start" | "center"; exact?: boolean } = {}): boolean {
  if (typeof document === "undefined") return false;
  const el = document.getElementById(id);
  if (!el) return false;
  const card = opts.exact ? el : (el.closest<HTMLElement>("section, aside, form") ?? el);
  const rect = card.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false; // hidden at this screen size
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let top = rect.top + window.scrollY;
  if (opts.block === "center") {
    top -= Math.max(0, (window.innerHeight - rect.height) / 2);
  } else {
    let offset = 0;
    document.querySelectorAll<HTMLElement>("header, [data-floating]").forEach((h) => {
      const pos = getComputedStyle(h).position;
      const r = h.getBoundingClientRect();
      if ((pos === "fixed" || pos === "sticky") && r.top <= 1 && r.bottom > 0 && r.bottom < window.innerHeight / 2) offset = Math.max(offset, r.bottom);
    });
    top -= offset + 12;
  }
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
  if (opts.focusInput) window.setTimeout(() => card.querySelector<HTMLElement>("input,textarea")?.focus({ preventScroll: true }), 350);
  return true;
}
