/**
 * The home page's shelves, planned from what is actually in the database.
 *
 * Nothing here is typed in by hand per place or per type: give it the counts of live listings by type, place and feature and it
 * writes the titles, picks the combinations that have enough listings to be worth a shelf, and puts them in an order that mixes
 * the kinds so the page never reads as one long run of the same thing. Pure functions, no database.
 */
import { FEATURES, PROPERTY_TYPES } from "@/lib/mongodb/taxonomy";
import type { SearchParams } from "@/lib/listing-search";
import { stable } from "@/lib/feed/taste";

type PropertyTypes = NonNullable<SearchParams["propertyTypes"]>;
export type ShelfSort = "newest" | "popular" | "trending" | "hot" | "price_asc" | "price_desc";
export type ShelfFamily = "core" | "type" | "place" | "feature" | "price" | "special";
/** Conditions a search cannot express (yet), applied on top of `params`. */
export type ShelfExtra = "negotiable" | "price_drop" | "furnished";

export type ShelfSpec =
  | { id: string; family: ShelfFamily; kind: "listings"; title: string; subtitle?: string; params: Partial<SearchParams>; extra?: ShelfExtra; sort: ShelfSort; count: number; priority: number }
  | { id: string; family: "special"; kind: "agencies"; title: string; subtitle?: string; params: Partial<SearchParams>; count: number; priority: number }
  | { id: string; family: "special"; kind: "areas"; title: string; subtitle?: string; params: Partial<SearchParams>; count: number; priority: number };

export type Inventory = {
  total: number;
  types: { listingType: string; propertyType: string; n: number }[];
  places: { listingType: string; propertyType: string; countyCode: number; countyName: string; areaSlug: string; areaName: string; n: number }[];
  features: { listingType: string; feature: string; n: number }[];
  negotiable: { listingType: string; n: number }[];
  counties: { countyCode: number; countyName: string; countySlug: string; n: number }[];
  priceDrops: number;
  furnishedRent: number;
  agencies: number;
  areasRated: number;
};
export const EMPTY_INVENTORY: Inventory = { total: 0, types: [], places: [], features: [], negotiable: [], counties: [], priceDrops: 0, furnishedRent: 0, agencies: 0, areasRated: 0 };

export const MIN_ITEMS = 6;

const PLURAL: Record<string, string> = Object.fromEntries(PROPERTY_TYPES.map((t) => [t.key, t.plural]));
const LABEL: Record<string, string> = Object.fromEntries(FEATURES.map((f) => [f.key, f.label]));
export const typePlural = (k: string) => PLURAL[k] ?? `${k.replace(/_/g, " ")}s`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Apartments for sale", "Villas to rent". Commercial and land read as they are: "Offices to rent". */
export function typeTitle(listingType: string, propertyType: string): string {
  const p = typePlural(propertyType);
  return listingType === "sale" ? `${p} for sale` : listingType === "rent" ? `${p} to rent` : `${p} for short stays`;
}

/** Friendly names for the amenities people search by. Anything else reads "Homes with <amenity>". */
const FEATURE_TITLE: Record<string, string> = {
  swimming_pool: "Homes with a swimming pool", gated_community: "Gated community living", garden: "Homes with a garden", borehole: "Homes with a borehole",
  fibre_internet: "Fibre-ready homes", backup_generator: "Homes with backup power", solar_power: "Solar-powered homes", dsq: "Homes with staff quarters",
  gym: "Homes with a gym", security_24h: "24-hour security", cctv: "Homes with CCTV", terrace: "Homes with a terrace or rooftop", lift: "Homes with a lift",
  parking: "Homes with parking", balcony: "Homes with a balcony", fitted_kitchen: "Homes with a fitted kitchen", en_suite: "En-suite bedrooms",
};
export const featureTitle = (key: string) => FEATURE_TITLE[key] ?? `Homes with ${lower(LABEL[key] ?? key.replace(/_/g, " "))}`;

const sold = (l: string) => (l === "sale" ? "for sale" : l === "rent" ? "to rent" : "for short stays");

