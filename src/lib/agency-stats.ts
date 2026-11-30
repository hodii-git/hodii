import { PROPERTY_TYPES, propertyTypeInfo } from "./mongodb/taxonomy";

/**
 * The "Listing statistics" of an agency profile. Always worked out from the agency's live listings on Hodii, never stored or copied
 * from another site, so it is right the moment a listing is published, sold or taken down. With no live listings there are no statistics.
 */
export type StatRow = { listingType: string; propertyType: string; n: number; min: number | null; max: number | null };
export type Split = { share: number; count: number; items: { label: string; count: number }[] };
export type StatGroup = { group: string; total: number; sale: Split | null; rental: Split | null };
export type PriceRange = { count: number; min: number | null; max: number | null };
export type AgencyStats = { total: number; sale: PriceRange; rent: PriceRange; types: { label: string; count: number }[]; groups: StatGroup[]; summary: string };

/** The headings the statistics are grouped under (the same way people think about property). */
const HOUSES = new Set(["house", "villa", "mansion", "bungalow", "townhouse", "maisonette", "cottage"]);
export function statGroup(propertyType: string): string {
  const info = propertyTypeInfo(propertyType);
  if (!info) return "Other";
  if (info.category === "land") return "Land";
  if (info.category === "commercial") return "Commercial property";
  return HOUSES.has(propertyType) ? "Houses" : "Apartments";
}
const ORDER = ["Houses", "Apartments", "Land", "Commercial property", "Other"];

export const kes = (n: number) => `KSh ${Math.round(n).toLocaleString("en-KE")}`;
const plural = (key: string) => PROPERTY_TYPES.find((t) => t.key === key)?.plural ?? key;

const lowerFirst = (s: string) => (s.length > 1 && s[1] === s[1]!.toLowerCase() ? s.charAt(0).toLowerCase() + s.slice(1) : s);
function listify(xs: string[]) { return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`; }

export function buildAgencyStats(name: string, rows: StatRow[]): AgencyStats {
  const live = rows.filter((r) => r.n > 0);
  const total = live.reduce((n, r) => n + r.n, 0);
  const range = (types: string[]): PriceRange => {
    const rs = live.filter((r) => types.includes(r.listingType));
    const mins = rs.map((r) => r.min).filter((x): x is number => x != null), maxs = rs.map((r) => r.max).filter((x): x is number => x != null);
    return { count: rs.reduce((n, r) => n + r.n, 0), min: mins.length ? Math.min(...mins) : null, max: maxs.length ? Math.max(...maxs) : null };
  };
  const sale = range(["sale"]), rent = range(["rent", "short_stay"]);

  const byType = new Map<string, number>();
  for (const r of live) byType.set(r.propertyType, (byType.get(r.propertyType) ?? 0) + r.n);
  const types = [...byType].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ label: plural(key), count }));

  const groups: StatGroup[] = ORDER.flatMap((g) => {
    const rs = live.filter((r) => statGroup(r.propertyType) === g);
    const gt = rs.reduce((n, r) => n + r.n, 0);
    if (!gt) return [];
    const split = (kinds: string[]): Split | null => {
      const part = rs.filter((r) => kinds.includes(r.listingType)); const count = part.reduce((n, r) => n + r.n, 0);
      if (!count) return null;
      const per = new Map<string, number>(); for (const r of part) per.set(plural(r.propertyType), (per.get(plural(r.propertyType)) ?? 0) + r.n);
      return { share: Math.round((count / gt) * 100), count, items: [...per].sort((a, b) => b[1] - a[1]).map(([label, c]) => ({ label, count: c })) };
    };
    return [{ group: g, total: gt, sale: split(["sale"]), rental: split(["rent", "short_stay"]) }];
  });

  let summary = "";
  if (total > 0) {
    const parts = [sale.count ? `${sale.count} for sale` : "", rent.count ? `${rent.count} to rent` : ""].filter(Boolean);
    const prices = [
      sale.min != null && sale.max != null ? `Sale prices run from ${kes(sale.min)} to ${kes(sale.max)}` : "",
      rent.min != null && rent.max != null ? `${sale.min != null ? "rentals" : "Rental prices run"} from ${kes(rent.min)} to ${kes(rent.max)}` : "",
    ].filter(Boolean).join(", and ");
    const kinds = types.slice(0, 5).map((t) => lowerFirst(t.label));
    summary = `${name} has ${total} active ${total === 1 ? "listing" : "listings"}${parts.length ? `: ${parts.join(" and ")}` : ""}.${prices ? ` ${prices}.` : ""}${kinds.length ? ` Listings include ${listifyKinds(kinds)}.` : ""}`;
  }
  return { total, sale, rent, types, groups, summary };
}
const listifyKinds = (k: string[]) => listify(k);
