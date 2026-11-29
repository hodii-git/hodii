/** Home-loan and rent calculators. Pure functions, so they are easy to test and to read. Figures are estimates, not offers of credit. */

/** Monthly repayment on a loan with equal monthly payments. `annualRatePct` is e.g. 13 for 13%. */
export function monthlyPayment(principal: number, annualRatePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (!(principal > 0) || n <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

export type Mortgage = { loan: number; deposit: number; monthly: number; totalPaid: number; totalInterest: number };

export function mortgage(price: number, depositPct: number, annualRatePct: number, years: number): Mortgage {
  const deposit = Math.max(0, Math.min(price, price * (depositPct / 100)));
  const loan = Math.max(0, price - deposit);
  const monthly = monthlyPayment(loan, annualRatePct, years);
  const totalPaid = monthly * Math.round(years * 12);
  return { loan, deposit, monthly, totalPaid, totalInterest: Math.max(0, totalPaid - loan) };
}

/** The most a person can borrow if repayments may use `maxSharePct` of monthly income (banks often use about a third). */
export function affordableLoan(monthlyIncome: number, monthlyDebts: number, maxSharePct: number, annualRatePct: number, years: number): number {
  const room = monthlyIncome * (maxSharePct / 100) - monthlyDebts;
  const n = Math.round(years * 12);
  if (room <= 0 || n <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  return r === 0 ? room * n : (room * (1 - Math.pow(1 + r, -n))) / r;
}

/** Rent a person can afford if rent should stay within `maxSharePct` of income (30% is the common rule of thumb). */
export function affordableRent(monthlyIncome: number, monthlyDebts: number, maxSharePct = 30): number {
  return Math.max(0, Math.floor(monthlyIncome * (maxSharePct / 100) - monthlyDebts));
}

/** Upfront cost of renting: deposit months plus advance months of rent, plus an agent fee as a share of one month. */
export function rentUpfront(monthlyRent: number, depositMonths: number, advanceMonths: number, agentFeePct: number): number {
  return Math.round(monthlyRent * (depositMonths + advanceMonths + agentFeePct / 100));
}

/* ---------- Loan schedule, buying costs and longer rent figures ---------- */

export type YearRow = { year: number; interest: number; principal: number; balance: number };
export type Schedule = { months: number; totalPaid: number; totalInterest: number; years: YearRow[] };

/** Month-by-month repayment of a loan, with an optional extra amount paid every month. Returns the totals and one row per year. */
export function schedule(principal: number, annualRatePct: number, termYears: number, extraMonthly = 0): Schedule {
  const n = Math.round(termYears * 12);
  if (!(principal > 0) || n <= 0) return { months: 0, totalPaid: 0, totalInterest: 0, years: [] };
  const r = annualRatePct / 100 / 12;
  const pay = monthlyPayment(principal, annualRatePct, termYears) + Math.max(0, extraMonthly);
  let balance = principal, paid = 0, interest = 0, yInterest = 0, yPrincipal = 0, months = 0;
  const years: YearRow[] = [];
  for (let m = 1; m <= n && balance > 0.005; m++) {
    const i = balance * r;
    const p = Math.min(balance, Math.max(0, pay - i));
    balance -= p; paid += i + p; interest += i; yInterest += i; yPrincipal += p; months = m;
    if (m % 12 === 0 || balance <= 0.005) { years.push({ year: Math.ceil(m / 12), interest: yInterest, principal: yPrincipal, balance: Math.max(0, balance) }); yInterest = 0; yPrincipal = 0; }
  }
  return { months, totalPaid: paid, totalInterest: interest, years };
}

/** One-off costs on top of the deposit when buying: stamp duty and legal fees on the price, the lender's fee on the loan. */
export function buyingCosts(price: number, loan: number, stampPct: number, legalPct: number, loanFeePct: number) {
  const stamp = Math.max(0, price * (stampPct / 100));
  const legal = Math.max(0, price * (legalPct / 100));
  const loanFee = Math.max(0, loan * (loanFeePct / 100));
  return { stamp, legal, loanFee, total: stamp + legal + loanFee };
}

/** Everything paid before moving into a rental, itemised. */
export function rentUpfrontParts(monthlyRent: number, depositMonths: number, advanceMonths: number, agentFeePct: number, setupCosts: number) {
  const deposit = Math.max(0, monthlyRent * depositMonths);
  const advance = Math.max(0, monthlyRent * advanceMonths);
  const agent = Math.max(0, monthlyRent * (agentFeePct / 100));
  const setup = Math.max(0, setupCosts);
  return { deposit, advance, agent, setup, total: deposit + advance + agent + setup };
}

export type RentYear = { year: number; monthly: number; total: number };

/** Rent for each year of a stay when it goes up by `increasePct` every year. */
export function rentOverYears(monthlyRent: number, years: number, increasePct: number): RentYear[] {
  const out: RentYear[] = [];
  let monthly = Math.max(0, monthlyRent);
  for (let y = 1; y <= Math.round(years); y++) { out.push({ year: y, monthly, total: monthly * 12 }); monthly *= 1 + increasePct / 100; }
  return out;
}

export type RentLevel = "unknown" | "comfortable" | "stretching" | "heavy";
/** How heavy a rent is for an income: up to 30% is comfortable, up to 40% is a stretch, above that it is heavy. */
export function rentLevel(monthlyCost: number, monthlyIncome: number): RentLevel {
  if (!(monthlyIncome > 0)) return "unknown";
  const share = monthlyCost / monthlyIncome;
  return share <= 0.3 ? "comfortable" : share <= 0.4 ? "stretching" : "heavy";
}
