/**
 * "Recommended for you": a taste profile built from what a person did, and a scorer that ranks listings against it.
 *
 * It is a hybrid recommender, all of it pure functions so it can be tested without a database:
 *  - Content-based: every action (viewing, saving, calling, enquiring, searching) leaves a weighted trace on the listing's attributes
 *    (type, place, price, bedrooms, features, agency). Traces fade with a half-life, so recent interest counts most.
 *  - Collaborative: "people who looked at what you looked at also looked at this" arrives as a count per listing and is added on top.
 *  - Re-ranking: a diversity pass (maximal marginal relevance) stops one area, type or agency filling the whole shelf, and a few slots
 *    are kept for exploration so the profile can widen instead of locking in.
 * Paid visibility stays, but as a small, capped nudge that never beats a good personal fit.
 */

export type SignalKind = "view" | "share" | "save" | "unsave" | "phone_reveal" | "whatsapp_click" | "enquiry" | "compare" | "search" | "saved_search";

/** How much one action says about what the person wants. A call or an enquiry says far more than a glance. */
export const KIND_WEIGHT: Record<SignalKind, number> = {
  view: 1, share: 2.5, compare: 2.5, save: 4, unsave: -2, whatsapp_click: 4.5, phone_reveal: 5, enquiry: 6, search: 1.6, saved_search: 3,
};
export const HALF_LIFE_DAYS = 21;
/** Below this much accumulated interest the profile is too thin to trust, and the shelf falls back to popular listings. */
export const MIN_MASS = 5;

export type ItemFacets = {
  id: string;
  listingType: string | null;
  propertyType: string | null;
  countySlug: string | null;
  areaSlug: string | null;
  priceKes: number | null;
  bedrooms: number | null;
  features: string[];
  agencyId: string | null;
};
export type Candidate = ItemFacets & {
  publishedAt: number | null;
  photos: number;
  verified: boolean;
  tier: "none" | "silver" | "gold";
  views: number;
  /** Other places label for a reason: the display names, so the explanation can read naturally. */
  areaName?: string | null;
  typeLabel?: string | null;
};
export type Signal = { kind: SignalKind; at: number; item: Partial<ItemFacets> & { id?: string } };

type Dist = Map<string, number>;
export type Taste = {
  mass: number;
  listingType: Dist; propertyType: Dist; area: Dist; county: Dist; feature: Dist; agency: Dist;
  bedrooms: Map<number, number>;
  /** Weighted mean and spread of ln(price), per listing type: rent and sale prices live in different worlds. */
  price: Map<string, { w: number; mean: number; sd: number }>;
  /** What the person already looked at (count) and acted on, so the shelf does not hand it back. */
  seen: Map<string, { views: number; acted: boolean }>;
};

const DAY = 86_400_000;
export const decay = (ageMs: number, halfLifeDays = HALF_LIFE_DAYS) => Math.pow(0.5, Math.max(0, ageMs) / DAY / halfLifeDays);
const bump = (m: Dist, k: string | null | undefined, w: number) => { if (k) m.set(k, (m.get(k) ?? 0) + w); };
export const areaKey = (county: string | null | undefined, area: string | null | undefined) => (area ? `${county ?? ""}/${area}` : null);

export function emptyTaste(): Taste {
  return { mass: 0, listingType: new Map(), propertyType: new Map(), area: new Map(), county: new Map(), feature: new Map(), agency: new Map(), bedrooms: new Map(), price: new Map(), seen: new Map() };
}

/** Repeating the same action on the same listing adds less each time (1, .5, .25, then nothing), so one obsessive refresh cannot define a person. */
const REPEAT = [1, 0.5, 0.25];

