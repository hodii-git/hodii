import { describe, expect, it } from "vitest";
import { EMPTY_INVENTORY, MIN_ITEMS, featureTitle, planShelves, typeTitle, type Inventory } from "@/lib/feed/catalog";

const inv: Inventory = {
  total: 900,
  types: [
    { listingType: "sale", propertyType: "apartment", n: 220 }, { listingType: "rent", propertyType: "apartment", n: 310 }, { listingType: "rent", propertyType: "villa", n: 24 },
    { listingType: "rent", propertyType: "bedsitter", n: 70 }, { listingType: "sale", propertyType: "land", n: 3 }, { listingType: "short_stay", propertyType: "apartment", n: 12 },
  ],
  places: [
    { listingType: "rent", propertyType: "apartment", countyCode: 47, countyName: "Nairobi", areaSlug: "kilimani", areaName: "Kilimani", n: 58 },
    { listingType: "rent", propertyType: "villa", countyCode: 47, countyName: "Nairobi", areaSlug: "runda", areaName: "Runda", n: 9 },
    { listingType: "sale", propertyType: "house", countyCode: 1, countyName: "Mombasa", areaSlug: "nyali", areaName: "Nyali", n: 2 },
  ],
  features: [{ listingType: "sale", feature: "swimming_pool", n: 40 }, { listingType: "rent", feature: "swimming_pool", n: 30 }, { listingType: "rent", feature: "fibre_internet", n: 8 }, { listingType: "rent", feature: "cctv", n: 2 }],
  negotiable: [{ listingType: "rent", n: 33 }, { listingType: "sale", n: 4 }],
  counties: [{ countyCode: 47, countyName: "Nairobi", countySlug: "nairobi", n: 700 }, { countyCode: 1, countyName: "Mombasa", countySlug: "mombasa", n: 120 }],
  priceDrops: 14, furnishedRent: 21, agencies: 40, areasRated: 25,
};

describe("shelf plan", () => {
  it("writes natural titles from the data", () => {
    const titles = planShelves(inv, { day: 5 }).map((s) => s.title);
    expect(titles).toContain("Apartments to rent");
    expect(titles).toContain("Villas to rent in Runda");
    expect(titles).toContain("Apartments to rent in Kilimani");
    expect(titles).toContain("Homes with a swimming pool");
    expect(titles).toContain("Rent negotiable");
    expect(titles).toContain("Top rated neighbourhoods");
    expect(titles).toContain("Top agencies");
  });

  it("leaves out combinations that do not have enough listings to fill a shelf", () => {
    const titles = planShelves(inv, { day: 5 }).map((s) => s.title);
    expect(titles).not.toContain("Land for sale");
    expect(titles).not.toContain("Houses for sale in Nyali");
    expect(titles).not.toContain("Homes with CCTV");
    for (const s of planShelves(inv)) if (s.kind === "listings") expect(s.count).toBeGreaterThanOrEqual(MIN_ITEMS);
  });

  it("adds a shelf for the visitor's own county when it has stock", () => {
    const withCounty = planShelves(inv, { county: { code: 47, name: "Nairobi" } });
    expect(withCounty[0]!.title).toBe("Top in Nairobi");
    expect(planShelves(inv, { county: { code: 99, name: "Nowhere" } }).some((s) => s.title.startsWith("Top in"))).toBe(false);
  });

  it("opens with the shelves everyone should see, then varies the kinds and rotates by day", () => {
    const plan = planShelves(inv, { day: 10 });
    expect(plan.slice(0, 4).every((s) => s.family === "core")).toBe(true);
    const families = plan.slice(4, 12).map((s) => s.family);
    expect(new Set(families).size).toBeGreaterThan(2);
    expect(planShelves(inv, { day: 10 }).map((s) => s.id)).toEqual(plan.map((s) => s.id));
    expect(planShelves(inv, { day: 11 }).map((s) => s.id)).not.toEqual(plan.map((s) => s.id));
  });

  it("has unique ids, respects the cap, and copes with an empty database", () => {
    const plan = planShelves(inv, { maxShelves: 10 });
    expect(plan).toHaveLength(10);
    expect(new Set(planShelves(inv).map((s) => s.id)).size).toBe(planShelves(inv).length);
    expect(planShelves(EMPTY_INVENTORY)).toEqual([]);
  });

  it("titles types and amenities the way people say them", () => {
    expect(typeTitle("sale", "apartment")).toBe("Apartments for sale");
    expect(typeTitle("short_stay", "villa")).toBe("Villas for short stays");
    expect(featureTitle("gated_community")).toBe("Gated community living");
    expect(featureTitle("fitted_kitchen")).toBe("Homes with a fitted kitchen");
    expect(featureTitle("study_room")).toMatch(/^Homes with /);
  });
});
