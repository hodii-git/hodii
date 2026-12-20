/**
 * What is kept about one search, and nothing more. Pure, so the privacy rules are tested.
 *
 * Kept: the filters used (type, category, areas, price range, bedrooms, features), how many listings answered, and
 * the kind of device. Not kept: the words a person typed (only whether there were any) and the shape or place of a
 * map search (only that one was used). The visitor is a one-way hash added on the server.
 */
export type SearchCriteria = {
  q?: string | undefined; listingType?: string | undefined; category?: string | undefined; propertyTypes?: string[] | undefined; countyCodes?: number[] | undefined;
  areaSlugs?: string[] | undefined; priceMin?: number | undefined; priceMax?: number | undefined; bedroomsMin?: number | undefined; features?: string[] | undefined;
  circle?: unknown; polygon?: unknown;
  // Everything else a search can carry (bathrooms, size, furnishing, condition, verified only) does not change what we record.
  [key: string]: unknown;
};

export type SearchEventFields = {
  listingType: string | null; category: string | null; propertyTypes: string[]; countyCodes: number[]; areaSlugs: string[];
  priceMin: number | null; priceMax: number | null; bedroomsMin: number | null; features: string[];
  hasText: boolean; hasMapShape: boolean; resultCount: number; zeroResults: boolean;
};

/** The criteria keys that the server accepts, so the browser never sends a page number or a sort order as a search. */
export const SEARCH_CRITERIA_KEYS = ["q", "listingType", "category", "propertyTypes", "countyCodes", "areaSlugs", "priceMin", "priceMax", "bedroomsMin", "bathroomsMin", "areaSqmMin", "areaSqmMax", "features", "furnishing", "verifiedOnly", "conditions", "circle", "polygon"] as const;

export const pickCriteria = (p: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(SEARCH_CRITERIA_KEYS.filter((k) => p[k] !== undefined && p[k] !== null).map((k) => [k, p[k]]));

/** True when the person actually asked for something. Opening the listings page with nothing set is browsing, not a search. */
export function hasSearchCriteria(c: SearchCriteria): boolean {
  return Boolean(
    c.q?.trim() || c.listingType || c.category || c.propertyTypes?.length || c.countyCodes?.length || c.areaSlugs?.length ||
    c.priceMin != null || c.priceMax != null || c.bedroomsMin != null || c.features?.length || c.circle || c.polygon,
  );
}

export function searchEventFields(c: SearchCriteria, resultCount: number): SearchEventFields {
  return {
    listingType: c.listingType ?? null, category: c.category ?? null,
    propertyTypes: [...(c.propertyTypes ?? [])].slice(0, 10), countyCodes: [...(c.countyCodes ?? [])].slice(0, 10), areaSlugs: [...(c.areaSlugs ?? [])].slice(0, 10),
    priceMin: c.priceMin ?? null, priceMax: c.priceMax ?? null, bedroomsMin: c.bedroomsMin ?? null, features: [...(c.features ?? [])].slice(0, 10),
    hasText: Boolean(c.q?.trim()), hasMapShape: Boolean(c.circle || c.polygon),
    resultCount: Math.max(0, Math.floor(resultCount)), zeroResults: resultCount <= 0,
  };
}
