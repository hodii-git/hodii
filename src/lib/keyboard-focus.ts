import { useEffect } from "react";

const TEXTY = /^(text|search|email|tel|url|number|password|)$/i;
const isField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXTY.test(el.type)) || (el instanceof HTMLElement && el.isContentEditable);

/** Room kept between the line being typed on and the top of the on-screen keyboard, so the cursor never sits against it. */
const GAP_BELOW = 14;
/** A field with buttons right under it (a comment box with its Post button) keeps those buttons in view too, up to this far below the field. */
const BUTTONS_BELOW = 72;
/** Room kept above the line, so it never hides under the header or the browser bar. */
const GAP_ABOVE = 96;

const MIRROR_PROPS = [
  "boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontStyle", "fontVariant", "fontWeight", "fontSize", "fontFamily", "lineHeight", "letterSpacing", "textTransform", "textIndent", "wordSpacing", "tabSize",
] as const;

/** Viewport rectangle (top, bottom) of the line the cursor is on. Text areas are measured with a hidden copy; everything else is one line. */
function caretBand(el: HTMLElement): { top: number; bottom: number } {
  const r = el.getBoundingClientRect();
  if (!(el instanceof HTMLTextAreaElement)) return { top: r.top, bottom: r.bottom };
  const cs = getComputedStyle(el);
  const mirror = document.createElement("div");
  const ms = mirror.style;
  ms.position = "absolute"; ms.visibility = "hidden"; ms.top = "0"; ms.left = "-9999px"; ms.whiteSpace = "pre-wrap"; ms.overflowWrap = "break-word"; ms.height = "auto";
  for (const p of MIRROR_PROPS) ms[p] = cs[p];
  mirror.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const marker = document.createElement("span"); marker.textContent = "\u200b"; mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const line = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.4;
  const y = marker.offsetTop - el.scrollTop + (parseFloat(cs.borderTopWidth) || 0);
  document.body.removeChild(mirror);
  const top = r.top + Math.min(Math.max(y, 0), r.height - line);
  return { top, bottom: top + line };
}

/** Nearest ancestor that can scroll (a sheet or popup); the page itself when there is none. */
function scroller(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== document.body && p !== document.documentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
    p = p.parentElement;
  }
  return null;
}

/**
 * Keeps the text being typed visible and comfortably clear of the on-screen keyboard on every page and input:
 * on focus, when the keyboard finishes opening, while typing (the cursor moves down as a text box grows) and when the cursor moves.
 * Also publishes the keyboard height as --kb and sets data-kb on <html> so the CSS can add room at the bottom of the page.
 */
export function useKeyboardSafeFocus() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    let active: HTMLElement | null = null;
    let raf = 0;

    let last = "";
    let mraf = 0;
    let settle = 0;
    const apply = () => {
      mraf = 0;
      if (!vv) return;
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const open = kb > 120;
      // One write per frame, and only when something changed, so the layout is never touched twice for the same keyboard state.
      const key = open ? `${Math.round(kb)}|${Math.round(vv.offsetTop)}` : "closed";
      if (key === last) return;
      last = key;
      root.style.setProperty("--kb", open ? `${Math.round(kb)}px` : "0px");
      root.style.setProperty("--vv-top", open ? `${Math.round(vv.offsetTop)}px` : "0px");
      if (open) root.dataset["kb"] = "open"; else delete root.dataset["kb"];
    };
    const measure = () => { if (!mraf) mraf = requestAnimationFrame(apply); };

    const reveal = () => {
      const el = active; if (!el || !document.contains(el)) return;
      const h = vv?.height ?? window.innerHeight, top = vv?.offsetTop ?? 0;
      const visibleTop = top + GAP_ABOVE * 0.6, visibleBottom = top + h - GAP_BELOW;
      const r = el.getBoundingClientRect();
      // A short field must be fully in view; a tall one only needs the line the cursor is on.
      const form = el.closest("form")?.getBoundingClientRect();
      const withButtons = form ? Math.min(Math.max(form.bottom, r.bottom), r.bottom + BUTTONS_BELOW) : r.bottom;
      const band = r.height <= (h - GAP_BELOW - GAP_ABOVE) * 0.5 ? { top: r.top, bottom: withButtons } : caretBand(el);
      let by = 0;
      if (band.bottom > visibleBottom) by = band.bottom - visibleBottom;
      else if (band.top < visibleTop) by = band.top - visibleTop;
      if (Math.abs(by) < 2) return;
      const s = scroller(el);
      if (s) s.scrollBy({ top: by, behavior: "auto" }); else window.scrollBy({ top: by, behavior: "auto" });
    };
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(reveal); };

    const onFocus = (e: FocusEvent) => {
      if (!isField(e.target)) return;
      active = e.target; measure();
      // The keyboard animates open: one check right away and one when it has settled (the viewport listener below also checks once it stops moving).
      setTimeout(reveal, 80); setTimeout(reveal, 420);
    };
    const onBlur = () => { active = null; };
    const onInput = (e: Event) => { if (e.target === active) soon(); };
    const onSelection = () => { if (active && document.activeElement === active) soon(); };
    const onViewport = () => { measure(); clearTimeout(settle); settle = window.setTimeout(reveal, 110); };

    measure();
    document.addEventListener("focusin", onFocus); document.addEventListener("focusout", onBlur);
    document.addEventListener("input", onInput, true); document.addEventListener("selectionchange", onSelection);
    vv?.addEventListener("resize", onViewport); vv?.addEventListener("scroll", measure);
    window.addEventListener("orientationchange", onViewport);
    return () => {
      cancelAnimationFrame(raf); cancelAnimationFrame(mraf); clearTimeout(settle);
      document.removeEventListener("focusin", onFocus); document.removeEventListener("focusout", onBlur);
      document.removeEventListener("input", onInput, true); document.removeEventListener("selectionchange", onSelection);
      vv?.removeEventListener("resize", onViewport); vv?.removeEventListener("scroll", measure);
      window.removeEventListener("orientationchange", onViewport);
      root.style.removeProperty("--kb"); root.style.removeProperty("--vv-top"); delete root.dataset["kb"];
    };
  }, []);
}
