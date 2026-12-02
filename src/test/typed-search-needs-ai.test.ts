import { describe, expect, it } from "vitest";
import { understand } from "@/lib/query-intent";

const ok = ["2 bedroom apartment in kilimani under 80k to rent", "kilimani", "3 bedroom house ruiru furnished", "find me a 2 bedroom in kikuyu", "apartments in westlands with parking", "2 bedroom in kilimani for rent max price 20 000", "bedsitter in juja 8k", "land for sale in kitengela"];
const hard = ["quiet street near a good school with a view of the mountain", "2 bedroom in kilimani for rent roughly twenty thousand shillings", "something cosy for a small family close to the matatu stage"];

describe("typed search: what it fully grasps and what goes to AI", () => {
  it("reads the price in 'max price 20 000' and '20k max'", () => {
    expect(understand("2 bedroom in kilimani for rent max price 20 000").understood.criteria.priceMax).toBe(20_000);
    expect(understand("2 bedroom in kilimani for rent 20k max").understood.criteria.priceMax).toBe(20_000);
    expect(understand("maximum rent 45,000 in kileleshwa").understood.criteria.priceMax).toBe(45_000);
  });
  for (const t of ok) it(`does not bother the AI with: ${t}`, () => expect(understand(t).unparsed).toEqual([]));
  for (const t of hard) it(`sends to the AI: ${t}`, () => expect(understand(t).needsAi).toBe(true));
});
