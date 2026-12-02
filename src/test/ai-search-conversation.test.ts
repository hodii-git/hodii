import { describe, expect, it } from "vitest";
import { basicSearch } from "@/lib/ai-search.server";
import { understand } from "@/lib/query-intent";
import type { Criteria } from "@/lib/query-intent";

const status = { enabled: false, configured: false, tier: "guest", windowHours: 1, used: 0, limit: 0, remaining: 0 } as never;
const say = async (text: string, current?: Criteria) => { const a = await basicSearch(null, { text, current }, status); if (!a.ok) throw new Error("no"); return a.criteria; };

describe("typed search: only filters reach the search", () => {
  it("reads a bare amount as the most they will pay, never as a place", () => {
    expect(understand("make it 250k").understood.criteria.priceMax).toBe(250_000);
    expect(understand("make it 250k").understood.criteria.q).toBeUndefined();
  });
  it("the conversation from the bug report never ends with 250k or fucking in q", async () => {
    let c: Criteria = await say("2 bedroom apartment in kilimani");
    c = await say("rent max 100k", c);
    c = await say("make it 250k", c);
    expect(c.priceMax).toBe(250_000);
    expect(c.q ?? "").not.toMatch(/250k/i);
    c = await say("remove this “250k”", c);
    expect(c.priceMax).toBeUndefined();
    expect(c.q ?? "").not.toMatch(/250k/i);
    c = await say("I fucking said remove this “250k”", { ...c, q: "250k" });
    expect(c.q ?? "").not.toMatch(/250k|fucking/i);
  });
  it("words that are not a known place are dropped, not searched", async () => {
    const c = await say("2 bedroom flat in blorptown");
    expect(c.q).toBeUndefined();
    expect(c.bedroomsMin).toBe(2);
  });
});

describe("stress test 1: Kilimani flat, then changes of mind", () => {
  it("follows every follow-up", async () => {
    let c = await say("2 bedroom in kilimani for rent max price 20 000");
    expect(c).toMatchObject({ listingType: "rent", bedroomsMin: 2, priceMax: 20_000 });
    expect(c.q?.toLowerCase()).toBe("kilimani");
    c = await say("make it 80k", c);
    expect(c.priceMax).toBe(80_000); expect(c.q?.toLowerCase()).toBe("kilimani");
    c = await say("actually 3 bedrooms", c);
    expect(c.bedroomsMin).toBe(3); expect(c.priceMax).toBe(80_000);
    c = await say("furnished with parking", c);
    expect(c.furnishing).toBeTruthy(); expect(c.features).toContain("parking");
    c = await say("remove the price", c);
    expect(c.priceMax).toBeUndefined(); expect(c.bedroomsMin).toBe(3); expect(c.q?.toLowerCase()).toBe("kilimani");
  });
});

describe("stress test 2: buying, new place, no leftovers", () => {
  it("switches place and mode without keeping old words", async () => {
    let c = await say("3 bedroom house for sale in ruiru under 12m");
    expect(c).toMatchObject({ listingType: "sale", bedroomsMin: 3, priceMax: 12_000_000 });
    c = await say("in kitengela instead", c);
    expect(c.q?.toLowerCase()).toBe("kitengela"); expect(c.priceMax).toBe(12_000_000);
    c = await say("rent max 40k", c);
    expect(c.listingType).toBe("rent"); expect(c.priceMax).toBe(40_000);
    c = await say("blah blorp zzz", c);
    expect(c.q ?? "").not.toMatch(/blah|blorp|zzz/i);
  });
});
