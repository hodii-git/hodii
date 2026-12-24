import type { Candidate, Reason } from "@/lib/feed/taste";
import { typePlural } from "@/lib/feed/catalog";

/** One short sentence saying why a listing is on the personal shelf. */
export function reasonText(r: Reason | null, c: Pick<Candidate, "propertyType" | "areaName" | "listingType" | "bedrooms">): string | null {
  if (!r) return null;
  switch (r.dim) {
    case "type": return c.propertyType ? `Because you have been looking at ${typePlural(c.propertyType).toLowerCase()}` : null;
    case "area": return c.areaName ? `Because you have been looking in ${c.areaName}` : "Near where you have been looking";
    case "county": return "Where you have been searching";
    case "listing": return c.listingType === "rent" ? "Because you are looking to rent" : c.listingType === "sale" ? "Because you are looking to buy" : "Because you like short stays";
    case "beds": return c.bedrooms ? `${c.bedrooms} bedroom${c.bedrooms === 1 ? "" : "s"}, like the ones you viewed` : null;
    case "price": return "In the price range you have been looking at";
    case "features": return "Has features you looked for";
    case "agency": return "From an agency you have looked at";
    case "collab": return "People with similar taste liked this";
  }
}

/** The shelf's own subtitle, from the strongest dimension in the profile. */
export function shelfSubtitle(top: { listingType?: string | null; propertyType?: string | null; areaName?: string | null }): string {
  const what = top.propertyType ? typePlural(top.propertyType).toLowerCase() : "homes";
  const how = top.listingType === "rent" ? "to rent" : top.listingType === "sale" ? "for sale" : "";
  const where = top.areaName ? ` in ${top.areaName}` : "";
  return `Picked from your searches and saves: ${what}${how ? ` ${how}` : ""}${where} and more like them`;
}
