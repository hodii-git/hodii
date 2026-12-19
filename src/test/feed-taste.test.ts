import { describe, expect, it } from "vitest";
import { buildTaste, isCold, recommend, scoreCandidate, stable, type Candidate, type Signal } from "@/lib/feed/taste";

const NOW = Date.UTC(2026, 11, 18);
const DAY = 86_400_000;
let n = 0;
const cand = (o: Partial<Candidate> = {}): Candidate => ({
  id: `c${++n}`, listingType: "rent", propertyType: "apartment", countySlug: "nairobi", areaSlug: "kilimani", priceKes: 80_000, bedrooms: 2, features: ["parking"], agencyId: "a1",
  publishedAt: NOW - 5 * DAY, photos: 8, verified: true, tier: "none", views: 100, ...o,
});
const sig = (kind: Signal["kind"], c: Candidate, daysAgo = 1): Signal => ({ kind, at: NOW - daysAgo * DAY, item: c });

describe("taste profile", () => {
  it("is cold with no history and warms up with real actions", () => {
    expect(isCold(buildTaste([], NOW))).toBe(true);
    const c = cand();
    expect(isCold(buildTaste([sig("view", c)], NOW))).toBe(true);
    expect(isCold(buildTaste([sig("enquiry", c), sig("save", c)], NOW))).toBe(false);
  });

  it("ranks what matches the history above what does not", () => {
    const seen = [cand(), cand({ priceKes: 90_000 }), cand({ priceKes: 75_000, bedrooms: 2 })];
    const taste = buildTaste(seen.flatMap((c) => [sig("view", c), sig("save", c)]), NOW);
    const match = cand({ priceKes: 82_000 });
    const villa = cand({ listingType: "sale", propertyType: "villa", areaSlug: "karen", priceKes: 90_000_000, bedrooms: 5, features: ["swimming_pool"], agencyId: "a9" });
    const out = recommend(taste, [villa, match], { now: NOW, limit: 2, explore: 0 });
    expect(out[0]!.item.id).toBe(match.id);
  });

  it("does not hand back what the person already saved or contacted, and demotes what they only looked at", () => {
    const a = cand(), b = cand(), c = cand();
    const taste = buildTaste([sig("save", a), sig("view", b), sig("view", b), sig("view", b), sig("view", cand())], NOW);
    expect(scoreCandidate(taste, a, { now: NOW })).toBeNull();
    const sb = scoreCandidate(taste, b, { now: NOW })!, sc = scoreCandidate(taste, c, { now: NOW })!;
    expect(sb.score).toBeLessThan(sc.score);
  });

  it("lets recent interest outweigh old interest", () => {
    const oldSale = cand({ listingType: "sale", propertyType: "house", priceKes: 20_000_000, bedrooms: 4, areaSlug: "runda" });
    const newRent = cand();
    const taste = buildTaste([sig("enquiry", oldSale, 120), sig("enquiry", oldSale, 118), sig("save", newRent, 2), sig("save", cand(), 1)], NOW);
    expect(taste.listingType.get("rent")!).toBeGreaterThan(taste.listingType.get("sale")!);
  });

  it("learns a price range per listing type and prefers prices near it", () => {
    const taste = buildTaste([sig("save", cand({ priceKes: 60_000 })), sig("save", cand({ priceKes: 70_000 })), sig("save", cand({ priceKes: 65_000 }))], NOW);
    const near = scoreCandidate(taste, cand({ priceKes: 66_000 }), { now: NOW })!;
    const far = scoreCandidate(taste, cand({ priceKes: 250_000 }), { now: NOW })!;
    expect(near.fit).toBeGreaterThan(far.fit);
  });

  it("treats an unsave as a step back", () => {
    const c = cand({ propertyType: "villa" });
    const t = buildTaste([sig("save", c, 3), sig("unsave", c, 2)], NOW);
    expect(t.propertyType.get("villa") ?? 0).toBeLessThan(2);
  });

  it("caps repeated views of the same listing so one refresh habit cannot define a person", () => {
    const c = cand();
    const once = buildTaste([sig("view", c)], NOW), many = buildTaste(Array.from({ length: 30 }, () => sig("view", c)), NOW);
    expect(many.mass).toBeLessThan(once.mass * 2.1);
  });

  it("adds the collaborative signal and keeps paid placement a small nudge", () => {
    const history = [cand(), cand(), cand()];
    const taste = buildTaste(history.flatMap((c) => [sig("save", c)]), NOW);
    const plain = cand({ priceKes: 79_000 }), liked = cand({ priceKes: 79_000 });
    const withCollab = scoreCandidate(taste, liked, { now: NOW, collab: new Map([[liked.id, 9]]) })!;
    expect(withCollab.score).toBeGreaterThan(scoreCandidate(taste, plain, { now: NOW })!.score);
    const goldMismatch = cand({ listingType: "sale", propertyType: "villa", areaSlug: "karen", priceKes: 90_000_000, bedrooms: 6, features: [], agencyId: "z", tier: "gold" });
    expect(scoreCandidate(taste, goldMismatch, { now: NOW })!.score).toBeLessThan(scoreCandidate(taste, plain, { now: NOW })!.score);
  });

  it("keeps the shelf varied: no agency fills it, and exploration brings in other places", () => {
    const taste = buildTaste([sig("save", cand()), sig("save", cand()), sig("enquiry", cand())], NOW);
    const pool = [...Array.from({ length: 12 }, () => cand({ agencyId: "big" })), ...Array.from({ length: 8 }, (_, i) => cand({ agencyId: `o${i}`, areaSlug: i % 2 ? "kilimani" : "westlands" })),
      ...Array.from({ length: 6 }, (_, i) => cand({ agencyId: `x${i}`, areaSlug: `far${i}`, views: 500 }))];
    const out = recommend(taste, pool, { now: NOW, limit: 10 });
    expect(out).toHaveLength(10);
    expect(out.filter((s) => s.item.agencyId === "big").length).toBeLessThanOrEqual(3);
    expect(out.some((s) => s.item.areaSlug?.startsWith("far"))).toBe(true);
  });

  it("explains a pick with the strongest thing it shares with the history", () => {
    const taste = buildTaste([sig("save", cand()), sig("save", cand()), sig("view", cand())], NOW);
    const s = scoreCandidate(taste, cand({ areaName: "Kilimani" }), { now: NOW })!;
    expect(s.reason).not.toBeNull();
  });

  it("is deterministic", () => {
    const taste = buildTaste([sig("save", cand())], NOW);
    const pool = Array.from({ length: 30 }, () => cand());
    expect(recommend(taste, pool, { now: NOW }).map((s) => s.item.id)).toEqual(recommend(taste, pool, { now: NOW }).map((s) => s.item.id));
    expect(stable("abc", 1)).toBe(stable("abc", 1));
  });
});
