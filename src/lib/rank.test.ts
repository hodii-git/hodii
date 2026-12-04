import { describe, expect, it } from "vitest";
import { rank, textScore, type RankDoc } from "./rank";

const base: RankDoc = { id: "a", publishedAt: new Date("2026-01-01"), tier: "none", verified: false, title: "", areaName: "", county: "", propertyType: "apartment", description: "", highlights: [], extras: [], nearby: [], place: [] };
const doc = (o: Partial<RankDoc>): RankDoc => ({ ...base, ...o });
const cfg = { silverLift: 8, goldLift: 16, freshDays: 7 };
const now = new Date("2026-06-01").getTime();

describe("textScore", () => {
  it("scores a word in the title above the same word in the description", () => {
    expect(textScore(doc({ title: "Lovely Kilimani flat" }), ["kilimani"])).toBeGreaterThan(textScore(doc({ description: "near kilimani" }), ["kilimani"]));
  });
  it("is flat when nothing was typed", () => {
    expect(textScore(doc({}), [])).toBe(50);
  });
  it("finds words in nearby places and ignores plurals", () => {
    expect(textScore(doc({ nearby: ["Yaya Centre"] }), ["yaya"])).toBeGreaterThan(0);
    expect(textScore(doc({ title: "Apartment" }), ["apartments"])).toBeGreaterThan(0);
  });
});

describe("rank", () => {
  it("lifts boosted listings a little but not above a clearly better match", () => {
    const strong = doc({ id: "strong", title: "Kilimani 2 bedroom" });
    const paidWeak = doc({ id: "paid", tier: "silver", description: "close to kilimani" });
    expect(rank([paidWeak, strong], "kilimani", cfg, now).map((r) => r.id)).toEqual(["strong", "paid"]);
  });
  it("puts a paid listing ahead of an equal free one", () => {
    const a = doc({ id: "free", title: "Kilimani" }), b = doc({ id: "prem", title: "Kilimani", tier: "gold" });
    expect(rank([a, b], "kilimani", cfg, now)[0]!.id).toBe("prem");
  });
  it("prefers fresh listings among equals", () => {
    const old = doc({ id: "old", publishedAt: new Date("2026-01-01") }), fresh = doc({ id: "new", publishedAt: new Date("2026-05-30") });
    expect(rank([old, fresh], undefined, cfg, now)[0]!.id).toBe("new");
  });
});

describe("homepage reshuffle", () => {
  const mk = (id: string, tier: "none" | "silver" | "gold"): RankDoc => ({ id, publishedAt: new Date(now - 86_400_000), tier, verified: false, title: id, areaName: "", county: "", propertyType: "", description: "", highlights: [], extras: [], nearby: [], place: [] });
  const docs = [...Array.from({ length: 30 }, (_, i) => mk(`b${i}`, "none")), mk("s", "silver"), mk("g", "gold")];
  it("gives different first pages for different seeds but the same one for the same seed", () => {
    const first = (seed: number) => rank(docs, undefined, { ...cfg, seed }, now).slice(0, 8).map((r) => r.id).join();
    expect(first(3)).toBe(first(3));
    expect(new Set([0, 1, 2, 3, 4, 5].map(first)).size).toBeGreaterThan(1);
  });
  it("keeps Gold above Silver above Basic whatever the seed", () => {
    for (let seed = 0; seed < 12; seed++) { const ids = rank(docs, undefined, { ...cfg, seed }, now).map((r) => r.id); expect(ids[0]).toBe("g"); expect(ids[1]).toBe("s"); }
  });
  it("does not shuffle without a seed", () => {
    expect(rank(docs, undefined, cfg, now).map((r) => r.id)).toEqual(rank(docs, undefined, cfg, now).map((r) => r.id));
  });
});
