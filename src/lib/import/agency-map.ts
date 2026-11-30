import { randomUUID } from "node:crypto";
import { AGENCY_LIMITS } from "@/lib/mongodb/limits";
import { countyBySlug, toSlug } from "@/lib/mongodb/kenya";
import { agencySchema } from "@/lib/mongodb/property-schemas";
import { DEFAULT_AGENCY_HOURS, defaultServices, listify } from "@/lib/agency-defaults";
import type { z } from "zod";

/** One agency as the Python scraper saved it (scraper/out/agencies/<slug>.json). Only the fields used here are typed. */
export type ScrapedAgency = {
  source: { kind: "scraper"; site: string; directorySlug: string; url: string; scrapedAt: string };
  card: { name: string; slug: string; listingCount: number | null; serviceAreasPreview: string | null; featured: boolean };
  profile: {
    name: string | null; tagline: string | null; agencyType: string | null; areaName: string | null; addressLine: string | null; about: string | null;
    countySlug?: string | null; areaSlug?: string | null; serviceAreas: string[]; point: { lat: number; lng: number } | null;
    logo?: { url: string; width: number; height: number } | null; sourceAgencyId: string | null;
    /** What the source site printed about the agency's listings. Kept for reference only: the profile's numbers come from live Hodii listings. */
    forSaleCount?: number | null; forRentCount?: number | null; propertyTypesText?: string | null;
    statisticsText?: string | null; listingCount?: number | null; listingMix?: unknown; salePriceRangeKes?: number[] | null; rentPriceRangeKes?: number[] | null;
  };
};

/** Stored on every imported agency only so the record is valid. It is flagged `placeholder`, so the site never shows or uses it: an imported agency has no phone, WhatsApp or email until the real agency adds its own. */
export type ImportContact = { phone: string; email: string };

export type AgencyKind = "estate_agency" | "developer" | "property_manager" | "owner";
export const kindOf = (type: string | null | undefined): AgencyKind => {
  const t = (type ?? "").toLowerCase();
  if (/develop/.test(t)) return "developer";
  if (/manage|facility|property management/.test(t)) return "property_manager";
  if (/owner|landlord/.test(t)) return "owner";
  return "estate_agency";
};

/** Cut at a sentence or word boundary, never mid-word. */
export function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return (end > max * 0.6 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s]+$/, "") + "…").trim();
}

/** "apartments, houses, residential land, shops and villas" -> ["Apartments", "Houses", "Residential land", "Shops", "Villas"] */
export function specialitiesOf(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  return (text ?? "").split(/,|\band\b/i).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 1 && x.length <= 40)
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()).filter((x) => !seen.has(x) && seen.add(x)).slice(0, AGENCY_LIMITS.specialitiesMax);
}

/** Neighbourhood names from the source, tidied and de-duplicated. */
export function areaNamesOf(list: string[] | null | undefined): string[] {
  const seen = new Set<string>();
  return (list ?? []).map((x) => x.replace(/\s+/g, " ").replace(/\+\s*\d+\s*more/i, "").trim()).filter((x) => x.length > 1 && x.length <= 60 && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, AGENCY_LIMITS.serviceAreaNamesMax);
}

/**
 * The profile text: the agency's own words first, then plain facts we already know (where it is, where it works, what it deals in).
 * Nothing is invented: every sentence comes from a scraped field.
 */
export function composeStory(a: { name: string; about: string | null; typeLine: string | null; area: string | null; county: string | null; areas: string[]; specialities: string[] }): string {
  const parts: string[] = [];
  const about = a.about?.trim() ?? "";
  if (about) parts.push(about);
  const lower = about.toLowerCase();
  const facts: string[] = [];
  const place = [a.area, a.county && a.county !== a.area ? a.county : null].filter(Boolean).join(", ");
  if (place && !(a.area && lower.includes(a.area.toLowerCase()))) facts.push(`${a.name} is ${a.typeLine ? `a ${a.typeLine.toLowerCase()}` : "a real estate agency"} based in ${place}.`);
  if (a.areas.length) facts.push(`It serves clients in ${listify(a.areas)}.`);
  if (a.specialities.length) facts.push(`It specialises in ${listify(a.specialities.map((x) => x.toLowerCase()))}.`);
  if (facts.length) parts.push(facts.join(" "));
  return parts.join("\n\n");
}

