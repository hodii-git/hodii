/**
 * The home page's shelves, read from the database.
 *
 * Three things happen here and nowhere else:
 *  1. `loadInventory` counts what is live (by type, place and amenity) and `planShelves` turns the counts into a list of shelves.
 *  2. `loadShelf` fills one shelf: listings by popularity, momentum, heat, newness or price, with paid visibility kept (a lift, with a cap),
 *     copies of the same advert removed, and shelves too thin to be worth showing dropped.
 *  3. `loadRecommendations` runs the taste model over what this visitor has actually done.
 * Everything that does not depend on the visitor is cached in memory for a few minutes, because a home page is read far more often than it changes.
 */
import type { Db, Document, Filter } from "mongodb";
import { buildSearchFilter, liveFilter, type SearchParams } from "@/lib/listing-search";
import { CARD_PROJECTION, PAID_NOW, cardsFor } from "@/lib/properties.server";
import { loadAgencyDirectory } from "@/lib/properties.server";
import { listNeighbourhoods } from "@/lib/neighbourhoods.server";
import { listingFingerprint } from "@/lib/similar.server";
import { urlFromParams } from "@/lib/search-url";
import type { PropertyCard } from "@/lib/property-dto";
import { MIN_ITEMS, planShelves, typePlural, type Inventory, type ShelfSpec } from "@/lib/feed/catalog";
import { orderShelf } from "@/lib/feed/order";
import { buildTaste, isCold, recommend, areaKey, type Candidate, type Signal, type SignalKind } from "@/lib/feed/taste";
import { reasonText, shelfSubtitle } from "@/lib/feed/reasons";
import type { AgencyRail, AreaRail, FeedBatch, ListingRail, Rail, RecentSearch, SeeAll } from "@/lib/feed/types";

const DAY = 86_400_000;
const SHELF_SIZE = 12;
const TTL = 10 * 60_000;

/* ───────────────────────────── small cache ───────────────────────────── */

const cache = new Map<string, { at: number; value: unknown }>();
const flights = new Map<string, Promise<unknown>>();
/** Reads through a short in-memory cache. A failed rebuild keeps serving the last good value rather than failing the page. */
async function cached<T>(key: string, ttl: number, build: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;
  const running = flights.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = build().then((v) => { cache.set(key, { at: Date.now(), value: v }); return v; })
    .catch((e) => { if (hit) return hit.value as T; throw e; })
    .finally(() => flights.delete(key));
  flights.set(key, p);
  return p;
}

/** Mongo filters here use string ids; the driver types only know ObjectId, so build them loosely. */
const flt = (f: Record<string, unknown>) => f as unknown as Filter<Document>;
const dayNumber = (now = Date.now()) => Math.floor(now / DAY);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/* ───────────────────────────── inventory ───────────────────────────── */

type Counted<T> = { _id: T; n: number };