export type PlanOptions = {
  /** Day number (days since 1970), so the order rotates daily but is the same for everyone within a day. */
  day?: number;
  minItems?: number;
  maxShelves?: number;
  /** The visitor's own county, when known: it earns a "Top in <county>" shelf. */
  county?: { code: number; name: string } | null;
};

export function planShelves(inv: Inventory, o: PlanOptions = {}): ShelfSpec[] {
  const min = o.minItems ?? MIN_ITEMS, day = o.day ?? 0, max = o.maxShelves ?? 40;
  const out: ShelfSpec[] = [];
  const add = (s: ShelfSpec) => { if (s.count >= (s.kind === "listings" ? min : 1)) out.push(s); };
  const residential = (l: string): Partial<SearchParams> => ({ listingType: l as SearchParams["listingType"], category: "residential" });
  const count = (l: string) => inv.types.filter((t) => t.listingType === l).reduce((a, t) => a + t.n, 0);

  // Core shelves: the ones every visitor should see, near the top.
  if (o.county) {
    const c = inv.counties.find((x) => x.countyCode === o.county!.code);
    if (c) add({ id: `top-county-${c.countyCode}`, family: "core", kind: "listings", title: `Top in ${c.countyName}`, subtitle: "The most looked-at homes where you are", params: { countyCodes: [c.countyCode] }, sort: "popular", count: c.n, priority: 100 });
  }
  add({ id: "popular", family: "core", kind: "listings", title: "Most popular", subtitle: "What people are looking at most this week", params: {}, sort: "popular", count: inv.total, priority: 96 });
  add({ id: "trending", family: "core", kind: "listings", title: "Top trending", subtitle: "Attention is climbing fast", params: {}, sort: "trending", count: inv.total, priority: 94 });
  add({ id: "hot", family: "core", kind: "listings", title: "Hot right now", subtitle: "Saved, shared and asked about in the last few days", params: {}, sort: "hot", count: inv.total, priority: 92 });
  add({ id: "new", family: "core", kind: "listings", title: "Just listed", subtitle: "Fresh on Hodii", params: {}, sort: "newest", count: inv.total, priority: 90 });
  add({ id: "price-drops", family: "core", kind: "listings", title: "Price drops", subtitle: "Recently reduced", params: {}, extra: "price_drop", sort: "newest", count: inv.priceDrops, priority: 88 });
  for (const l of ["sale", "rent", "short_stay"] as const) {
    const n = count(l); if (!n) continue;
    add({ id: `all-${l}`, family: "core", kind: "listings", title: l === "sale" ? "Homes for sale" : l === "rent" ? "Homes to rent" : "Short stays", params: residential(l), sort: "popular", count: n, priority: 86 });
  }

  // Price-led shelves.
  const saleN = count("sale"), rentN = count("rent");
  add({ id: "expensive-sale", family: "price", kind: "listings", title: "Most expensive homes for sale", subtitle: "Luxury at the top end", params: residential("sale"), sort: "price_desc", count: saleN, priority: 60 });
  add({ id: "cheap-rent", family: "price", kind: "listings", title: "Cheapest homes to rent", subtitle: "Lowest rents first", params: residential("rent"), sort: "price_asc", count: rentN, priority: 62 });
  add({ id: "cheap-sale", family: "price", kind: "listings", title: "Most affordable homes for sale", params: residential("sale"), sort: "price_asc", count: saleN, priority: 58 });
  for (const n of inv.negotiable) {
    if (n.listingType === "rent") add({ id: "negotiable-rent", family: "price", kind: "listings", title: "Rent negotiable", subtitle: "Landlords open to a conversation", params: { listingType: "rent" }, extra: "negotiable", sort: "newest", count: n.n, priority: 66 });
    if (n.listingType === "sale") add({ id: "negotiable-sale", family: "price", kind: "listings", title: "Open to offers", subtitle: "Sellers who will negotiate", params: { listingType: "sale" }, extra: "negotiable", sort: "newest", count: n.n, priority: 64 });
  }
  add({ id: "furnished-rent", family: "price", kind: "listings", title: "Furnished and ready to move in", params: { listingType: "rent", furnishing: "furnished" }, extra: "furnished", sort: "popular", count: inv.furnishedRent, priority: 56 });

  // Type shelves: every type and listing type with enough stock.
  for (const t of inv.types) add({ id: `type-${t.listingType}-${t.propertyType}`, family: "type", kind: "listings", title: typeTitle(t.listingType, t.propertyType), params: { listingType: t.listingType as SearchParams["listingType"], propertyTypes: [t.propertyType] as PropertyTypes }, sort: "popular", count: t.n, priority: 40 + Math.min(20, Math.log2(t.n + 1) * 3) });

  // Place shelves: a type in a place ("Villas to rent in Runda"), strongest combinations first.
  for (const p of [...inv.places].sort((a, b) => b.n - a.n).slice(0, 24)) {
    add({ id: `place-${p.listingType}-${p.propertyType}-${p.areaSlug}`, family: "place", kind: "listings", title: `${typePlural(p.propertyType)} ${sold(p.listingType)} in ${p.areaName}`,
      params: { listingType: p.listingType as SearchParams["listingType"], propertyTypes: [p.propertyType] as PropertyTypes, countyCodes: [p.countyCode], areaSlugs: [p.areaSlug] }, sort: "popular", count: p.n, priority: 44 + Math.min(16, Math.log2(p.n + 1) * 3) });
  }

  // Amenity shelves: across sale and rent, so a pool shelf is not split in two.
  const byFeature = new Map<string, number>();
  for (const f of inv.features) byFeature.set(f.feature, (byFeature.get(f.feature) ?? 0) + f.n);
  for (const [feature, n] of [...byFeature].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    add({ id: `feature-${feature}`, family: "feature", kind: "listings", title: featureTitle(feature), params: { features: [feature] as NonNullable<SearchParams["features"]> }, sort: "popular", count: n, priority: 42 + Math.min(14, Math.log2(n + 1) * 2.5) });
  }

  // Shelves that are not listings.
  add({ id: "areas-rated", family: "special", kind: "areas", title: "Top rated neighbourhoods", subtitle: "Rated by the people who live there", params: {}, count: inv.areasRated, priority: 70 });
  add({ id: "agencies-top", family: "special", kind: "agencies", title: "Top agencies", subtitle: "Verified, well reviewed and active", params: {}, count: inv.agencies, priority: 68 });
  add({ id: "areas-busiest", family: "special", kind: "areas", title: "Best locations", subtitle: "Where the most homes are right now", params: {}, count: inv.areasRated, priority: 54 });

  // Order: priority, with a small daily wobble inside each band so the page is not frozen, then interleave families.
  const ranked = [...out].sort((a, b) => (b.priority + stable(b.id, day) * 6) - (a.priority + stable(a.id, day) * 6) || a.id.localeCompare(b.id));
  const seen = new Set<string>(); const unique = ranked.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  return interleave(unique).slice(0, max);
}

