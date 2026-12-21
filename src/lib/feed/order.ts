import { stable } from "@/lib/feed/taste";

export type Orderable = { id: string; tier: "none" | "silver" | "gold" };

export const TIER_BOOST = { none: 0, silver: 0.15, gold: 0.3 } as const;

/**
 * Puts a shelf in order. `items` arrive best-first by the shelf's own measure (most popular, newest, cheapest...).
 * Silver and Gold listings get a lift so paying for visibility still shows, but a cap on their share of the shelf keeps
 * it a place to discover homes, not an advert wall. A tiny stable wobble varies ties from day to day.
 */
export function orderShelf<T extends Orderable>(items: readonly T[], o: { limit: number; maxPaidShare?: number; day?: number }): T[] {
  const n = items.length;
  if (n === 0) return [];
  const cap = Math.max(1, Math.ceil(o.limit * (o.maxPaidShare ?? 0.4)));
  const scored = items.map((it, i) => ({ it, score: 1 - i / n + TIER_BOOST[it.tier] + stable(it.id, o.day ?? 0) * 0.04 }));
  scored.sort((a, b) => b.score - a.score || a.it.id.localeCompare(b.it.id));
  const out: T[] = []; const held: T[] = []; let paid = 0;
  for (const { it } of scored) {
    if (out.length >= o.limit) break;
    if (it.tier !== "none") { if (paid >= cap) { held.push(it); continue; } paid++; }
    out.push(it);
  }
  // Too few unpaid listings to fill the shelf: the held ones fill the gap rather than leaving it short.
  for (const it of held) { if (out.length >= o.limit) break; out.push(it); }
  return out;
}
