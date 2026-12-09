import type { Db, Document, Filter } from "mongodb";
import { fillByLevels } from "./home-nearby.server";
import { liveFilter } from "./listing-search";
import { regionOfCounty } from "./mongodb/kenya";
import { CARD_PROJECTION, cardsFor } from "./properties.server";
import type { PropertyCard } from "./property-dto";

// Server-only: "you might also like" under a listing.

/**
 * What makes two adverts the same advert: the same agency posting the same title, price, bedrooms and area. Portals often carry one
 * property several times over (reposted, or listed once per agent), and those would otherwise fill "you might also like" with copies.
 */
export function listingFingerprint(d: Document): string {
  const text = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const det = (d["details"] ?? {}) as Document; const loc = (d["location"] ?? {}) as Document; const price = (d["price"] ?? {}) as Document;
  return [text(d["title"]), price["amountKes"] ?? "", d["agencyId"] ?? "", det["bedrooms"] ?? "", text(loc["areaName"] ?? loc["areaSlug"])].join("|");
}

export const SIMILAR_COUNT = 8;
export const AGENCY_COUNT = 4;

/**
 * Listings close to the one being viewed, closest first: same kind of property in the same area and price range, then the same kind
 * in the county, then the same category in the county and region, then the same category anywhere. Within each step the nearest price comes first.
 */
export async function loadSimilar(db: Db, d: Document): Promise<{ similar: PropertyCard[]; moreFromAgency: PropertyCard[] }> {
  const col = db.collection("properties");
  const now = new Date();
  const loc = (d["location"] ?? {}) as Document;
  const price = Number((d["price"] as Document | undefined)?.["amountKes"] ?? 0);
  const base: Filter<Document> = { ...liveFilter(now), listingType: d["listingType"] };
  const band: Filter<Document> = price ? { "price.amountKes": { $gte: Math.round(price * 0.7), $lte: Math.round(price * 1.4) } } : {};
  const county = typeof loc["countyCode"] === "number" ? { "location.countyCode": loc["countyCode"] } : {};
  const region = typeof loc["countyCode"] === "number" ? regionOfCounty(loc["countyCode"]) : undefined;
  const kind = { propertyType: d["propertyType"] };
  const cat = { category: d["category"] };
  const tier = (label: string, filter: Filter<Document>) => ({ level: "area" as const, label, filter });
  const tiers = [
    ...(typeof loc["areaSlug"] === "string" ? [tier("same kind, same area, similar price", { ...kind, "location.areaSlug": loc["areaSlug"], ...band })] : []),
    tier("same kind, same county, similar price", { ...kind, ...county, ...band }),
    tier("same kind, same county", { ...kind, ...county }),
    tier("same category, same county", { ...cat, ...county }),
    ...(region ? [tier("same category, same region", { ...cat, "location.countyCode": { $in: [...region.counties] } })] : []),
    tier("same category", { ...cat }),
  ];
  // Copies of the listing being viewed, or of one already shown, are skipped, so the row never repeats the same advert.
  const seen = new Set<string>([listingFingerprint(d)]);
  const { items } = await fillByLevels<PropertyCard>(tiers, SIMILAR_COUNT, async (filter, exclude, limit) => {
    const docs = await col.aggregate([
      { $match: { ...base, ...filter, _id: { $nin: [String(d["_id"]), ...exclude] } } },
      { $addFields: { priceGap: { $abs: { $subtract: ["$price.amountKes", price] } } } },
      { $sort: { priceGap: 1, publishedAt: -1, _id: 1 } }, { $limit: limit * 6 }, { $project: { ...CARD_PROJECTION } },
    ]).toArray();
    const fresh: Document[] = [];
    for (const doc of docs) { if (fresh.length >= limit) break; const f = listingFingerprint(doc); if (seen.has(f)) continue; seen.add(f); fresh.push(doc); }
    return cardsFor(db, fresh);
  });
  const taken = [String(d["_id"]), ...items.map((i) => i.id)];
  const more = await col.aggregate([
    { $match: { ...liveFilter(now), agencyId: d["agencyId"], _id: { $nin: taken } } },
    { $sort: { publishedAt: -1, _id: 1 } }, { $limit: AGENCY_COUNT * 6 }, { $project: { ...CARD_PROJECTION } },
  ]).toArray();
  const moreFresh: Document[] = [];
  for (const doc of more) { if (moreFresh.length >= AGENCY_COUNT) break; const f = listingFingerprint(doc); if (seen.has(f)) continue; seen.add(f); moreFresh.push(doc); }
  return { similar: items, moreFromAgency: await cardsFor(db, moreFresh) };
}
