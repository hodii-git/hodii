import type { PropertyCard } from "@/lib/property-dto";
import type { SearchUrl } from "@/lib/search-url";

/** Where a shelf's "See all" goes: a plain search when the shelf is one, otherwise its own full page. */
export type SeeAll = { to: "search"; search: SearchUrl } | { to: "collection"; id: string } | { to: "agencies" } | { to: "neighbourhoods" };

type Base = { id: string; title: string; subtitle?: string; seeAll: SeeAll };
export type ListingRail = Base & {
  kind: "listings"; items: PropertyCard[];
  /** For the personal shelf: why each listing was picked, by listing id ("Because you looked at apartments in Kilimani"). */
  reasons?: Record<string, string>;
  personal?: boolean;
};
export type AgencyTile = { slug: string; name: string; logo: string | null; verified: boolean; rating: { avg: number; count: number } | null; area: string | null; listings: number; tagline: string };
export type AgencyRail = Base & { kind: "agencies"; items: AgencyTile[] };
export type AreaTile = { key: string; countySlug: string; areaSlug: string; name: string; county: string; countyCode: number | null; listings: number; rating: number | null; reviews: number };
export type AreaRail = Base & { kind: "areas"; items: AreaTile[] };
export type Rail = ListingRail | AgencyRail | AreaRail;

export type FeedBatch = { rails: Rail[]; /** Offset to ask for next, or null when there are no more shelves. */ next: number | null };

/** What the browser remembers of the last few searches, sent along to personalise the shelf. Never stored on the server. */
export type RecentSearch = { listingType?: string; propertyTypes?: string[]; countyCodes?: number[]; areaSlugs?: string[]; priceMin?: number; priceMax?: number; bedroomsMin?: number; features?: string[]; at: number };