/** Core and special shelves keep their lead; the rest are dealt out family by family so neighbours differ. */
function interleave(list: ShelfSpec[]): ShelfSpec[] {
  const lead = list.filter((s) => s.family === "core" || s.family === "special");
  const rest = list.filter((s) => s.family !== "core" && s.family !== "special");
  const queues = new Map<string, ShelfSpec[]>();
  for (const s of rest) queues.set(s.family, [...(queues.get(s.family) ?? []), s]);
  const order = [...queues.keys()]; const out: ShelfSpec[] = []; let progressed = true;
  while (progressed) {
    progressed = false;
    for (const f of order) { const q = queues.get(f)!; const next = q.shift(); if (next) { out.push(next); progressed = true; } }
  }
  // Slot the leading shelves in: three core shelves first, then alternate one special with two of the mixed ones.
  const core = lead.filter((s) => s.family === "core"), special = lead.filter((s) => s.family === "special");
  const merged: ShelfSpec[] = [...core.slice(0, 4)];
  const restCore = core.slice(4);
  let i = 0;
  while (out.length || special.length || restCore.length) {
    if (special.length && i % 4 === 1) merged.push(special.shift()!);
    else if (restCore.length && i % 4 === 2) merged.push(restCore.shift()!);
    else if (out.length) merged.push(out.shift()!);
    else if (special.length) merged.push(special.shift()!);
    else if (restCore.length) merged.push(restCore.shift()!);
    i++;
  }
  return merged;
}
