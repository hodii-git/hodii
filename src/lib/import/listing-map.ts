import { randomUUID } from "node:crypto";
import { LISTING_LIMITS, USD_TO_KES_DEFAULT } from "@/lib/mongodb/limits";
import { countyBySlug, inKenya, toSlug } from "@/lib/mongodb/kenya";
import { propertySchema } from "@/lib/mongodb/property-schemas";
import { buildListingSlug, generateReferenceCode, publishIssues } from "@/lib/mongodb/property-rules";
import { FEATURES, PERIODS_FOR, ROOM_TYPES, propertyTypeInfo, toSqm, type AreaUnit, type ListingType, type PropertyType } from "@/lib/mongodb/taxonomy";
import { clip } from "./agency-map";
import type { z } from "zod";

/** One listing as the Python scraper saved it (scraper/out/listings/<agency>/<id>.json). Only the fields used here are typed. */
export type ScrapedListing = {
  source: { kind: "scraper"; site: string; externalId: string | number; url: string; scrapedAt: string };
  agencySlug: string;
  /** How the scraper confirmed the agency: "id", "slug", or "unverified" (older files have none). */
  agencyCheck?: string;
  detail: {
    analytics?: { agencyId?: string | null } | null; sourceAgencyId?: string | null; agencySlug?: string | null;
    title: string | null; priceText: string | null; priceNote: string | null; breadcrumb: string[]; propertyTypeText: string | null; offerText: string | null;
    locationText: string | null; facts: Record<string, string>; factList: { label: string; value: string }[]; description: string | null;
    amenities: Record<string, string[]>; point: { lat: number; lng: number } | null; pointIsApproximate: boolean;
    nearby: { name: string; category: number | null; distanceKm: number | null }[];
    images: { url: string; largeUrl?: string; width?: number; height?: number; bytes?: number }[]; referenceCode: string | null;
  };
};

/** The site's amenity wording, to our feature keys. Anything not here is kept as a plain-text extra instead of being dropped. */
const SYNONYMS: Record<string, string> = {
  "en-suite bathroom": "en_suite", "lift/elevator": "lift", "wheelchair access": "wheelchair_accessible", "bbq area": "bbq_area", "cctv": "cctv",
  "dsq": "dsq", "servant quarter": "dsq", "servants quarters": "dsq", "borehole": "borehole", "backup generator": "backup_generator", "fibre internet": "fibre_internet",
  "walk-in closet": "walk_in_closet", "gated community": "gated_community", "swimming pool": "swimming_pool", "children's play area": "children_play_area",
  "kids play area": "children_play_area", "air conditioning": "air_conditioning", "fitted kitchen": "fitted_kitchen", "built-in wardrobe": "built_in_wardrobes", "built in wardrobes": "built_in_wardrobes",
  "24 hour security": "security_24h", "24-hour security": "security_24h", "security 24 hours": "security_24h", "sauna": "sauna_steam", "steam room": "sauna_steam", "gym": "gym",
};
const featureKey = (label: string): string | null => {
  const l = label.trim().toLowerCase();
  return SYNONYMS[l] ?? FEATURES.find((f) => f.label.toLowerCase() === l || f.key === l.replace(/[\s-]+/g, "_"))?.key ?? null;
};

/** The site's place categories, to ours (worked out from the names the site files under each number). */
const NEARBY: Record<number, "school" | "shopping" | "food" | "hospital" | "transport" | "recreation" | "worship" | "other"> = {
  1: "school", 2: "shopping", 3: "food", 4: "hospital", 5: "other", 7: "transport", 8: "recreation", 9: "worship", 10: "transport", 11: "other",
};