export function buildTaste(signals: readonly Signal[], now = Date.now()): Taste {
  const t = emptyTaste();
  const counts = new Map<string, number>();
  const priceAcc = new Map<string, { w: number; s: number; s2: number }>();
  const ordered = [...signals].sort((a, b) => a.at - b.at);
  for (const s of ordered) {
    const base = KIND_WEIGHT[s.kind];
    const key = `${s.item.id ?? ""}|${s.kind}`;
    const n = s.item.id ? (counts.get(key) ?? 0) : 0;
    if (s.item.id) counts.set(key, n + 1);
    const w = base * (n < REPEAT.length ? REPEAT[n]! : 0) * decay(now - s.at);
    if (w === 0) continue;
    const i = s.item;
    t.mass += Math.max(0, w);
    bump(t.listingType, i.listingType, w); bump(t.propertyType, i.propertyType, w);
    bump(t.county, i.countySlug, w); bump(t.area, areaKey(i.countySlug, i.areaSlug), w);
    bump(t.agency, i.agencyId, w);
    for (const f of i.features ?? []) bump(t.feature, f, w / Math.max(3, (i.features ?? []).length) * 3);
    if (i.bedrooms !== null && i.bedrooms !== undefined) t.bedrooms.set(i.bedrooms, (t.bedrooms.get(i.bedrooms) ?? 0) + w);
    if (i.priceKes && i.priceKes > 0 && i.listingType && w > 0) {
      const a = priceAcc.get(i.listingType) ?? { w: 0, s: 0, s2: 0 }; const x = Math.log(i.priceKes);
      a.w += w; a.s += w * x; a.s2 += w * x * x; priceAcc.set(i.listingType, a);
    }
    if (i.id && (s.kind === "view" || s.kind === "save" || s.kind === "phone_reveal" || s.kind === "whatsapp_click" || s.kind === "enquiry" || s.kind === "compare" || s.kind === "share")) {
      const prev = t.seen.get(i.id) ?? { views: 0, acted: false };
      t.seen.set(i.id, { views: prev.views + (s.kind === "view" ? 1 : 0), acted: prev.acted || s.kind === "enquiry" || s.kind === "save" || s.kind === "phone_reveal" || s.kind === "whatsapp_click" });
    }
    if (s.kind === "unsave" && i.id) { const prev = t.seen.get(i.id); if (prev) t.seen.set(i.id, { ...prev, acted: false }); }
  }
  for (const [type, a] of priceAcc) {
    const mean = a.s / a.w; const variance = Math.max(0, a.s2 / a.w - mean * mean);
    t.price.set(type, { w: a.w, mean, sd: Math.max(0.3, Math.sqrt(variance)) });
  }
  return t;
}

/** A category's weight as a share of its most-liked value: the favourite is 1, a value never touched is 0. */
function rel(m: Dist, k: string | null | undefined): number {
  if (!k || m.size === 0) return 0;
  let max = 0; for (const v of m.values()) if (v > max) max = v;
  return max > 0 ? Math.max(0, (m.get(k) ?? 0)) / max : 0;
}
const total = (m: Dist | Map<number, number>) => { let s = 0; for (const v of m.values()) s += Math.max(0, v); return s; };

export const LAMBDA = { listing: 0.14, type: 0.2, area: 0.15, county: 0.06, beds: 0.09, price: 0.16, features: 0.1, agency: 0.1 } as const;
export type Dim = keyof typeof LAMBDA;

export type Fit = { fit: number; parts: Record<Dim, number>; known: Dim[] };

