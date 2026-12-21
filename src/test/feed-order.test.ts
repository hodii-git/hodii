import { describe, expect, it } from "vitest";
import { orderShelf, type Orderable } from "@/lib/feed/order";

const item = (id: string, tier: Orderable["tier"] = "none"): Orderable => ({ id, tier });

describe("orderShelf", () => {
  it("keeps the shelf's own order when nothing is paid", () => {
    const items = Array.from({ length: 12 }, (_, i) => item(`i${i}`));
    expect(orderShelf(items, { limit: 12 }).slice(0, 4).map((x) => x.id).sort()).toEqual(["i0", "i1", "i2", "i3"].sort());
  });

  it("lifts Gold and Silver without putting them automatically first", () => {
    const gold = [...Array.from({ length: 5 }, (_, i) => item(`i${i}`)), item("g", "gold"), ...Array.from({ length: 4 }, (_, i) => item(`j${i}`))];
    const silver = [...Array.from({ length: 5 }, (_, i) => item(`i${i}`)), item("s", "silver"), ...Array.from({ length: 4 }, (_, i) => item(`j${i}`))];
    // Both were 6th by the shelf's own measure; paid visibility moves them up, but the best organic listing still leads.
    const gi = orderShelf(gold, { limit: 10 }).map((x) => x.id).indexOf("g"), si = orderShelf(silver, { limit: 10 }).map((x) => x.id).indexOf("s");
    expect(gi).toBeLessThan(5); expect(gi).toBeGreaterThan(0);
    expect(si).toBeLessThan(5); expect(gi).toBeLessThanOrEqual(si);
  });

  it("caps how much of a shelf paid listings can take", () => {
    const items = [...Array.from({ length: 10 }, (_, i) => item(`p${i}`, i % 2 ? "gold" : "silver")), ...Array.from({ length: 10 }, (_, i) => item(`u${i}`))];
    const out = orderShelf(items, { limit: 10, maxPaidShare: 0.4 });
    expect(out).toHaveLength(10);
    expect(out.filter((x) => x.tier !== "none").length).toBeLessThanOrEqual(4);
  });

  it("fills a shelf with paid listings when there is nothing else, and handles empty input", () => {
    expect(orderShelf([item("a", "gold"), item("b", "silver"), item("c", "gold")], { limit: 3 })).toHaveLength(3);
    expect(orderShelf([], { limit: 5 })).toEqual([]);
  });

  it("is stable for a given day", () => {
    const items = Array.from({ length: 20 }, (_, i) => item(`i${i}`, i % 5 === 0 ? "silver" : "none"));
    expect(orderShelf(items, { limit: 10, day: 3 }).map((x) => x.id)).toEqual(orderShelf(items, { limit: 10, day: 3 }).map((x) => x.id));
  });
});
