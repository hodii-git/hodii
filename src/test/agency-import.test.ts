import { describe, expect, it } from "vitest";
import { buildAgency, clip, kindOf, type ScrapedAgency } from "@/lib/import/agency-map";

const rec: ScrapedAgency = {
  source: { kind: "scraper", site: "buyrentkenya.com", directorySlug: "premier-gold-real-estate", url: "https://www.buyrentkenya.com/estate-agent/premier-gold-real-estate", scrapedAt: "2026-11-30T08:00:00+00:00" },
  card: { name: "Arkaya Real Estate", slug: "premier-gold-real-estate", listingCount: 121, serviceAreasPreview: null, featured: false },
  profile: { name: "Arkaya Real Estate", tagline: "Real Estate Agency in Lavington", agencyType: "Real Estate Agency", areaName: "Lavington", addressLine: "43844", about: "A premier agency.", countySlug: "nairobi", areaSlug: "lavington", serviceAreas: ["Karen", "Kilimani"], point: { lat: -1.27, lng: 36.78 }, logo: { url: "https://images.buyrentkenya.com/x.webp", width: 400, height: 400 }, sourceAgencyId: "fc5ef651" },
};
const opts = { createdBy: "11111111-1111-4111-8111-111111111111", contact: { phone: "+254712345678", email: "info@hodii.co.ke" } };

describe("agency import mapping", () => {
  it("builds a document the agency schema accepts", () => {
    const b = buildAgency(rec, opts);
    expect(b.problems).toEqual([]);
    expect(b.doc.address).toEqual({ countyCode: 47, area: "Lavington", street: null });
    expect(b.doc.serviceAreas).toEqual([47]);
    expect(b.doc.story).toBe("Service areas: Karen, Kilimani.");
    expect(b.doc.verification.status).toBe("unverified");
    expect(b.importKey).toBe("buyrentkenya.com:agency:premier-gold-real-estate");
  });
  it("never copies the source's own contact details", () => {
    const b = buildAgency(rec, opts);
    expect(b.doc.contact).toEqual({ phone: "+254712345678", whatsapp: null, email: "info@hodii.co.ke", website: null });
  });
  it("falls back politely when the profile has no about text or logo", () => {
    const b = buildAgency({ ...rec, profile: { ...rec.profile, about: null, logo: null } }, opts);
    expect(b.problems).toEqual([]);
    expect(b.doc.description).toBe("Real Estate Agency in Lavington.");
    expect(b.doc.logo).toBeNull();
  });
  it("renames a slug that is already used", () => { expect(buildAgency(rec, { ...opts, slugTaken: () => true }).doc.slug).toBe("premier-gold-real-estate-ke"); });
  it("reports a problem instead of writing bad data", () => { expect(buildAgency(rec, { ...opts, contact: { phone: "123", email: "x" } }).problems.length).toBeGreaterThan(0); });
  it("picks the agency kind from the site's wording", () => {
    expect(kindOf("Real Estate Agency")).toBe("estate_agency");
    expect(kindOf("Property Developer")).toBe("developer");
    expect(kindOf("Property Management Company")).toBe("property_manager");
  });
  it("clips at a sentence or word, never mid-word", () => {
    expect(clip("One. Two three four five six seven eight nine ten", 30)).toBe("One. Two three four five six…");
    expect(clip("short", 30)).toBe("short");
  });
});

describe("cleanStreet", () => {
  it("drops badges and bare numbers, keeps real addresses", async () => {
    const { cleanStreet } = await import("@/lib/import/agency-map");
    expect(cleanStreet("Featured")).toBeNull();
    expect(cleanStreet("43844")).toBeNull();
    expect(cleanStreet("P.O. Box 43844")).toBeNull();
    expect(cleanStreet(null)).toBeNull();
    expect(cleanStreet("Western Heights, Waiyaki Way, Westlands")).toBe("Western Heights, Waiyaki Way, Westlands");
  });
});
