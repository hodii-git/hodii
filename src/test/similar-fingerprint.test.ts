import { describe, expect, it } from "vitest";
import { listingFingerprint } from "@/lib/similar.server";

const base = { title: "3-bedroom, 2-bath apartment for sale in Lavington", price: { amountKes: 9000000 }, agencyId: "a1", details: { bedrooms: 3 }, location: { areaName: "Lavington" } };

describe("listingFingerprint", () => {
  it("treats a reposted advert as the same", () => {
    expect(listingFingerprint({ ...base, _id: "x" })).toBe(listingFingerprint({ ...base, title: "3-Bedroom 2-Bath apartment for sale in LAVINGTON!", _id: "y" }));
  });
  it("tells different adverts apart", () => {
    const f = listingFingerprint(base);
    expect(listingFingerprint({ ...base, price: { amountKes: 9500000 } })).not.toBe(f);
    expect(listingFingerprint({ ...base, agencyId: "a2" })).not.toBe(f);
    expect(listingFingerprint({ ...base, details: { bedrooms: 4 } })).not.toBe(f);
  });
});