/** How well one listing matches a taste, 0 to 1, from the dimensions the profile actually knows about. */
export function fitOf(t: Taste, c: ItemFacets): Fit {
  const parts = { listing: 0, type: 0, area: 0, county: 0, beds: 0, price: 0, features: 0, agency: 0 } as Record<Dim, number>;
  const known: Dim[] = [];
  const use = (d: Dim, has: boolean, v: number) => { if (has) { parts[d] = Math.min(1, Math.max(0, v)); known.push(d); } };
  use("listing", t.listingType.size > 0, rel(t.listingType, c.listingType));
  use("type", t.propertyType.size > 0, rel(t.propertyType, c.propertyType));
  use("area", t.area.size > 0, rel(t.area, areaKey(c.countySlug, c.areaSlug)));
  use("county", t.county.size > 0, rel(t.county, c.countySlug));
  if (t.bedrooms.size > 0 && c.bedrooms !== null) {
    const tot = total(t.bedrooms); let s = 0;
    for (const [b, w] of t.bedrooms) s += (w / tot) * Math.exp(-((b - c.bedrooms) ** 2) / 2);
    use("beds", true, s / Math.max(...[...t.bedrooms.values()].map((w) => w / tot), 0.0001));
  }
  const pf = c.listingType ? t.price.get(c.listingType) : undefined;
  if (pf && c.priceKes && c.priceKes > 0) use("price", true, Math.exp(-((Math.log(c.priceKes) - pf.mean) ** 2) / (2 * pf.sd * pf.sd)));
  if (t.feature.size > 0 && c.features.length > 0) {
    let s = 0; for (const f of c.features) s += rel(t.feature, f);
    use("features", true, s / 4);
  } else if (t.feature.size > 0) use("features", true, 0);
  use("agency", t.agency.size > 0, rel(t.agency, c.agencyId));
  let num = 0, den = 0; for (const d of known) { num += LAMBDA[d] * parts[d]; den += LAMBDA[d]; }
  return { fit: den > 0 ? num / den : 0, parts, known };
}

export type Scored = { item: Candidate; score: number; fit: number; reason: Reason | null };
/** Why a listing was picked: the strongest thing it shares with the person's history. */
export type Reason = { dim: Dim | "collab"; value: string | null };

export type ScoreOptions = { now?: number; collab?: ReadonlyMap<string, number>; includeSeen?: boolean };

export function scoreCandidate(t: Taste, c: Candidate, o: ScoreOptions = {}): Scored | null {
  const now = o.now ?? Date.now();
  const seen = t.seen.get(c.id);
  if (!o.includeSeen && seen?.acted) return null;
  const { fit, parts, known } = fitOf(t, c);
  const ageDays = c.publishedAt ? Math.max(0, (now - c.publishedAt) / DAY) : 60;
  const freshness = 0.8 + 0.2 * Math.exp(-ageDays / 30);
  const quality = 0.85 + 0.15 * Math.min(1, c.photos / 8) + (c.verified ? 0.05 : 0);
  const popularity = 0.06 * Math.min(1, Math.log1p(Math.max(0, c.views)) / Math.log(500));
  const collabCount = o.collab?.get(c.id) ?? 0;
  const collab = 0.12 * Math.min(1, Math.log1p(collabCount) / Math.log(10));
  const paid = c.tier === "gold" ? 0.03 : c.tier === "silver" ? 0.015 : 0;
  const seenMult = !seen ? 1 : seen.views >= 3 ? 0.3 : 0.65;
  const score = (fit * freshness * quality + popularity + collab + paid) * seenMult;
  // The reason is the dimension that contributed most among those where the person has shown a clear preference.
  let best: Dim | null = null, bestV = 0;
  for (const d of known) { const v = LAMBDA[d] * parts[d]; if (parts[d] >= 0.6 && v > bestV) { best = d; bestV = v; } }
  const reason: Reason | null = best ? { dim: best, value: reasonValue(best, c) } : collabCount > 0 ? { dim: "collab", value: null } : null;
  return { item: c, score, fit, reason };
}

function reasonValue(d: Dim, c: Candidate): string | null {
  switch (d) {
    case "type": return c.typeLabel ?? c.propertyType;
    case "area": return c.areaName ?? c.areaSlug;
    case "county": return c.countySlug;
    case "listing": return c.listingType;
    case "beds": return c.bedrooms === null ? null : String(c.bedrooms);
    default: return null;
  }
}