export async function loadInventory(db: Db): Promise<Inventory> {
  return cached("feed:inventory", TTL, async () => {
    const now = new Date();
    const cutoff = new Date(now.getTime() - 14 * DAY);
    const [r] = await db.collection("properties").aggregate([
      { $match: liveFilter(now) },
      { $facet: {
        total: [{ $count: "n" }],
        types: [{ $group: { _id: { l: "$listingType", t: "$propertyType" }, n: { $sum: 1 } } }],
        places: [
          { $match: { "location.areaSlug": { $type: "string" }, "location.countyCode": { $type: "number" } } },
          { $group: { _id: { l: "$listingType", t: "$propertyType", cc: "$location.countyCode", cn: "$location.county", as: "$location.areaSlug", an: "$location.areaName" }, n: { $sum: 1 } } },
          { $match: { n: { $gte: MIN_ITEMS } } },
        ],
        features: [{ $unwind: "$features" }, { $group: { _id: { l: "$listingType", f: "$features" }, n: { $sum: 1 } } }],
        negotiable: [{ $match: { "price.negotiable": true } }, { $group: { _id: "$listingType", n: { $sum: 1 } } }],
        counties: [{ $match: { "location.countyCode": { $type: "number" } } }, { $group: { _id: { cc: "$location.countyCode", cn: "$location.county", cs: "$location.countySlug" }, n: { $sum: 1 } } }],
        drops: [{ $match: { "priceHistory.0": { $exists: true }, $expr: { $and: [{ $gt: [{ $arrayElemAt: ["$priceHistory.amount", -1] }, "$price.amount"] }, { $gte: [{ $arrayElemAt: ["$priceHistory.changedAt", -1] }, cutoff] }] } } }, { $count: "n" }],
        furnished: [{ $match: { listingType: "rent", "details.furnishing": "furnished" } }, { $count: "n" }],
      } },
    ]).toArray();
    const f = (r ?? {}) as Record<string, Document[]>;
    const [agencies, areasRated] = await Promise.all([
      db.collection("agencies").countDocuments({ status: "active" }).catch(() => 0),
      listNeighbourhoods(db, { sort: "rating", page: 1 } as never).then((x) => x.total).catch(() => 0),
    ]);
    const n1 = (a?: Document[]) => (a?.[0]?.["n"] as number | undefined) ?? 0;
    return {
      total: n1(f["total"]),
      types: (f["types"] ?? []).map((x) => { const g = x as Counted<{ l: string; t: string }>; return { listingType: g._id.l, propertyType: g._id.t, n: g.n }; }),
      places: (f["places"] ?? []).map((x) => { const g = x as Counted<{ l: string; t: string; cc: number; cn: string; as: string; an: string }>; return { listingType: g._id.l, propertyType: g._id.t, countyCode: g._id.cc, countyName: g._id.cn, areaSlug: g._id.as, areaName: g._id.an, n: g.n }; }),
      features: (f["features"] ?? []).map((x) => { const g = x as Counted<{ l: string; f: string }>; return { listingType: g._id.l, feature: g._id.f, n: g.n }; }),
      negotiable: (f["negotiable"] ?? []).map((x) => { const g = x as Counted<string>; return { listingType: g._id, n: g.n }; }),
      counties: (f["counties"] ?? []).map((x) => { const g = x as Counted<{ cc: number; cn: string; cs: string }>; return { countyCode: g._id.cc, countyName: g._id.cn, countySlug: g._id.cs, n: g.n }; }),
      priceDrops: n1(f["drops"]), furnishedRent: n1(f["furnished"]), agencies, areasRated,
    } satisfies Inventory;
  });
}

/* ───────────────────────────── momentum metrics ───────────────────────────── */

export type Metric = "popular" | "trending" | "hot";
type Metrics = Record<Metric, string[]>;

