import { randomUUID } from "node:crypto";
import { DEVELOPMENT_LIMITS, LISTING_LIMITS, USD_TO_KES_DEFAULT } from "@/lib/mongodb/limits";
import { countyBySlug, inKenya, toSlug } from "@/lib/mongodb/kenya";
import { developmentSchema } from "@/lib/mongodb/property-schemas";
import { FEATURES } from "@/lib/mongodb/taxonomy";
import { clip } from "./agency-map";
import { propertyTypeOf } from "./listing-map";

/** One development as the Python scraper saved it (scraper/out/developments/<slug>.json). */
export type ScrapedDevelopment = {
  source: { kind: "scraper"; site: string; externalId: string | number; url: string; scrapedAt: string };
  development: {
    url: string; title: string | null; locationText: string | null; fromPriceText: string | null; deliveryText: string | null; totalUnits: number | null;
    description: string | null; point: { lat: number; lng: number } | null; sourceAgencyId: string | null; sourceProjectId?: string | null;
    unitTypes: { label: string | null; available: number | null; sizeText: string | null; priceText: string | null; listingUrls: string[] }[];
    images: { url: string; largeUrl?: string; width?: number; height?: number; bytes?: number }[];
  };
};

export type DevelopmentBuild = { doc: ReturnType<typeof developmentSchema.parse> | null; importKey: string; problems: string[]; incomplete: string[] };