const sim = (a: ItemFacets, b: ItemFacets) =>
  0.5 * (a.areaSlug && a.areaSlug === b.areaSlug ? 1 : 0) + 0.3 * (a.propertyType && a.propertyType === b.propertyType ? 1 : 0) + 0.2 * (a.agencyId && a.agencyId === b.agencyId ? 1 : 0);

export type RecommendOptions = ScoreOptions & { limit?: number; diversity?: number; maxPerAgency?: number; explore?: number; seed?: number };

/** Small, stable pseudo-random in [0,1) from a string, so exploration picks do not jump about on every refresh. */
export function stable(id: string, seed = 0): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10_000) / 10_000;
}

/**
 * The ranked shelf. Takes the best fits, then re-ranks for variety, and keeps a few slots for things slightly off the beaten path.
 */
export function recommend(t: Taste, pool: readonly Candidate[], o: RecommendOptions = {}): Scored[] {
  const limit = o.limit ?? 12, lambda = o.diversity ?? 0.35, maxAgency = o.maxPerAgency ?? 3;
  const scored = pool.map((c) => scoreCandidate(t, c, o)).filter((s): s is Scored => s !== null).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  const exploreSlots = Math.min(limit - 1, Math.round(limit * (o.explore ?? 0.15)));
  const mainSlots = limit - exploreSlots;
  const picked: Scored[] = []; const agencyCount = new Map<string, number>();
  const rest = scored.slice(0, Math.max(limit * 6, 60));
  while (picked.length < mainSlots && rest.length) {
    let bestI = -1, bestV = -Infinity;
    for (let i = 0; i < rest.length; i++) {
      const r = rest[i]!; const ag = r.item.agencyId;
      if (ag && (agencyCount.get(ag) ?? 0) >= maxAgency) continue;
      const penalty = picked.reduce((m, p) => Math.max(m, sim(r.item, p.item)), 0);
      const v = r.score - lambda * penalty * Math.max(0.05, r.score);
      if (v > bestV) { bestV = v; bestI = i; }
    }
    if (bestI < 0) break;
    const [p] = rest.splice(bestI, 1); picked.push(p!);
    if (p!.item.agencyId) agencyCount.set(p!.item.agencyId, (agencyCount.get(p!.item.agencyId) ?? 0) + 1);
  }
  if (exploreSlots > 0) {
    const used = new Set(picked.map((p) => p.item.id));
    const areas = new Set(picked.map((p) => p.item.areaSlug));
    // Exploration: well-liked listings in places the shelf does not already cover, picked by a stable hash so the order holds still.
    const pool2 = scored.filter((s) => !used.has(s.item.id) && !areas.has(s.item.areaSlug) && s.item.views >= 0)
      .sort((a, b) => (stable(b.item.id, o.seed ?? 0) + Math.log1p(b.item.views) / 10) - (stable(a.item.id, o.seed ?? 0) + Math.log1p(a.item.views) / 10));
    for (const s of pool2.slice(0, exploreSlots)) picked.push({ ...s, reason: null });
  }
  // Never return a short shelf when there are still good listings: top up in score order.
  if (picked.length < limit) {
    const used = new Set(picked.map((p) => p.item.id)); const agencies = new Map<string, number>();
    for (const p of picked) if (p.item.agencyId) agencies.set(p.item.agencyId, (agencies.get(p.item.agencyId) ?? 0) + 1);
    for (const s of scored) {
      if (picked.length >= limit) break;
      if (used.has(s.item.id)) continue;
      const ag = s.item.agencyId; if (ag && (agencies.get(ag) ?? 0) >= maxAgency) continue;
      picked.push(s); used.add(s.item.id); if (ag) agencies.set(ag, (agencies.get(ag) ?? 0) + 1);
    }
  }
  return picked.slice(0, limit);
}

/** Is there enough of a history to personalise, or should the shelf show what is popular instead? */
export const isCold = (t: Taste) => t.mass < MIN_MASS;