const TYPE_WORDS: Record<string, PropertyType> = {
  apartment: "apartment", flat: "apartment", house: "house", maisonette: "maisonette", bungalow: "bungalow", townhouse: "townhouse", villa: "villa", mansion: "mansion",
  penthouse: "penthouse", cottage: "cottage", bedsitter: "bedsitter", studio: "studio", "serviced apartment": "serviced_apartment", "student hostel": "student_hostel",
  "apartment block": "apartment_block", office: "office", shop: "shop", "shop or retail space": "shop", retail: "shop", warehouse: "warehouse", godown: "warehouse",
  "commercial building": "commercial_building", "commercial property": "commercial_building", industrial: "industrial", "hotel": "hotel_lodge", "guest house": "hotel_lodge", lodge: "hotel_lodge",
  "residential land": "residential_plot", "commercial land": "commercial_plot", "residential plot": "residential_plot", "commercial plot": "commercial_plot", "agricultural land": "agricultural_land", farm: "farm_ranch", ranch: "farm_ranch", "industrial land": "industrial_land",
};
export function propertyTypeOf(text: string | null, description: string | null): PropertyType | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t || t === "undefined" || t === "null") return null;
  if (TYPE_WORDS[t]) return TYPE_WORDS[t]!;
  if (/^(land|plot|plots)$/.test(t)) {
    const d = (description ?? "").toLowerCase();
    return /agricultur|farm|shamba/.test(d) ? "agricultural_land" : /commercial/.test(d) ? "commercial_plot" : "residential_plot";
  }
  return null;
}

/** The type named anywhere in some text ("4 bedroom house for sale in Karen" → house). Longest wording wins, so "serviced apartment" is not "apartment". */
const WORDS_LONGEST_FIRST = Object.keys(TYPE_WORDS).sort((a, b) => b.length - a.length);
export function propertyTypeIn(text: string | null | undefined): PropertyType | null {
  const t = ` ${(text ?? "").toLowerCase().replace(/[-_]+/g, " ")} `;
  const w = WORDS_LONGEST_FIRST.find((k) => t.includes(` ${k} `) || t.includes(` ${k}s `));
  return w ? TYPE_WORDS[w]! : null;
}