/** Money in the site's wording: "From KSh 7,800,000", "USD 120,000", "KES 7.8M". Returns whole shillings, or null. */
export function parsePrice(text: string | null | undefined, usdToKes = USD_TO_KES_DEFAULT): number | null {
  const t = (text ?? "").replace(/,/g, "");
  const m = t.match(/(\d+(?:\.\d+)?)\s*(m|million|k)?\b/i);
  if (!m) return null;
  let n = Number(m[1]);
  const unit = (m[2] ?? "").toLowerCase();
  if (unit === "m" || unit === "million") n *= 1_000_000; else if (unit === "k") n *= 1_000;
  if (/\b(usd|us\$|\$)/i.test(t)) n *= usdToKes;
  n = Math.round(n);
  return n >= 1 ? n : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Q4 2027", "December 2026", "2028", "Ready", "TBA" → status and date. Unknown wording is not guessed at: it stays off_plan. */
export function deliveryOf(text: string | null, now: Date): { status: "off_plan" | "under_construction" | "completed"; date: Date | null } {
  const t = (text ?? "").trim().toLowerCase();
  if (/ready|completed|handed over|move.?in/.test(t)) return { status: "completed", date: null };
  const y = t.match(/(20\d{2})/);
  if (!y) return { status: "off_plan", date: null };
  const year = Number(y[1]);
  const q = t.match(/q([1-4])/);
  const mi = MONTHS.findIndex((m) => t.includes(m));
  const month = q ? Number(q[1]) * 3 - 1 : mi >= 0 ? mi : 11;
  const date = new Date(Date.UTC(year, month + 1, 0));
  return date.getTime() < now.getTime() ? { status: "completed", date } : { status: "under_construction", date };
}

export function buildDevelopment(rec: ScrapedDevelopment, opts: { agencyId: string; createdBy: string; countyHint?: string | null; now?: Date; existing?: { id: string; slug: string; publishedAt: Date | null }; usdToKes?: number }): DevelopmentBuild {
  const now = opts.now ?? new Date();
  const d = rec.development;
  const importKey = `${rec.source.site}:development:${rec.source.externalId}`;
  const problems: string[] = [];
  const incomplete: string[] = [];

  const title = (d.title ?? "").replace(/\s+/g, " ").trim();
  const name = clip(title.replace(/\s+in\s+.+$/i, "").trim() || title, DEVELOPMENT_LIMITS.nameMax);
  if (name.length < DEVELOPMENT_LIMITS.nameMin) problems.push("no usable name");

  // County: a hint from one of its own unit listings (their breadcrumb names it), else a county named in the location text
  const parts = (d.locationText ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const county = countyBySlug(toSlug((opts.countyHint ?? "").replace(/\s+county$/i, ""))) ?? parts.map((p) => countyBySlug(toSlug(p.replace(/\s+county$/i, "")))).find(Boolean) ?? null;
  const areaName = clip(parts[0] ?? county?.name ?? "Kenya", LISTING_LIMITS.areaNameMax);
  const pt = d.point && inKenya(d.point.lat, d.point.lng) ? { type: "Point" as const, coordinates: [d.point.lng, d.point.lat] as [number, number] } : null;
  if (!county) incomplete.push("County not known (the page does not name it)");

  const unitTypes = d.unitTypes.slice(0, DEVELOPMENT_LIMITS.unitTypesMax).flatMap((u) => {
    const label = clip((u.label ?? "").trim(), 60);
    if (!label) return [];
    const beds = /studio|bedsitter/i.test(label) ? 0 : Number((label.match(/(\d+)\s*bed/i) ?? [])[1] ?? NaN);
    return [{
      label, propertyType: propertyTypeOf(label.replace(/^\d+\s*bed(room)?s?\s*/i, ""), null) ?? "apartment",
      bedrooms: Number.isFinite(beds) && beds <= LISTING_LIMITS.bedroomsMax ? beds : null,
      priceFrom: parsePrice(u.priceText, opts.usdToKes), unitsAvailable: u.available != null && u.available >= 0 ? u.available : null,
    }];
  });

  const prices = [parsePrice(d.fromPriceText, opts.usdToKes), ...unitTypes.map((u) => u.priceFrom)].filter((n): n is number => n != null);
  const priceFrom = prices.length ? Math.min(...prices) : null;
  const top = Math.max(0, ...unitTypes.map((u) => u.priceFrom ?? 0));
  const priceTo = priceFrom != null && top > priceFrom ? top : null;
  const delivery = deliveryOf(d.deliveryText, now);

  const text = (d.description ?? "").toLowerCase();
  const features = FEATURES.filter((f) => text.includes(f.label.toLowerCase())).map((f) => f.key).slice(0, LISTING_LIMITS.featuresMax);

  const images = d.images.filter((i) => i.url.startsWith("https://") && i.width && i.height && i.bytes && i.width >= LISTING_LIMITS.importedImageMin && i.height >= LISTING_LIMITS.importedImageMin).slice(0, DEVELOPMENT_LIMITS.imagesMax).map((i, order) => ({
    id: randomUUID(), url: i.url, thumbUrl: null, width: i.width!, height: i.height!, bytes: Math.min(i.bytes!, LISTING_LIMITS.imageBytesMax), alt: clip(name, LISTING_LIMITS.imageAltMax), caption: null, order, imported: true as const,
  }));
  if (!images.length) incomplete.push("No photo with a measured size");

  let description = clip((d.description ?? "").trim(), DEVELOPMENT_LIMITS.descriptionMax);
  if (description.length < DEVELOPMENT_LIMITS.descriptionMin) description = clip(`${description ? description + " " : ""}${name}, a new development in ${[areaName, county?.name].filter(Boolean).join(", ")}.`.trim(), DEVELOPMENT_LIMITS.descriptionMax);

  const slugBase = toSlug(name) || "development";
  const id = opts.existing?.id ?? randomUUID();
  const slug = opts.existing?.slug ?? `${slugBase}-${id.slice(0, 6)}`;
  const publish = !incomplete.length;
  const doc = {
    _id: id, schemaVersion: 1 as const, slug, agencyId: opts.agencyId, createdBy: opts.createdBy,
    name, description, status: delivery.status, publishStatus: (publish ? "published" : "draft") as "published" | "draft",
    location: { countyCode: county?.code ?? null, county: county?.name ?? null, countySlug: county?.slug ?? null, subCounty: null, areaName, areaSlug: toSlug(areaName) || null, address: null, landmark: null, ...(pt ? { point: pt } : {}), hideExactLocation: false },
    completionDate: delivery.date, priceFrom, priceTo, currency: "KES" as const, unitTypes, features, images, brochureUrl: null, videoUrl: null,
    stats: { views: 0, enquiries: 0 }, createdAt: now, updatedAt: now, publishedAt: publish ? (opts.existing?.publishedAt ?? now) : null,
    source: { kind: "scraper" as const, url: rec.source.url, externalId: String(rec.source.externalId), importedAt: now },
  };
  const parsed = developmentSchema.safeParse(doc);
  if (!parsed.success) return { doc: null, importKey, problems: [...problems, ...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)], incomplete };
  return { doc: problems.length ? null : parsed.data, importKey, problems, incomplete };
}
