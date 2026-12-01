import { describe, expect, it } from "vitest";
import rec from "./fixtures/scraped/development-riverside.json";
import { buildDevelopment, deliveryOf, parsePrice, type ScrapedDevelopment } from "@/lib/import/development-map";

const base = { agencyId: "11111111-1111-4111-8111-111111111111", createdBy: "22222222-2222-4222-8222-222222222222", now: new Date("2026-12-01T00:00:00Z") };
const r = rec as unknown as ScrapedDevelopment;

describe("development import", () => {
  it("builds a valid development from the real page, with a county hint", () => {
    const b = buildDevelopment(r, { ...base, countyHint: "Nairobi County" });
    expect(b.problems).toEqual([]);
    expect(b.doc?.name).toBe("Riverside Azure");
    expect(b.doc?.location.countyCode).toBe(47);
    expect(b.doc?.publishStatus).toBe("published");
    expect(b.doc?.priceFrom).toBe(7_800_000);
    expect(b.doc?.priceTo).toBe(19_250_100);
    expect(b.doc?.unitTypes.map((u) => u.bedrooms)).toEqual([1, 2, 3]);
    expect(b.doc?.images.length).toBeGreaterThan(0);
  });
  it("saves a draft, never a guess, when the county is unknown", () => {
    const b = buildDevelopment(r, base);
    expect(b.doc?.publishStatus).toBe("draft");
    expect(b.incomplete.join()).toMatch(/County/);
  });
  it("reads prices and delivery wording", () => {
    expect(parsePrice("From KSh 7,800,000")).toBe(7_800_000);
    expect(parsePrice("KES 7.8M")).toBe(7_800_000);
    expect(parsePrice("TBA")).toBeNull();
    const now = new Date("2026-12-01T00:00:00Z");
    expect(deliveryOf("TBA", now).status).toBe("off_plan");
    expect(deliveryOf("Q4 2028", now).status).toBe("under_construction");
    expect(deliveryOf("March 2025", now).status).toBe("completed");
  });
});
