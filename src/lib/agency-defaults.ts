/**
 * Things every agency profile shows until the agency changes them. Kept in one place so the importer, the profile page
 * and the dashboard agree. Nothing here is a claim about a specific agency's numbers: counts and prices on the profile
 * always come from live listings.
 */
export type AgencyKindKey = "estate_agency" | "developer" | "property_manager" | "owner";

/** The banner shown behind an agency's logo until it uploads its own. */
export const DEFAULT_AGENCY_COVER = "https://kennassociates.co.ke/wp-content/uploads/2024/07/hero7b.jpg";

/** Office hours that fit most Kenyan agencies. Shown until the agency sets its own. */
export const DEFAULT_AGENCY_HOURS = "Mon to Fri 8:00 to 17:00, Sat 9:00 to 13:00, Sun closed";

const BASE_SERVICES: Record<AgencyKindKey, string[]> = {
  estate_agency: ["Property sales", "Lettings", "Valuation", "Viewings"],
  developer: ["Off-plan sales", "New developments", "Project marketing", "Site visits"],
  property_manager: ["Property management", "Rent collection", "Tenant placement", "Maintenance", "Inspections"],
  owner: ["Direct from the owner"],
};

/** Services to start a profile with. `sells` and `lets` come from what the agency actually lists, when that is known. */
export function defaultServices(kind: AgencyKindKey, hint?: { sells?: boolean | undefined; lets?: boolean | undefined }): string[] {
  const base = BASE_SERVICES[kind] ?? BASE_SERVICES.estate_agency;
  if (kind !== "estate_agency" || !hint || (hint.sells === undefined && hint.lets === undefined)) return [...base];
  return base.filter((s) => (s === "Property sales" ? hint.sells !== false : s === "Lettings" ? hint.lets !== false : true));
}

/** "a, b and c" */
export function listify(items: string[]): string {
  const xs = items.map((s) => s.trim()).filter(Boolean);
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
