/**
 * One reshuffle number (0-11) for a whole visit.
 *
 * The default "best match" order gets a gentle reshuffle so the same listings are not first for everybody. The number used to be drawn
 * again every time the home page's loader ran, and it runs on every filter change, every page change and every Back press, so the very
 * same search came back in a different order. Now it is drawn once per visit (one full page load) and reused for every search, page and
 * Back step in it. A refresh or a new visit still draws a fresh one.
 */
let current: number | undefined;

const draw = () => Math.floor(Math.random() * 12);

/** The seed for this visit. On the server every request is its own visit, so it draws its own (nothing is shared between visitors). */
export function visitSeed(): number {
  if (typeof window === "undefined") return draw();
  current ??= draw();
  return current;
}

/** The browser's first page came from the server with the server's seed; keep using that one for the rest of the visit. */
export function adoptVisitSeed(seed: number | undefined): void {
  if (typeof window !== "undefined" && current === undefined && seed !== undefined) current = seed;
}
