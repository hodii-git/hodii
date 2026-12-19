import { describe, expect, it } from "vitest";
import { DedupeIndex, compare, keeper, photoKey, type FpDoc } from "@/lib/import/fingerprint";

const doc = (id: string, o: Partial<FpDoc> = {}): FpDoc => ({ _id: id, agencyId: "a1", listingType: "rent", propertyType: "apartment", title: "2 bedroom apartment in Kilimani", price: { amountKes: 65000 }, details: { bedrooms: 2, bathrooms: 2 }, location: { areaSlug: "kilimani" }, images: [{ url: "https://cdn/x/1.jpg?w=100" }, { url: "https://cdn/x/2.jpg" }], ...o });

describe("same listing, found twice", () => {
  it("matches the same photos at the same price, even with a different query string", () => {
    expect(compare(doc("a"), doc("b", { images: [{ url: "https://cdn/x/1.jpg?w=800" }] }))).toBe("certain");
  });
  it("keeps two units with the same specs but different photos apart", () => {
    expect(compare(doc("a"), doc("b", { images: [{ url: "https://cdn/y/9.jpg" }] }))).toBeNull();
  });
  it("never matches across agencies, deal types or prices", () => {
    expect(compare(doc("a"), doc("b", { agencyId: "a2" }))).toBeNull();
    expect(compare(doc("a"), doc("b", { listingType: "sale" }))).toBeNull();
    expect(compare(doc("a"), doc("b", { price: { amountKes: 70000 } }))).toBeNull();
  });
  it("calls identical text without photos only probable", () => {
    expect(compare(doc("a", { images: [] }), doc("b", { images: [] }))).toBe("probable");
    expect(compare(doc("a", { images: [] }), doc("b", { images: [], title: "Different place" }))).toBeNull();
  });
  it("does not match a property with itself", () => { expect(compare(doc("a"), doc("a"))).toBeNull(); });
  it("find() reports certain matches by default and probable ones only when asked", () => {
    const ix = new DedupeIndex(); ix.add(doc("a", { images: [] }));
    expect(ix.find(doc("b", { images: [] }))).toBeNull();
    expect(ix.find(doc("b", { images: [] }), "probable")?.match).toBe("probable");
    ix.add(doc("c")); expect(ix.find(doc("d"))?.doc._id).toBe("c");
  });
  it("groups copies together, three in one chain", () => {
    const ix = new DedupeIndex(); ["a", "b", "c"].forEach((i) => ix.add(doc(i))); ix.add(doc("z", { price: { amountKes: 1 } }));
    const g = ix.groups(); expect(g).toHaveLength(1); expect(g[0]!.members.map((m) => m._id).sort()).toEqual(["a", "b", "c"]); expect(g[0]!.match).toBe("certain");
  });
  it("keeps a hand-made, published, used copy over a scraped one", () => {
    const scraped = { ...doc("s"), status: "published", source: { kind: "scraper" }, createdAt: "2026-01-01" };
    const mine = { ...doc("m"), status: "published", source: { kind: "manual" }, createdAt: "2026-06-01" };
    expect(keeper([scraped, mine])._id).toBe("m");
    expect(keeper([{ ...scraped, _id: "x", createdAt: "2026-03-01" }, { ...scraped, _id: "y", createdAt: "2026-02-01" }])._id).toBe("y");
  });
  it("photoKey ignores the query string and case", () => { expect(photoKey("https://CDN/a.jpg?x=1")).toBe("https://cdn/a.jpg"); });
});
