import { describe, expect, it } from "vitest";
import { reasonText, shelfSubtitle } from "@/lib/feed/reasons";

const c = { propertyType: "apartment", areaName: "Kilimani", listingType: "rent", bedrooms: 2 };
describe("reasons", () => {
  it("explains a pick in plain words", () => {
    expect(reasonText({ dim: "type", value: null }, c)).toBe("Because you have been looking at apartments");
    expect(reasonText({ dim: "area", value: null }, c)).toBe("Because you have been looking in Kilimani");
    expect(reasonText({ dim: "listing", value: null }, c)).toBe("Because you are looking to rent");
    expect(reasonText({ dim: "beds", value: null }, c)).toBe("2 bedrooms, like the ones you viewed");
    expect(reasonText({ dim: "collab", value: null }, c)).toBe("People with similar taste liked this");
    expect(reasonText(null, c)).toBeNull();
  });
  it("writes the shelf subtitle from the strongest interests", () => {
    expect(shelfSubtitle({ listingType: "rent", propertyType: "apartment", areaName: "Kilimani" })).toBe("Picked from your searches and saves: apartments to rent in Kilimani and more like them");
    expect(shelfSubtitle({})).toContain("homes");
  });
});
