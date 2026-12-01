import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildListing, propertyTypeOf, type ScrapedListing } from "@/lib/import/listing-map";

const load = (n: string) => JSON.parse(readFileSync(`src/test/fixtures/scraped/listing-${n}.json`, "utf8")) as ScrapedListing;
const opts = { agencyId: "agency-1", createdBy: "user-1", now: new Date("2026-11-30T09:00:00Z") };

describe("scraped listings -> Hodii listings", () => {
  it.each(["sale", "rent", "land", "office", "warehouse"])("%s listing passes the site's own schema", (n) => {
    const b = buildListing(load(n), opts);
    expect(b.problems).toEqual([]);
    expect(b.doc).not.toBeNull();
    expect(b.doc!.source).toMatchObject({ kind: "scraper", externalId: expect.any(String) });
    expect(b.doc!.images.length).toBeGreaterThan(0);
    expect(b.doc!.status).toBe(b.incomplete.length ? "draft" : "published");
    expect(b.doc!.slug).toMatch(/hd-[2-9a-hj-km-np-z]{6}$/);
  });

  it("maps rent, sale, land and commercial correctly", () => {
    const rent = buildListing(load("rent"), opts).doc!;
    expect(rent).toMatchObject({ listingType: "rent", propertyType: "townhouse", price: { amount: 500000, period: "month" }, location: { county: "Nairobi", areaName: "Lavington" } });
    expect(rent.details.bedrooms).toBe(5);
    expect(rent.features).toContain("backup_generator");
    const land = buildListing(load("land"), opts).doc!;
    expect(land).toMatchObject({ category: "land", details: { bedrooms: null, plotAreaUnit: "acre", plotAreaValue: 0.81 } });
    expect(land.details.plotAreaSqm).toBeCloseTo(3277.9, 0);
    const wh = buildListing(load("warehouse"), opts).doc!;
    expect(wh).toMatchObject({ propertyType: "warehouse", listingType: "rent", location: { county: "Kiambu" } });
    expect(wh.details.floorAreaSqm).toBeCloseTo(901.2, 0);
  });

  it("a listing the page left incomplete is saved as a draft with the reason, not guessed", () => {
    const b = buildListing(load("sale"), opts);
    expect(b.doc!.status).toBe("draft");
    expect(b.incomplete.join(" ")).toMatch(/bathrooms/i);
    expect(b.doc!.publishedAt).toBeNull();
  });

  it("keeps amenities we have no key for as plain text, and never drops the listing", () => {
    const o = buildListing(load("office"), opts).doc!;
    expect(o.customFeatures.length).toBeGreaterThan(0);
  });

  it("re-importing keeps the same id, reference and link", () => {
    const first = buildListing(load("sale"), opts).doc!;
    const again = buildListing(load("sale"), { ...opts, existing: { id: first._id, referenceCode: first.referenceCode, slug: first.slug, publishedAt: first.publishedAt } }).doc!;
    expect([again._id, again.referenceCode, again.slug]).toEqual([first._id, first.referenceCode, first.slug]);
  });

  it("skips what it cannot place, with a reason", () => {
    const rec = load("sale"); rec.detail.propertyTypeText = "Spaceship"; rec.detail.breadcrumb[1] = "Spaceship"; rec.detail.title = "Odd place"; rec.source.url = "https://x.test/listings/odd-1";
    const b = buildListing(rec, opts);
    expect(b.doc).toBeNull(); expect(b.problems[0]).toMatch(/unknown property type/);
    expect(propertyTypeOf("Land", "great agricultural plot")).toBe("agricultural_land");
  });
});

describe("listing import: messy real-world data", () => {
  it("reads the type from the title when the type field says 'undefined'", async () => {
    const { propertyTypeOf, propertyTypeIn } = await import("@/lib/import/listing-map");
    expect(propertyTypeOf("undefined", null)).toBeNull();
    expect(propertyTypeOf("Residential Land", null)).toBe("residential_plot");
    expect(propertyTypeIn("4 Bedroom Serviced Apartment for sale in Kilimani")).toBe("serviced_apartment");
    expect(propertyTypeIn("3-bedroom-house-for-sale-karen-123")).toBe("house");
  });
});

describe("listing import: pages with nothing for a section", () => {
  it("does not crash when lists are missing", () => {
    const rec = load("sale") as unknown as { detail: Record<string, unknown> };
    for (const k of ["factList", "facts", "amenities", "nearby", "images", "breadcrumb", "point"]) delete rec.detail[k];
    expect(() => buildListing(rec as never, opts)).not.toThrow();
  });
});

describe("listing import: patterns seen in a real agency", () => {
  it("accepts singular fact labels, studios, and rejects search pages", () => {
    const a = load("sale") as unknown as { detail: Record<string, unknown> };
    a.detail["facts"] = { bedroom: "1", bathroom: "1", "m²": "60" }; a.detail["factList"] = [{ label: "Bedroom", value: "1" }, { label: "Bathroom", value: "1" }];
    const b = buildListing(a as never, opts);
    expect(b.doc?.details.bedrooms).toBe(1); expect(b.doc?.details.bathrooms).toBe(1);
    const s = load("sale") as unknown as { detail: Record<string, unknown> };
    s.detail = { ...s.detail, title: "Furnished Studio Apartments For Rent In Kilimani", facts: { bathroom: "1" }, factList: [{ label: "Bathroom", value: "1" }] };
    expect(buildListing(s as never, opts).doc?.details.bedrooms).toBe(0);
    const j = load("sale") as unknown as { detail: Record<string, unknown> };
    j.detail = { ...j.detail, priceText: null, images: [], facts: {}, factList: [], propertyTypeText: "undefined", title: "Apartments for Rent in Spring Valley, Nairobi" };
    const r = buildListing(j as never, opts);
    expect(r.doc).toBeNull(); expect(r.problems[0]).toMatch(/not a listing page/);
  });
});

describe("listing import: small photos", () => {
  it("keeps 450x600 photos on imported listings and flags them as imported", () => {
    const rec = load("sale") as unknown as { detail: { images: { url: string; width: number; height: number; bytes: number }[] } };
    rec.detail.images = [{ url: "https://images.example.test/a.webp", width: 450, height: 600, bytes: 40000 }, { url: "https://images.example.test/b.webp", width: 300, height: 200, bytes: 9000 }];
    const b = buildListing(rec as never, opts);
    expect(b.doc?.images.length).toBe(1);
    expect(b.doc?.images[0]?.imported).toBe(true);
    expect(b.incomplete.join()).not.toMatch(/photo/);
  });
});