const num = (s: string | null | undefined): number | null => {
  const m = (s ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const UNITS: Record<string, AreaUnit> = { "m²": "sqm", "m2": "sqm", sqm: "sqm", sqft: "sqft", "ft²": "sqft", ac: "acre", acre: "acre", acres: "acre", ha: "hectare", hectare: "hectare" };

/** `incomplete` lists what the source page did not give us (a listing missing it is saved as a draft, not published, and never filled with a guess). */
export type ListingBuild = { doc: z.infer<typeof propertySchema> | null; importKey: string; problems: string[]; incomplete: string[] };

export function buildListing(rec: ScrapedListing, opts: { agencyId: string; createdBy: string; now?: Date; existing?: { id: string; referenceCode: string; slug: string; publishedAt: Date | null }; usdToKes?: number }): ListingBuild {
  // The scraper leaves a key out when a page has nothing for it, so every list gets a safe default here.
  const d = { ...rec.detail, breadcrumb: rec.detail.breadcrumb ?? [], factList: rec.detail.factList ?? [], facts: rec.detail.facts ?? {}, amenities: rec.detail.amenities ?? {}, nearby: rec.detail.nearby ?? [], images: rec.detail.images ?? [], point: rec.detail.point ?? null, pointIsApproximate: rec.detail.pointIsApproximate ?? false }, now = opts.now ?? new Date(), problems: string[] = [];
  const importKey = `${rec.source.site}:listing:${rec.source.externalId}`;
  const skip = (why: string): ListingBuild => ({ doc: null, importKey, problems: [why], incomplete: [] });
  // Some saved pages are the site's search-result pages, not a property: no price, no facts, no photos.
  if (!d.priceText && !d.images.length && !Object.keys(d.facts).length && !d.factList.length) return skip("not a listing page (no price, facts or photos)");

  const offer = (d.offerText ?? d.breadcrumb[0] ?? "").toLowerCase();
  const listingType: ListingType | null = /rent|let/.test(offer) ? "rent" : /sale/.test(offer) ? "sale" : null;
  if (!listingType) return skip(`unknown offer "${d.offerText}"`);
  const propertyType = propertyTypeOf(d.propertyTypeText, d.description) ?? propertyTypeOf(d.breadcrumb[1] ?? null, d.description)
    ?? propertyTypeIn(d.title) ?? propertyTypeIn(rec.source.url.split("/listings/")[1]);
  if (!propertyType) return skip(`unknown property type "${d.propertyTypeText}"`);
  const category = propertyTypeInfo(propertyType)!.category;

  // Location: the breadcrumb reads  For Sale > Apartment > Nairobi > Kileleshwa > 3 Bed
  const county = countyBySlug(toSlug((d.breadcrumb[2] ?? "").replace(/\s+county$/i, "")));
  const areaName = (d.breadcrumb[3] ?? d.locationText ?? "").trim();
  if (!county) problems.push(`county not recognised from "${d.breadcrumb[2]}"`);
  const areaSlug = toSlug(areaName) || null;
  const pt = d.point && inKenya(d.point.lat, d.point.lng) ? { type: "Point" as const, coordinates: [d.point.lng, d.point.lat] } : undefined;
  const address = d.locationText && d.locationText.trim().toLowerCase() !== areaName.toLowerCase() ? clip(d.locationText, LISTING_LIMITS.addressMax) : null;

  // Price
  const amount = num(d.priceText);
  const usd = /usd|\$/i.test(d.priceText ?? "");
  const rate = opts.usdToKes ?? USD_TO_KES_DEFAULT;
  const period = PERIODS_FOR[listingType][0]!;
  const price = amount && amount >= 1 ? { amount: Math.round(amount), amountKes: Math.round(amount * (usd ? rate : 1)), currency: usd ? ("USD" as const) : ("KES" as const), period, negotiable: false } : null;

  // Details
  const facts = Object.fromEntries(d.factList.map((f) => [f.label.toLowerCase(), f.value]));
  const rooms = (ROOM_TYPES as readonly string[]).includes(propertyType);
  const inText = (t: string | null | undefined) => { const m = (t ?? "").match(/\b(\d{1,2})\s*bed(?:room)?s?\b/i); return m ? Number(m[1]) : null; };
  const bedrooms = rooms ? (num(facts["bedrooms"] ?? facts["bedroom"]) ?? inText(d.title) ?? inText(d.breadcrumb[5]) ?? (propertyType === "bedsitter" || propertyType === "studio" || /\b(studio|bedsitter)s?\b/i.test(d.title ?? "") ? 0 : null)) : null;
  const bathrooms = rooms ? num(facts["bathrooms"] ?? facts["bathroom"]) : null;
  let areaFact: { value: number; unit: AreaUnit } | null = null;
  for (const f of d.factList) {
    const unit = UNITS[f.label.trim().toLowerCase()];
    if (unit && !f.value.trim().startsWith("~") && num(f.value)) { areaFact = { value: num(f.value)!, unit }; break; }
  }
  const sqm = areaFact ? toSqm(areaFact.value, areaFact.unit) : null;
  const details = {
    bedrooms, bathrooms, ensuiteBedrooms: null, servantQuarters: null, parkingSpaces: null,
    floorAreaSqm: category !== "land" && sqm ? sqm : null,
    plotAreaValue: category === "land" && areaFact ? areaFact.value : null, plotAreaUnit: category === "land" && areaFact ? areaFact.unit : null, plotAreaSqm: category === "land" && sqm ? sqm : null,
    floorLevel: null, totalFloors: null, yearBuilt: null, condition: null, furnishing: null, zoning: null,
  };

  // Features: known ones by key (only where they apply to this category), the rest as plain text extras.
  const keys = new Set<string>(), extra: string[] = [];
  for (const label of Object.values(d.amenities).flat()) {
    const k = featureKey(label);
    const f = k ? FEATURES.find((x) => x.key === k) : null;
    if (f && (f.for as readonly string[]).includes(category)) keys.add(f.key);
    else if (label.trim().length >= 1) extra.push(clip(label.trim(), LISTING_LIMITS.customFeatureMax));
  }

  // Nearby places: the closest few of each kind
  const perKind = new Map<string, number>();
  const nearby = [...d.nearby].filter((n) => n.name && n.name.trim().length >= 2).sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99)).flatMap((n) => {
    const category2 = NEARBY[n.category ?? 0] ?? "other";
    const c = perKind.get(category2) ?? 0;
    if (c >= LISTING_LIMITS.nearbyPerCategory) return [];
    perKind.set(category2, c + 1);
    const m = n.distanceKm == null ? null : Math.max(10, Math.min(LISTING_LIMITS.nearbyMaxMeters, Math.round(n.distanceKm * 1000)));
    return [{ category: category2, name: clip(n.name.trim(), LISTING_LIMITS.nearbyNameMax), distanceM: m }];
  }).slice(0, LISTING_LIMITS.nearbyMax);

  // Photos: only ones whose size was measured, since the schema needs width, height and bytes
  const images = d.images.filter((i) => i.url.startsWith("https://") && i.width && i.height && i.bytes && i.width >= LISTING_LIMITS.importedImageMin && i.height >= LISTING_LIMITS.importedImageMin).slice(0, LISTING_LIMITS.imagesMax).map((i, order) => ({
    id: randomUUID(), url: i.url, thumbUrl: null, width: i.width!, height: i.height!, bytes: Math.min(i.bytes!, LISTING_LIMITS.imageBytesMax), alt: clip((d.title ?? "Property photo"), LISTING_LIMITS.imageAltMax), caption: null, order, imported: true as const,
  }));

  // Words
  const where = [areaName, county?.name].filter(Boolean).join(", ");
  const typeLabel = propertyTypeInfo(propertyType)!.label;
  let title = clip((d.title ?? "").replace(/\s+/g, " ").trim(), LISTING_LIMITS.titleMax);
  if (title.length < LISTING_LIMITS.titleMin) title = clip(`${bedrooms ? `${bedrooms} bedroom ` : ""}${typeLabel} ${listingType === "sale" ? "for sale" : "to rent"} in ${where}`, LISTING_LIMITS.titleMax);
  let description = clip((d.description ?? "").trim(), LISTING_LIMITS.descriptionMax);
  if (description.length < LISTING_LIMITS.descriptionMin) description = clip(`${description ? description + " " : ""}${typeLabel} ${listingType === "sale" ? "for sale" : "to rent"} in ${where}.`.trim(), LISTING_LIMITS.descriptionMax);

  const id = opts.existing?.id ?? randomUUID();
  const referenceCode = opts.existing?.referenceCode ?? generateReferenceCode();
  const slug = opts.existing?.slug ?? buildListingSlug({ listingType, propertyType, bedrooms, areaSlug: areaSlug ?? county?.slug ?? "kenya", countySlug: county?.slug ?? "kenya", referenceCode });
  const doc = {
    _id: id, schemaVersion: 1 as const, slug, referenceCode, agencyId: opts.agencyId, createdBy: opts.createdBy, agentId: null,
    externalRef: d.referenceCode ? clip(d.referenceCode, LISTING_LIMITS.externalRefMax) : null,
    source: { kind: "scraper" as const, url: rec.source.url, externalId: String(rec.source.externalId), importedAt: now },
    listingType, category, propertyType, title, description, highlights: [],
    price, priceHistory: [],
    location: { countyCode: county?.code ?? null, county: county?.name ?? null, countySlug: county?.slug ?? null, subCounty: null, areaName, areaSlug, address, landmark: null, ...(pt ? { point: pt } : {}), hideExactLocation: d.pointIsApproximate },
    details,
    legal: { titleType: null, leaseYearsRemaining: null, titleDeedReady: null },
    rental: listingType === "rent" ? { depositMonths: null, minLeaseMonths: null, serviceChargeKes: null, utilitiesIncluded: [], availableFrom: null } : null,
    shortStay: null,
    sale: listingType === "sale" ? { paymentPlans: [] } : null,
    features: [...keys], customFeatures: [...new Set(extra)].slice(0, LISTING_LIMITS.customFeaturesMax),
    nearby, images, floorPlans: [], videoUrl: null, virtualTourUrl: null, contactPhone: null,
    status: "published" as "published" | "draft", closedReason: null,
    moderation: { reviewedBy: null, reviewedAt: null, rejectionReason: null }, verified: { isVerified: false, verifiedAt: null },
    promotion: { tier: "none" as const, until: null },
    stats: { views: 0, saves: 0, enquiries: 0, phoneReveals: 0, whatsappClicks: 0, shares: 0 },
    createdAt: now, updatedAt: now, publishedAt: (opts.existing?.publishedAt ?? now) as Date | null, expiresAt: new Date(now.getTime() + LISTING_LIMITS.listingLifetimeDays * 86_400_000) as Date | null, lastConfirmedAt: now as Date | null,
  };
  const incomplete = publishIssues(doc as never).map((i) => i.message);
  if (incomplete.length) Object.assign(doc, { status: "draft", publishedAt: null, expiresAt: null, lastConfirmedAt: null });
  const parsed = propertySchema.safeParse(doc);
  if (!parsed.success) return { doc: null, importKey, problems: [...problems, ...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)], incomplete };
  return { doc: parsed.data, importKey, problems, incomplete };
}