/** The listings ranked by how much attention they got recently: what is looked at, what is speeding up, what people act on. */
export async function loadMetrics(db: Db): Promise<Metrics> {
  return cached("feed:metrics", TTL, async () => {
    const today = Date.now();
    const d3 = iso(today - 3 * DAY), d7 = iso(today - 7 * DAY), d14 = iso(today - 14 * DAY);
    const rows = await db.collection("propertyDailyStats").aggregate([
      { $match: { date: { $gte: d14 } } },
      { $group: { _id: "$propertyId",
        v3: { $sum: { $cond: [{ $gte: ["$date", d3] }, "$views", 0] } }, v7: { $sum: { $cond: [{ $gte: ["$date", d7] }, "$views", 0] } }, v14: { $sum: "$views" },
        u7: { $sum: { $cond: [{ $gte: ["$date", d7] }, "$uniqueViews", 0] } },
        act: { $sum: { $cond: [{ $gte: ["$date", d7] }, { $add: [{ $multiply: ["$saves", 3] }, { $multiply: ["$enquiries", 5] }, { $multiply: ["$phoneReveals", 4] }, { $multiply: ["$whatsappClicks", 4] }, { $multiply: ["$shares", 2] }] }, 0] } } } },
      { $limit: 20_000 },
    ]).toArray();
    const top = (score: (r: Document) => number) => rows.map((r) => ({ id: String(r["_id"]), s: score(r) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 600).map((x) => x.id);
    return {
      popular: top((r) => (r["u7"] as number) + 0.2 * (r["v7"] as number)),
      // Momentum: this week's pace over the longer baseline, damped for tiny numbers so two views on a quiet listing do not "trend".
      trending: top((r) => { const v3 = r["v3"] as number, base = ((r["v14"] as number) - v3) / 11; return v3 >= 5 ? ((v3 / 3 + 1) / (base + 1)) * Math.min(1, Math.log1p(v3) / Math.log(30)) : 0; }),
      hot: top((r) => r["act"] as number),
    } satisfies Metrics;
  });
}

/* ───────────────────────────── shelves ───────────────────────────── */

const FACETS_PROJECTION = { ...CARD_PROJECTION, features: 1, "location.countySlug": 1, "location.areaSlug": 1, "stats.views": 1 } as const;

/** Conditions search parameters cannot express. */
function extraFilter(extra: ShelfSpec & { kind: "listings" } extends infer S ? (S extends { extra?: infer E } ? E : never) : never, now: Date): Filter<Document> {
  switch (extra) {
    case "negotiable": return { "price.negotiable": true };
    case "furnished": return { "details.furnishing": "furnished" };
    case "price_drop": return { "priceHistory.0": { $exists: true }, $expr: { $and: [{ $gt: [{ $arrayElemAt: ["$priceHistory.amount", -1] }, "$price.amount"] }, { $gte: [{ $arrayElemAt: ["$priceHistory.changedAt", -1] }, new Date(now.getTime() - 14 * DAY)] }] } };
    default: return {};
  }
}

const seeAllFor = (spec: Extract<ShelfSpec, { kind: "listings" }>): SeeAll => {
  const plain = !spec.extra && (spec.sort === "newest" || spec.sort === "popular" || spec.sort === "price_asc" || spec.sort === "price_desc");
  if (!plain) return { to: "collection", id: spec.id };
  const params = { ...spec.params, ...(spec.sort === "price_asc" || spec.sort === "price_desc" ? { sort: spec.sort } : {}) } as Partial<SearchParams>;
  return { to: "search", search: urlFromParams(params as SearchParams) };
};

/** A pool of listings in the order the shelf's own measure puts them, deduplicated. */
export async function poolFor(db: Db, spec: Extract<ShelfSpec, { kind: "listings" }>, size: number): Promise<Document[]> {
  const now = new Date();
  const col = db.collection("properties");
  const filter: Filter<Document> = { ...buildSearchFilter(spec.params, now), ...(spec.extra ? extraFilter(spec.extra, now) : {}) };
  const find = (f: Filter<Document>, sort: Document, limit: number) => col.find(f, { projection: FACETS_PROJECTION }).sort(sort).limit(limit).toArray();
  let docs: Document[] = [];
  if (spec.sort === "popular" || spec.sort === "trending" || spec.sort === "hot") {
    const metrics = await loadMetrics(db).catch(() => ({ popular: [], trending: [], hot: [] }) as Metrics);
    const ids = metrics[spec.sort];
    if (ids.length) {
      const found = await col.find(flt({ ...filter, _id: { $in: ids } }), { projection: FACETS_PROJECTION }).limit(ids.length).toArray();
      const rank = new Map(ids.map((id, i) => [id, i]));
      docs = found.sort((a, b) => (rank.get(String(a["_id"])) ?? 1e9) - (rank.get(String(b["_id"])) ?? 1e9));
    }
    // Early on, or on a quiet shelf, fall back to lifetime views so "Most popular" is never empty.
    if (spec.sort === "popular" && docs.length < size) {
      const have = new Set(docs.map((d) => String(d["_id"])));
      const more = await find(flt({ ...filter, _id: { $nin: [...have] } }), { "stats.views": -1, publishedAt: -1, _id: 1 }, size);
      docs = [...docs, ...more];
    }
  } else if (spec.sort === "price_asc" || spec.sort === "price_desc") {
    docs = await find(filter, { "price.amountKes": spec.sort === "price_asc" ? 1 : -1, _id: 1 }, size);
  } else {
    docs = await find(filter, { publishedAt: -1, _id: 1 }, size);
  }
  // Paid visibility: Silver and Gold listings that fit the shelf are always in the pool, wherever the shelf's own measure puts them.
  if (spec.sort !== "price_asc" && spec.sort !== "price_desc") {
    const have = new Set(docs.map((d) => String(d["_id"])));
    const paid = await find(flt({ ...filter, ...PAID_NOW(now), _id: { $nin: [...have] } }), { "stats.views": -1, publishedAt: -1, _id: 1 }, 8).catch(() => []);
    docs = [...docs, ...paid];
  }
  // Copies of one advert (re-posted, listed by several agents) count once.
  const seen = new Set<string>();
  return docs.filter((d) => { const f = listingFingerprint(d); if (seen.has(f)) return false; seen.add(f); return true; });
}

export async function loadShelf(db: Db, spec: ShelfSpec, o: { day?: number } = {}): Promise<Rail | null> {
  if (spec.kind === "agencies") {
    const dir = await loadAgencyDirectory(db, { sort: "rating", verifiedOnly: true, page: 1, pageSize: 12 }).catch(() => null);
    const items = (dir?.items ?? []).filter((a) => a.listings > 0).slice(0, 12).map((a) => ({ slug: a.slug, name: a.name, logo: a.logo ?? null, verified: !!a.verified, rating: a.rating ?? null, area: a.area ?? null, listings: a.listings, tagline: a.tagline ?? "" }));
    return items.length >= 3 ? { id: spec.id, title: spec.title, ...(spec.subtitle ? { subtitle: spec.subtitle } : {}), seeAll: { to: "agencies" }, kind: "agencies", items } satisfies AgencyRail : null;
  }
  if (spec.kind === "areas") {
    const busiest = spec.id === "areas-busiest";
    const list = await listNeighbourhoods(db, { sort: busiest ? "listings" : "rating", page: 1 } as never).catch(() => null);
    const items = (list?.items ?? []).filter((a) => busiest || a.summary.count > 0).slice(0, 12).map((a) => ({ key: a.key, countySlug: a.countySlug, areaSlug: a.areaSlug, name: a.name, county: a.county, countyCode: a.countyCode, listings: a.listings, rating: a.summary.overall, reviews: a.summary.count }));
    return items.length >= 3 ? { id: spec.id, title: spec.title, ...(spec.subtitle ? { subtitle: spec.subtitle } : {}), seeAll: { to: "neighbourhoods" }, kind: "areas", items } satisfies AreaRail : null;
  }
  const docs = await poolFor(db, spec, SHELF_SIZE * 4);
  if (docs.length < MIN_ITEMS) return null;
  const cards = await cardsFor(db, docs);
  const ordered = spec.sort === "price_asc" || spec.sort === "price_desc" ? cards.slice(0, SHELF_SIZE) : orderShelf(cards, { limit: SHELF_SIZE, day: o.day ?? dayNumber() });
  if (ordered.length < MIN_ITEMS) return null;
  return { id: spec.id, title: spec.title, ...(spec.subtitle ? { subtitle: spec.subtitle } : {}), seeAll: seeAllFor(spec), kind: "listings", items: ordered } satisfies ListingRail;
}

/** One batch of shelves, from `offset`. Shelves with too little to show are skipped, so a batch can read further into the plan than it asked. */
export async function loadHomeFeed(db: Db, o: { offset?: number; limit?: number; countyCode?: number | null } = {}): Promise<FeedBatch> {
  const inv = await loadInventory(db);
  const day = dayNumber();
  const county = o.countyCode ? inv.counties.find((c) => c.countyCode === o.countyCode) : undefined;
  const plan = planShelves(inv, { day, county: county ? { code: county.countyCode, name: county.countyName } : null });
  const want = o.limit ?? 6;
  let i = o.offset ?? 0;
  const rails: Rail[] = [];
  const used = new Map<string, number>();
  while (rails.length < want && i < plan.length) {
    const chunk = plan.slice(i, i + Math.max(2, want - rails.length + 1));
    const loaded = await Promise.all(chunk.map((s) => cached(`feed:shelf:${s.id}:${day}`, 5 * 60_000, () => loadShelf(db, s, { day })).catch(() => null)));
    for (const rail of loaded) {
      if (!rail || rails.length >= want) continue;
      if (rail.kind === "listings") {
        // A listing may appear in at most two shelves on a page, so a page of shelves is not the same twelve homes over and over.
        const fresh = rail.items.filter((c) => (used.get(c.id) ?? 0) < 2);
        if (fresh.length < MIN_ITEMS) continue;
        for (const c of fresh) used.set(c.id, (used.get(c.id) ?? 0) + 1);
        rails.push({ ...rail, items: fresh });
      } else rails.push(rail);
    }
    i += chunk.length;
  }
  return { rails, next: i < plan.length ? i : null };
}

/** The full list behind a shelf's "See all". */
export async function loadCollection(db: Db, id: string, page = 1, pageSize = 24): Promise<{ title: string; subtitle?: string; items: PropertyCard[]; total: number; pageSize: number } | null> {
  const inv = await loadInventory(db);
  const spec = planShelves(inv, { day: dayNumber(), maxShelves: 500 }).find((s) => s.id === id || id.startsWith("top-county-") && s.id === id);
  const target = spec ?? planShelves(inv, { maxShelves: 500, county: { code: Number(id.replace("top-county-", "")) || 0, name: "" } }).find((s) => s.id === id);
  if (!target || target.kind !== "listings") return null;
  const docs = await poolFor(db, target, pageSize * 8);
  const cards = await cardsFor(db, docs.slice((page - 1) * pageSize, page * pageSize));
  return { title: target.title, ...(target.subtitle ? { subtitle: target.subtitle } : {}), items: cards, total: docs.length, pageSize };
}

/* ───────────────────────────── recommendations ───────────────────────────── */

const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const KIND_MAP: Record<string, SignalKind | undefined> = { view: "view", save: "save", unsave: "unsave", enquiry: "enquiry", phone_reveal: "phone_reveal", whatsapp_click: "whatsapp_click", share: "share" };

const tierOfDoc = (d: Document, now: number): Candidate["tier"] => {
  const p = (d["promotion"] ?? {}) as Document;
  const gold = (p["boostLevel"] === "gold" && p["boostUntil"] && new Date(p["boostUntil"] as Date).getTime() > now) || (p["premiumLevel"] === "gold" && p["premiumUntil"] && new Date(p["premiumUntil"] as Date).getTime() > now);
  const silver = (p["boostUntil"] && new Date(p["boostUntil"] as Date).getTime() > now) || (p["premiumUntil"] && new Date(p["premiumUntil"] as Date).getTime() > now);
  return gold ? "gold" : silver ? "silver" : "none";
};

export function candidateOf(d: Document, now = Date.now()): Candidate {
  const loc = (d["location"] ?? {}) as Document, det = (d["details"] ?? {}) as Document, price = (d["price"] ?? {}) as Document;
  return {
    id: String(d["_id"]), listingType: (d["listingType"] as string) ?? null, propertyType: (d["propertyType"] as string) ?? null,
    countySlug: (loc["countySlug"] as string) ?? null, areaSlug: (loc["areaSlug"] as string) ?? null,
    priceKes: typeof price["amountKes"] === "number" ? (price["amountKes"] as number) : null, bedrooms: typeof det["bedrooms"] === "number" ? (det["bedrooms"] as number) : null,
    features: Array.isArray(d["features"]) ? (d["features"] as string[]) : [], agencyId: (d["agencyId"] as string) ?? null,
    publishedAt: d["publishedAt"] ? new Date(d["publishedAt"] as Date).getTime() : null,
    photos: typeof d["imageCount"] === "number" ? (d["imageCount"] as number) : 0, verified: !!((d["verified"] ?? {}) as Document)["isVerified"],
    tier: tierOfDoc(d, now), views: (((d["stats"] ?? {}) as Document)["views"] as number) ?? 0, areaName: (loc["areaName"] as string) ?? null,
  };
}

/** What this visitor has done lately, as signals for the model. Signed-in people are matched by account, everyone by their anonymous visitor id. */
export async function loadSignals(db: Db, o: { userId?: string | null; visitorId?: string | null; recent?: RecentSearch[]; counties?: Inventory["counties"] }): Promise<{ signals: Signal[]; ownIds: string[] }> {
  const now = Date.now();
  const visitorHash = o.visitorId ? await sha256(`hodii-visitor:${o.visitorId}`) : null;
  const who: Filter<Document>[] = [];
  if (visitorHash) who.push({ visitorHash });
  if (o.userId) who.push({ userId: o.userId });
  const events = who.length ? await db.collection("propertyEvents").find(flt({ kind: { $ne: "impression" }, occurredAt: { $gte: new Date(now - 90 * DAY) }, $or: who }), { projection: { propertyId: 1, kind: 1, occurredAt: 1 } }).sort({ occurredAt: -1 }).limit(300).toArray().catch(() => []) : [];
  const saved = o.userId ? await db.collection("savedProperties").find(flt({ userId: o.userId }), { projection: { propertyId: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(100).toArray().catch(() => []) : [];
  const ids = [...new Set([...events.map((e) => String(e["propertyId"])), ...saved.map((s) => String(s["propertyId"]))])].slice(0, 400);
  const props = ids.length ? await db.collection("properties").find(flt({ _id: { $in: ids } }), { projection: FACETS_PROJECTION }).toArray().catch(() => []) : [];
  const byId = new Map(props.map((p) => [String(p["_id"]), candidateOf(p, now)]));
  const signals: Signal[] = [];
  for (const e of events) { const kind = KIND_MAP[String(e["kind"])]; const c = byId.get(String(e["propertyId"])); if (kind && c) signals.push({ kind, at: new Date(e["occurredAt"] as Date).getTime(), item: c }); }
  for (const s of saved) { const c = byId.get(String(s["propertyId"])); if (c) signals.push({ kind: "save", at: new Date((s["createdAt"] as Date) ?? now).getTime(), item: c }); }
  const slugOf = new Map((o.counties ?? []).map((c) => [c.countyCode, c.countySlug]));
  // What they searched for: the server's own search records for this visitor (kept pseudonymously), plus any the browser sent.
  const stored: RecentSearch[] = visitorHash
    ? (await db.collection("searchEvents").find(flt({ visitorHash, occurredAt: { $gte: new Date(now - 60 * DAY) } }), { projection: { listingType: 1, propertyTypes: 1, countyCodes: 1, areaSlugs: 1, priceMin: 1, priceMax: 1, bedroomsMin: 1, features: 1, occurredAt: 1 } }).sort({ occurredAt: -1 }).limit(12).toArray().catch(() => []))
        .map((e) => ({ ...(e["listingType"] ? { listingType: e["listingType"] as string } : {}), propertyTypes: (e["propertyTypes"] as string[]) ?? [], countyCodes: (e["countyCodes"] as number[]) ?? [], areaSlugs: (e["areaSlugs"] as string[]) ?? [],
          ...(typeof e["priceMin"] === "number" ? { priceMin: e["priceMin"] as number } : {}), ...(typeof e["priceMax"] === "number" ? { priceMax: e["priceMax"] as number } : {}), ...(typeof e["bedroomsMin"] === "number" ? { bedroomsMin: e["bedroomsMin"] as number } : {}),
          features: (e["features"] as string[]) ?? [], at: new Date(e["occurredAt"] as Date).getTime() }))
    : [];
  for (const r of [...stored, ...(o.recent ?? [])].slice(0, 16)) {
    const price = r.priceMin && r.priceMax ? Math.sqrt(r.priceMin * r.priceMax) : (r.priceMax ?? r.priceMin ?? null);
    signals.push({ kind: "search", at: Math.min(now, r.at), item: { listingType: r.listingType ?? null, propertyType: r.propertyTypes?.[0] ?? null, countySlug: r.countyCodes?.[0] ? slugOf.get(r.countyCodes[0]) ?? null : null, areaSlug: r.areaSlugs?.[0] ?? null, priceKes: price, bedrooms: r.bedroomsMin ?? null, features: r.features ?? [] } });
  }
  return { signals, ownIds: ids };
}

/** "People who looked at what you looked at also looked at...": a count of other visitors' interest in other listings. */
async function collaborative(db: Db, seedIds: string[], visitorHash: string | null): Promise<Map<string, number>> {
  if (!seedIds.length) return new Map();
  try {
    const since = new Date(Date.now() - 45 * DAY);
    const peers = await db.collection("propertyEvents").aggregate([
      { $match: { propertyId: { $in: seedIds }, kind: { $in: ["view", "save", "enquiry", "phone_reveal"] }, occurredAt: { $gte: since }, ...(visitorHash ? { visitorHash: { $ne: visitorHash } } : {}) } },
      { $group: { _id: "$visitorHash" } }, { $limit: 400 },
    ], { maxTimeMS: 2500 }).toArray();
    const peerIds = peers.map((p) => p["_id"] as string).filter(Boolean);
    if (!peerIds.length) return new Map();
    const rows = await db.collection("propertyEvents").aggregate([
      { $match: { visitorHash: { $in: peerIds }, propertyId: { $nin: seedIds }, kind: { $in: ["view", "save", "enquiry"] }, occurredAt: { $gte: since } } },
      { $group: { _id: "$propertyId", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 150 },
    ], { maxTimeMS: 2500 }).toArray();
    return new Map(rows.map((r) => [String(r["_id"]), r["n"] as number]));
  } catch { return new Map(); }
}

export type Personal = { forYou: ListingRail | null; recent: ListingRail | null };

export async function loadPersonal(db: Db, o: { userId?: string | null; visitorId?: string | null; recent?: RecentSearch[] }): Promise<Personal> {
  const inv = await loadInventory(db);
  const { signals } = await loadSignals(db, { ...o, counties: inv.counties });
  const now = Date.now(); const day = dayNumber(now);
  const taste = buildTaste(signals, now);
  const out: Personal = { forYou: null, recent: null };

  // "Pick up where you left off": what they looked at most recently and did not act on.
  const viewed: string[] = []; const sawIt = new Set<string>();
  for (const s of [...signals].sort((a, b) => b.at - a.at)) if (s.kind === "view" && s.item.id && !sawIt.has(s.item.id) && !taste.seen.get(s.item.id)?.acted) { sawIt.add(s.item.id); viewed.push(s.item.id); if (viewed.length >= 10) break; }
  if (viewed.length >= 3) {
    const docs = await db.collection("properties").find(flt({ _id: { $in: viewed }, ...liveFilter(new Date()) }), { projection: CARD_PROJECTION }).toArray();
    const order = new Map(viewed.map((id, i) => [id, i])); docs.sort((a, b) => (order.get(String(a["_id"])) ?? 0) - (order.get(String(b["_id"])) ?? 0));
    if (docs.length >= 3) out.recent = { id: "recent", kind: "listings", title: "Pick up where you left off", subtitle: "Homes you looked at recently", seeAll: { to: "search", search: {} as never }, items: await cardsFor(db, docs), personal: true };
  }
  if (isCold(taste)) return out;

  // Candidates: live listings near the person's interests, plus what similar visitors liked.
  const topOf = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const listingTypes = topOf(taste.listingType, 2), propertyTypes = topOf(taste.propertyType, 4), areas = topOf(taste.area, 4).map((k) => k.split("/")[1]!).filter(Boolean);
  const seeds = [...taste.seen].sort((a, b) => (b[1].acted ? 5 : 0) + b[1].views - ((a[1].acted ? 5 : 0) + a[1].views)).slice(0, 8).map(([id]) => id);
  const visitorHash = o.visitorId ? await sha256(`hodii-visitor:${o.visitorId}`) : null;
  const collab = await collaborative(db, seeds, visitorHash);
  const live = liveFilter(new Date());
  const col = db.collection("properties");
  const [near, fresh, peer] = await Promise.all([
    col.find(flt({ ...live, ...(listingTypes.length ? { listingType: { $in: listingTypes } } : {}), $or: [...(areas.length ? [{ "location.areaSlug": { $in: areas } }] : []), ...(propertyTypes.length ? [{ propertyType: { $in: propertyTypes } }] : [])] }), { projection: FACETS_PROJECTION }).sort({ publishedAt: -1 }).limit(300).toArray(),
    col.find(live, { projection: FACETS_PROJECTION }).sort({ publishedAt: -1 }).limit(150).toArray(),
    collab.size ? col.find(flt({ ...live, _id: { $in: [...collab.keys()] } }), { projection: FACETS_PROJECTION }).toArray() : Promise.resolve([] as Document[]),
  ]);
  const seenDocs = new Set<string>(); const pool: Document[] = [];
  for (const d of [...peer, ...near, ...fresh]) { const id = String(d["_id"]); if (seenDocs.has(id)) continue; seenDocs.add(id); pool.push(d); }
  // Re-posted adverts count once, so the shelf is not the same flat four times.
  const prints = new Set<string>(); const unique = pool.filter((d) => { const f = listingFingerprint(d); if (prints.has(f)) return false; prints.add(f); return true; });
  const docById = new Map(unique.map((d) => [String(d["_id"]), d]));
  const ranked = recommend(taste, unique.map((d) => candidateOf(d, now)), { now, limit: 12, collab, seed: day });
  if (ranked.length < MIN_ITEMS) return out;
  const cards = await cardsFor(db, ranked.map((r) => docById.get(r.item.id)!).filter(Boolean));
  const reasons: Record<string, string> = {};
  for (const r of ranked) { const text = reasonText(r.reason, r.item); if (text) reasons[r.item.id] = text; }
  const topArea = topOf(taste.area, 1)[0]?.split("/")[1];
  const topAreaName = topArea ? unique.map((d) => candidateOf(d, now)).find((c) => c.areaSlug === topArea)?.areaName ?? null : null;
  const params: Partial<SearchParams> = { ...(listingTypes[0] ? { listingType: listingTypes[0] as SearchParams["listingType"] } : {}), ...(propertyTypes[0] ? { propertyTypes: [propertyTypes[0]] as NonNullable<SearchParams["propertyTypes"]> } : {}) };
  out.forYou = { id: "for-you", kind: "listings", title: "Recommended for you", subtitle: shelfSubtitle({ listingType: listingTypes[0] ?? null, propertyType: propertyTypes[0] ?? null, areaName: topAreaName }), seeAll: { to: "search", search: urlFromParams(params as SearchParams) }, items: cards, reasons, personal: true };
  void areaKey; void typePlural;
  return out;
}
