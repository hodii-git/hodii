import { describe, expect, it } from "vitest";
import { hasSearchCriteria, pickCriteria, searchEventFields } from "@/lib/search-events";

describe("what is kept about a search", () => {
  it("keeps the filters and the result count, and never the words typed", () => {
    const f = searchEventFields({ q: "2 bedroom near my house, call 0712 345678", listingType: "rent", countyCodes: [47], areaSlugs: ["kilimani"], priceMin: 40000, priceMax: 90000, bedroomsMin: 2, features: ["parking"] }, 14);
    expect(f).toEqual({ listingType: "rent", category: null, propertyTypes: [], countyCodes: [47], areaSlugs: ["kilimani"], priceMin: 40000, priceMax: 90000, bedroomsMin: 2, features: ["parking"], hasText: true, hasMapShape: false, resultCount: 14, zeroResults: false });
    expect(JSON.stringify(f)).not.toContain("0712");
    expect(JSON.stringify(f)).not.toContain("house");
  });
  it("keeps only that a map shape was used, not where it was", () => {
    const f = searchEventFields({ circle: { lat: -1.29, lng: 36.78, radiusM: 1500, label: "My street" }, polygon: [[36.7, -1.3], [36.8, -1.3], [36.8, -1.2]] }, 3);
    expect(f.hasMapShape).toBe(true);
    expect(JSON.stringify(f)).not.toContain("36.7");
    expect(JSON.stringify(f)).not.toContain("My street");
  });
  it("marks a search that found nothing, which is where unmet demand shows", () => {
    expect(searchEventFields({ listingType: "sale", areaSlugs: ["karen"], priceMax: 1_000_000 }, 0)).toMatchObject({ zeroResults: true, resultCount: 0 });
  });
  it("caps lists so one odd request cannot store a lot", () => {
    const many = Array.from({ length: 40 }, (_, i) => `area-${i}`);
    expect(searchEventFields({ areaSlugs: many }, 1).areaSlugs).toHaveLength(10);
  });
  it("does not count browsing as a search", () => {
    expect(hasSearchCriteria({})).toBe(false);
    expect(hasSearchCriteria({ q: "   " })).toBe(false);
    expect(hasSearchCriteria({ priceMin: 0 })).toBe(true);
    expect(hasSearchCriteria({ polygon: [[0, 0]] })).toBe(true);
    expect(hasSearchCriteria({ listingType: "rent" })).toBe(true);
  });
  it("sends only search fields, never the page, sort or seed", () => {
    expect(pickCriteria({ listingType: "rent", page: 3, pageSize: 24, sort: "newest", seed: 4, q: undefined, priceMax: 50000 })).toEqual({ listingType: "rent", priceMax: 50000 });
  });
});
