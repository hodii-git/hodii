import { describe, expect, it } from "vitest";
import { buildAgencyStats, kes, statGroup } from "@/lib/agency-stats";

const rows = [
  { listingType: "sale", propertyType: "apartment", n: 19, min: 4_500_000, max: 30_000_000 },
  { listingType: "rent", propertyType: "apartment", n: 8, min: 65_000, max: 150_000 },
  { listingType: "sale", propertyType: "house", n: 2, min: 40_000_000, max: 140_000_000 },
  { listingType: "sale", propertyType: "villa", n: 1, min: 90_000_000, max: 90_000_000 },
  { listingType: "rent", propertyType: "house", n: 1, min: 300_000, max: 300_000 },
  { listingType: "rent", propertyType: "villa", n: 1, min: 580_000, max: 580_000 },
  { listingType: "sale", propertyType: "residential_plot", n: 2, min: 8_000_000, max: 12_000_000 },
  { listingType: "sale", propertyType: "shop", n: 1, min: 20_000_000, max: 20_000_000 },
];

describe("agency statistics", () => {
  const s = buildAgencyStats("Splendour Real Estate", rows);
  it("counts and ranges come from the listings", () => {
    expect(s.total).toBe(35);
    expect(s.sale).toEqual({ count: 25, min: 4_500_000, max: 140_000_000 });
    expect(s.rent).toEqual({ count: 10, min: 65_000, max: 580_000 });
  });
  it("splits each group into sale and rental shares", () => {
    const houses = s.groups.find((g) => g.group === "Houses")!;
    expect(houses.total).toBe(5);
    expect(houses.sale).toMatchObject({ share: 60, count: 3 });
    expect(houses.rental).toMatchObject({ share: 40, count: 2 });
    expect(houses.sale!.items).toEqual([{ label: "Houses", count: 2 }, { label: "Villas", count: 1 }]);
    const land = s.groups.find((g) => g.group === "Land")!;
    expect(land.sale?.share).toBe(100); expect(land.rental).toBeNull();
    expect(s.groups.map((g) => g.group)).toEqual(["Houses", "Apartments", "Land", "Commercial property"]);
  });
  it("writes a sentence from the numbers", () => {
    expect(s.summary).toContain("Splendour Real Estate has 35 active listings: 25 for sale and 10 to rent.");
    expect(s.summary).toContain("Sale prices run from KSh 4,500,000 to KSh 140,000,000");
    expect(s.summary).toContain("rentals from KSh 65,000 to KSh 580,000");
    expect(s.summary).toContain("Listings include apartments");
  });
  it("has nothing to show without live listings", () => {
    for (const empty of [buildAgencyStats("X", []), buildAgencyStats("X", [{ listingType: "sale", propertyType: "house", n: 0, min: null, max: null }])]) {
      expect(empty).toEqual({ total: 0, sale: { count: 0, min: null, max: null }, rent: { count: 0, min: null, max: null }, types: [], groups: [], summary: "" });
    }
  });
  it("handles a single listing and rent-only agencies", () => {
    const one = buildAgencyStats("Solo", [{ listingType: "rent", propertyType: "studio", n: 1, min: 25_000, max: 25_000 }]);
    expect(one.summary).toBe("Solo has 1 active listing: 1 to rent. Rental prices run from KSh 25,000 to KSh 25,000. Listings include studios.");
  });
  it("groups types sensibly and formats shillings", () => {
    expect([statGroup("penthouse"), statGroup("villa"), statGroup("farm_ranch"), statGroup("office"), statGroup("zzz")]).toEqual(["Apartments", "Houses", "Land", "Commercial property", "Other"]);
    expect(kes(1234567)).toBe("KSh 1,234,567");
  });
});
