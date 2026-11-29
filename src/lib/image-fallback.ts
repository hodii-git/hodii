/**
 * Missing or broken photos are swapped for one of FALLBACK_GRADIENTS fixed gradients
 * (defined as .img-fallback[data-fallback] in styles.css). The gradient is picked from
 * the original image address, so the same missing photo always gets the same gradient.
 */
export const FALLBACK_GRADIENTS = 20;

const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export function fallbackIndex(src: string): number {
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % FALLBACK_GRADIENTS;
}

function applyFallback(img: HTMLImageElement) {
  if (img.dataset["fallback"] !== undefined) return;
  const original = img.getAttribute("src") ?? "";
  img.dataset["fallback"] = String(fallbackIndex(original));
  img.classList.add("img-fallback");
  img.removeAttribute("srcset");
  img.alt = "";
  img.src = BLANK;
}

const isBroken = (img: HTMLImageElement) => !img.getAttribute("src") || (img.complete && img.naturalWidth === 0);

/** True once React has taken the element over (it has finished hydrating it). */
const owned = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

/**
 * Installs one page-wide listener; returns a cleanup function.
 * A photo that fails before React has hydrated it is left alone until React owns it. Changing a server-drawn photo first made the
 * browser's version differ from the server's, so React threw the page away and rebuilt it: the reload flicker and the error screen.
 */
export function installImageFallback(): () => void {
  const waiting = new Set<HTMLImageElement>();
  const apply = (img: HTMLImageElement, force = false) => { if (force || owned(img)) { waiting.delete(img); applyFallback(img); } else waiting.add(img); };
  const poll = setInterval(() => waiting.forEach((img) => apply(img)), 250);
  const last = setTimeout(() => waiting.forEach((img) => apply(img, true)), 10_000);
  const onError = (e: Event) => {
    if (e.target instanceof HTMLImageElement) apply(e.target);
  };
  document.addEventListener("error", onError, true);
  // Photos that failed before the page became interactive.
  document.querySelectorAll("img").forEach((img) => isBroken(img) && apply(img));
  // Photos added later with no address at all never fire an error event.
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLImageElement) { if (!n.getAttribute("src")) apply(n); }
        else if (n instanceof HTMLElement) n.querySelectorAll("img:not([src]), img[src='']").forEach((img) => apply(img as HTMLImageElement));
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    document.removeEventListener("error", onError, true);
    observer.disconnect();
    clearInterval(poll);
    clearTimeout(last);
  };
}