/** The site's address line is often a badge or a box number ("Featured", "43844"). Only keep text that reads like a real address. */
export function cleanStreet(line: string | null | undefined): string | null {
  const t = (line ?? "").replace(/\s+/g, " ").trim();
  if (t.length < 6 || !/[a-z]/i.test(t) || /^(featured|premium|verified|sponsored|new)$/i.test(t) || /^(p\.?\s?o\.?\s?box\s*)?[\d\s-]+(\s*(-|,)?\s*\d+)?$/i.test(t)) return null;
  return clip(t, 200);
}

export type AgencyBuild = { doc: z.infer<typeof agencySchema>; importKey: string; raw: ScrapedAgency; problems: string[] };

export function buildAgency(rec: ScrapedAgency, opts: { createdBy: string; contact: ImportContact; now?: Date; id?: string; slugTaken?: (slug: string) => boolean }): AgencyBuild {
  const p = rec.profile, now = opts.now ?? new Date();
  const name = (p.name ?? rec.card.name).replace(/\s+/g, " ").trim();
  let slug = toSlug(rec.card.slug) || toSlug(name);
  if (opts.slugTaken?.(slug)) slug = `${slug}-ke`;
  const county = p.countySlug ? countyBySlug(p.countySlug) : undefined;
  const area = p.areaName ?? null;
  const description = clip(p.about?.trim() || (p.tagline ? `${p.tagline}.` : `${name} is a real estate agency.`), AGENCY_LIMITS.descriptionMax);
  const kind = kindOf(p.agencyType);
  const areaNames = areaNamesOf(p.serviceAreas);
  const specialities = specialitiesOf(p.propertyTypesText);
  const hint = p.forSaleCount != null || p.forRentCount != null ? { sells: (p.forSaleCount ?? 0) > 0, lets: (p.forRentCount ?? 0) > 0 } : undefined;
  const story = composeStory({ name, about: p.about ?? null, typeLine: p.agencyType ?? null, area, county: county?.name ?? null, areas: areaNames, specialities });
  const doc = {
    _id: opts.id ?? randomUUID(), schemaVersion: 1 as const, slug, name: clip(name, AGENCY_LIMITS.nameMax), kind, legalName: null, description,
    logo: p.logo ? { url: p.logo.url, width: p.logo.width, height: p.logo.height } : null, cover: null,
    contact: { phone: opts.contact.phone, whatsapp: null, email: opts.contact.email, website: null, placeholder: true },
    address: { countyCode: county?.code ?? null, area, street: cleanStreet(p.addressLine) },
    serviceAreas: county ? [county.code] : [],
    ...(p.tagline ? { tagline: clip(p.tagline, AGENCY_LIMITS.taglineMax) } : {}),
    ...(story ? { story: clip(story, AGENCY_LIMITS.storyMax) } : {}),
    ...(areaNames.length ? { serviceAreaNames: areaNames } : {}),
    ...(specialities.length ? { specialities } : {}),
    services: defaultServices(kind, hint),
    hours: DEFAULT_AGENCY_HOURS,
    registration: { earbNumber: null, businessRegNumber: null },
    verification: { status: "unverified" as const, submittedAt: null, reviewedAt: null, reviewedBy: null, rejectionReason: null, documents: [] },
    status: "active" as const, suspendedReason: null, createdBy: opts.createdBy, createdAt: now, updatedAt: now,
  };
  const parsed = agencySchema.safeParse(doc);
  return { doc: (parsed.success ? parsed.data : doc) as never, importKey: `${rec.source.site}:agency:${rec.card.slug}`, raw: rec, problems: parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}
