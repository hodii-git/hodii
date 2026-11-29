import { describe, expect, it } from "vitest";
import { affordableLoan, affordableRent, buyingCosts, monthlyPayment, mortgage, rentLevel, rentOverYears, rentUpfront, rentUpfrontParts, schedule } from "./calculators";

describe("monthlyPayment", () => {
  it("matches the standard annuity formula", () => expect(Math.round(monthlyPayment(1_000_000, 12, 10))).toBe(14_347));
  it("handles a zero rate", () => expect(monthlyPayment(1_200_000, 0, 10)).toBe(10_000));
  it("is zero without a loan or term", () => { expect(monthlyPayment(0, 10, 10)).toBe(0); expect(monthlyPayment(100, 10, 0)).toBe(0); });
});
describe("mortgage", () => {
  it("splits price into deposit and loan", () => { const m = mortgage(10_000_000, 20, 13, 20); expect(m.deposit).toBe(2_000_000); expect(m.loan).toBe(8_000_000); expect(m.totalInterest).toBeGreaterThan(0); });
  it("caps the deposit at the price", () => expect(mortgage(1_000_000, 150, 13, 20).loan).toBe(0));
});
describe("affordableLoan", () => {
  it("round-trips with monthlyPayment", () => { const loan = affordableLoan(150_000, 0, 33, 13, 20); expect(Math.round(monthlyPayment(loan, 13, 20))).toBe(49_500); });
  it("is zero when debts use the whole allowance", () => expect(affordableLoan(100_000, 40_000, 33, 13, 20)).toBe(0));
});
describe("rent", () => {
  it("applies the 30% rule after debts", () => { expect(affordableRent(100_000, 0)).toBe(30_000); expect(affordableRent(100_000, 10_000)).toBe(20_000); expect(affordableRent(10_000, 50_000)).toBe(0); });
  it("adds deposit, advance and agent fee", () => expect(rentUpfront(30_000, 2, 1, 10)).toBe(93_000));
});

describe("schedule", () => {
  it("pays the loan off over the term with the same total interest as the formula", () => {
    const s = schedule(1_000_000, 12, 10);
    expect(s.months).toBe(120);
    expect(Math.round(s.totalInterest)).toBe(Math.round(monthlyPayment(1_000_000, 12, 10) * 120 - 1_000_000));
    expect(s.years).toHaveLength(10);
    expect(s.years.at(-1)!.balance).toBeLessThan(1);
  });
  it("finishes sooner and costs less interest with an extra monthly payment", () => {
    const plain = schedule(8_000_000, 13, 20);
    const extra = schedule(8_000_000, 13, 20, 20_000);
    expect(extra.months).toBeLessThan(plain.months);
    expect(extra.totalInterest).toBeLessThan(plain.totalInterest);
  });
  it("is empty without a loan", () => expect(schedule(0, 13, 20).months).toBe(0));
});
describe("buyingCosts", () => {
  it("takes stamp duty and legal fees from the price and the lender fee from the loan", () => {
    const c = buyingCosts(10_000_000, 8_000_000, 4, 1.5, 1);
    expect(c.stamp).toBe(400_000); expect(c.legal).toBe(150_000); expect(c.loanFee).toBe(80_000); expect(c.total).toBe(630_000);
  });
});
describe("rent over time", () => {
  it("itemises the move-in cost", () => { const u = rentUpfrontParts(30_000, 2, 1, 10, 15_000); expect(u.total).toBe(108_000); expect(u.deposit).toBe(60_000); });
  it("raises the rent each year", () => { const y = rentOverYears(10_000, 3, 10); expect(y.map((r) => Math.round(r.monthly))).toEqual([10_000, 11_000, 12_100]); expect(y[0]!.total).toBe(120_000); });
  it("grades the rent against income", () => { expect(rentLevel(30_000, 100_000)).toBe("comfortable"); expect(rentLevel(35_000, 100_000)).toBe("stretching"); expect(rentLevel(50_000, 100_000)).toBe("heavy"); expect(rentLevel(1, 0)).toBe("unknown"); });
});
