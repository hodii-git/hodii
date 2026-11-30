import { randomUUID } from "node:crypto";
import { AGENCY_LIMITS } from "@/lib/mongodb/limits";
import { countyBySlug, toSlug } from "@/lib/mongodb/kenya";
import { agencySchema } from "@/lib/mongodb/property-schemas";
import type { z } from "zod";

/** One agency as the Python scraper saved it (scraper/out/agencies/<slug>.json). Only the fields used here are typed. */
export type ScrapedAgency = {
  source: { kind: "scraper"; site: string; directorySlug: string; url: string; scrapedAt: string };
  card: { name: string; slug: string; listingCount: number | null; serviceAreasPreview: string | null; featured: boolean };
  profile: {
    name: string | null; tagline: string | null; agencyType: string | null; areaName: string | null; addressLine: string | null; about: string | null;
    countySlug?: string | null; areaSlug?: string | null; serviceAreas: string[]; point: { lat: number; lng: number } | null;
    logo?: { url: string; width: number; height: number } | null; sourceAgencyId: string | null;
  };
};

/** What every imported agency shows as its contact until the real agency claims it. The site hides agencies' own numbers, so we never invent or copy one. */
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

export type AgencyBuild = { doc: z.infer<typeof agencySchema>; importKey: string; raw: ScrapedAgency; problems: string[] };

export function buildAgency(rec: ScrapedAgency, opts: { createdBy: string; contact: ImportContact; now?: Date; id?: string; slugTaken?: (slug: string) => boolean }): AgencyBuild {
  const p = rec.profile, now = opts.now ?? new Date();
  const name = (p.name ?? rec.card.name).replace(/\s+/g, " ").trim();
  let slug = toSlug(rec.card.slug) || toSlug(name);
  if (opts.slugTaken?.(slug)) slug = `${slug}-ke`;
  const county = p.countySlug ? countyBySlug(p.countySlug) : undefined;
  const area = p.areaName ?? null;
  const description = clip(p.about?.trim() || (p.tagline ? `${p.tagline}.` : `${name} is a real estate agency.`), AGENCY_LIMITS.descriptionMax);
  const doc = {
    _id: opts.id ?? randomUUID(), schemaVersion: 1 as const, slug, name: clip(name, AGENCY_LIMITS.nameMax), kind: kindOf(p.agencyType), legalName: null, description,
    logo: p.logo ?? null, cover: null,
    contact: { phone: opts.contact.phone, whatsapp: null, email: opts.contact.email, website: null },
    address: { countyCode: county?.code ?? null, area, street: null },
    serviceAreas: county ? [county.code] : [],
    ...(p.tagline ? { tagline: clip(p.tagline, AGENCY_LIMITS.taglineMax) } : {}),
    ...(p.serviceAreas.length ? { story: clip(`Service areas: ${p.serviceAreas.join(", ")}.`, AGENCY_LIMITS.storyMax) } : {}),
    registration: { earbNumber: null, businessRegNumber: null },
    verification: { status: "unverified" as const, submittedAt: null, reviewedAt: null, reviewedBy: null, rejectionReason: null, documents: [] },
    status: "active" as const, suspendedReason: null, createdBy: opts.createdBy, createdAt: now, updatedAt: now,
  };
  const parsed = agencySchema.safeParse(doc);
  return { doc: (parsed.success ? parsed.data : doc) as never, importKey: `${rec.source.site}:agency:${rec.card.slug}`, raw: rec, problems: parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}
