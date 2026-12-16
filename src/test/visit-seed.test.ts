import { afterEach, describe, expect, it, vi } from "vitest";

const fresh = async () => { vi.resetModules(); return import("@/lib/visit-seed"); };

describe("visit seed", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays the same for every search, page and Back step of one visit in the browser", async () => {
    vi.stubGlobal("window", {});
    const { visitSeed } = await fresh();
    const first = visitSeed();
    for (let i = 0; i < 50; i++) expect(visitSeed()).toBe(first);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThanOrEqual(11);
  });

  it("keeps the seed the server drew for the first page, and never swaps it afterwards", async () => {
    vi.stubGlobal("window", {});
    const { adoptVisitSeed, visitSeed } = await fresh();
    adoptVisitSeed(7);
    expect(visitSeed()).toBe(7);
    adoptVisitSeed(3);
    expect(visitSeed()).toBe(7);
  });

  it("on the server every request draws its own seed and nothing is remembered between visitors", async () => {
    vi.stubGlobal("window", undefined);
    const { adoptVisitSeed, visitSeed } = await fresh();
    adoptVisitSeed(5);
    const seen = new Set(Array.from({ length: 200 }, () => visitSeed()));
    expect(seen.size).toBeGreaterThan(3);
  });
});
