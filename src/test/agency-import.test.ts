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
    expect(b.doc.serviceAreaNames).toEqual(["Karen", "Kilimani"]);
    expect(b.doc.story).toContain("A premier agency.");
    expect(b.doc.story).toContain("It serves clients in Karen and Kilimani.");
    expect(b.doc.verification.status).toBe("unverified");
    expect(b.importKey).toBe("buyrentkenya.com:agency:premier-gold-real-estate");
  });
  it("never copies the source's own contact details", () => {
    const b = buildAgency(rec, opts);
    expect(b.doc.contact).toEqual({ phone: "+254712345678", whatsapp: null, email: "info@hodii.co.ke", website: null, placeholder: true });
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

describe("a full real record (Splendour Real Estate)", () => {
  const splendour: ScrapedAgency = {
    source: { kind: "scraper", site: "buyrentkenya.com", directorySlug: "splendour-real-estate", url: "https://www.buyrentkenya.com/estate-agent/splendour-real-estate", scrapedAt: "2026-11-30T09:09:04.649491+00:00" },
    card: { name: "Splendour Real Estate", slug: "splendour-real-estate", listingCount: 33, serviceAreasPreview: "Kileleshwa, Kilimani, Lavington +3 more", featured: true },
    profile: {
      name: "Splendour Real Estate", tagline: "Real Estate Agency in Westlands", agencyType: "Real Estate Agency", areaName: "Westlands", addressLine: "Featured", countySlug: "nairobi",
      about: "Spendour Real Estate is a Real Estate Agency with offices located at Western Heights, Westlands, Kenya.",
      serviceAreas: ["Kileleshwa", "Kilimani", "Lavington", "Mombasa Road", "Nairobi West", "Westlands"], point: null, sourceAgencyId: "815b9689",
      forSaleCount: 24, forRentCount: 9, propertyTypesText: "apartments, houses, residential land, shops and villas",
      logo: { url: "https://images.buyrentkenya.com/3000927/x.png_medium.webp", width: 238, height: 197 },
    },
  };
  it("fills the profile instead of leaving it empty", () => {
    const b = buildAgency(splendour, opts);
    expect(b.problems).toEqual([]);
    expect(b.doc.address.street).toBeNull();
    expect(b.doc.serviceAreaNames).toEqual(["Kileleshwa", "Kilimani", "Lavington", "Mombasa Road", "Nairobi West", "Westlands"]);
    expect(b.doc.specialities).toEqual(["Apartments", "Houses", "Residential land", "Shops", "Villas"]);
    expect(b.doc.services).toEqual(["Property sales", "Lettings", "Valuation", "Viewings"]);
    expect(b.doc.hours).toMatch(/Mon to Fri/);
    expect(b.doc.story).toContain("It specialises in apartments, houses, residential land, shops and villas.");
    expect(b.doc.logo).toEqual({ url: "https://images.buyrentkenya.com/3000927/x.png_medium.webp", width: 238, height: 197 });
  });
  it("only offers lettings when the agency lets", () => {
    const b = buildAgency({ ...splendour, profile: { ...splendour.profile, forRentCount: 0 } }, opts);
    expect(b.doc.services).toEqual(["Property sales", "Valuation", "Viewings"]);
  });
  it("does not repeat the place when the about text already names it", () => {
    expect(buildAgency(splendour, opts).doc.story).not.toMatch(/based in Westlands/);
  });
});
