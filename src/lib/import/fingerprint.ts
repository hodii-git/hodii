/**
 * Finding the same property twice. A portal listing is already unique by its source id (database index), but the same property can still appear
 * more than once: an agency posts it under two portal ids, a listing is cloned and saved again, or an old run saved it before that index existed.
 * Two properties are the same listing when they belong to one agency, are the same kind of deal at the same price, and either
 *   - "certain": share at least half of the smaller photo set (the same photos are the same property), or
 *   - "probable": have no photos to compare but identical type, bedrooms, bathrooms, place and title.
 * Only "certain" matches are ever removed automatically. Distinct units of one block (same price, same specs, different photos) stay apart.
 */
export type FpDoc = {
  _id: string; agencyId: string; listingType: string; propertyType?: string | null; title?: string | null;
  price?: { amountKes?: number | null; amount?: number | null } | null;
  details?: { bedrooms?: number | null; bathrooms?: number | null } | null;
  location?: { areaSlug?: string | null; countySlug?: string | null } | null;
  images?: { url?: string | null }[] | null;
};
export type Match = "certain" | "probable";

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A photo's identity: its address without the query string, so a resized or re-signed copy still matches. */
export const photoKey = (url: string | null | undefined): string => { const u = (url ?? "").trim(); const i = u.indexOf("?"); return (i >= 0 ? u.slice(0, i) : u).toLowerCase(); };
export const photoSet = (d: FpDoc): Set<string> => new Set((d.images ?? []).map((i) => photoKey(i.url)).filter(Boolean));
export const priceOf = (d: FpDoc): number | null => { const v = d.price?.amountKes ?? d.price?.amount ?? null; return v && v > 0 ? Math.round(v) : null; };
/** The bucket two properties must share before they are even compared. */
export const bucketKey = (d: FpDoc): string | null => { const p = priceOf(d); return p === null ? null : `${d.agencyId}|${d.listingType}|${p}`; };
const specKey = (d: FpDoc) => [d.propertyType ?? "", d.details?.bedrooms ?? "", d.details?.bathrooms ?? "", d.location?.areaSlug ?? d.location?.countySlug ?? "", norm(d.title)].join("|");

export function compare(a: FpDoc, b: FpDoc): Match | null {
  if (a._id === b._id || bucketKey(a) === null || bucketKey(a) !== bucketKey(b)) return null;
  const pa = photoSet(a), pb = photoSet(b);
  if (pa.size && pb.size) {
    let shared = 0; for (const k of pa) if (pb.has(k)) shared++;
    return shared >= 1 && shared / Math.min(pa.size, pb.size) >= 0.5 ? "certain" : null;
  }
  return norm(a.title) && specKey(a) === specKey(b) ? "probable" : null;
}

/** Existing properties, searchable by bucket. add() as you go so a run also cannot create two copies within itself. */
export class DedupeIndex {
  private buckets = new Map<string, FpDoc[]>();
  add(d: FpDoc) { const k = bucketKey(d); if (k) { const l = this.buckets.get(k); l ? l.push(d) : this.buckets.set(k, [d]); } }
  find(d: FpDoc, minimum: Match = "certain"): { doc: FpDoc; match: Match } | null {
    let probable: FpDoc | null = null;
    for (const o of this.buckets.get(bucketKey(d) ?? "") ?? []) {
      const m = compare(d, o);
      if (m === "certain") return { doc: o, match: m };
      if (m === "probable" && !probable) probable = o;
    }
    return probable && minimum === "probable" ? { doc: probable, match: "probable" } : null;
  }
  /** Every group of two or more, with the strongest evidence that links them. */
  groups(): { members: FpDoc[]; match: Match }[] {
    const all = [...this.buckets.values()].flat(); const parent = new Map<string, string>(), strong = new Map<string, boolean>();
    const root = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
    for (const d of all) parent.set(d._id, d._id);
    for (const list of this.buckets.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const m = compare(list[i]!, list[j]!); if (!m) continue;
      const ra = root(list[i]!._id), rb = root(list[j]!._id); if (ra !== rb) { parent.set(ra, rb); strong.set(rb, (strong.get(ra) ?? false) || (strong.get(rb) ?? false)); }
      if (m === "certain") strong.set(root(list[i]!._id), true);
    }
    const out = new Map<string, FpDoc[]>(); for (const d of all) { const r = root(d._id); (out.get(r) ?? out.set(r, []).get(r)!).push(d); }
    return [...out.entries()].filter(([, m]) => m.length > 1).map(([r, members]) => ({ members, match: (strong.get(r) ? "certain" : "probable") as Match }));
  }
}

/** Which copy to keep: one a person made or edited over a scraped one, published over draft, the one people have used, more photos, then the oldest. */
export type Rank = FpDoc & { status?: string; source?: { kind?: string } | null; stats?: { views?: number; saves?: number; enquiries?: number } | null; createdAt?: Date | string | null };
export function keeper<T extends Rank>(members: T[]): T {
  const score = (d: T) => (d.source?.kind && d.source.kind !== "scraper" ? 1e9 : 0) + (d.status === "published" ? 1e8 : 0)
    + ((d.stats?.enquiries ?? 0) * 1000 + (d.stats?.saves ?? 0) * 100 + (d.stats?.views ?? 0)) * 10 + (d.images?.length ?? 0);
  return [...members].sort((a, b) => score(b) - score(a) || +new Date(a.createdAt ?? 0) - +new Date(b.createdAt ?? 0) || a._id.localeCompare(b._id))[0]!;
}
