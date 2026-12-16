import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BRAND } from "@/lib/brand";
import { absUrl } from "@/lib/site";
import { Calculator, Home, KeyRound, Minus, Plus, RotateCcw, Wallet } from "lucide-react";
import { affordableLoan, affordableRent, buyingCosts, mortgage, rentLevel, rentOverYears, rentUpfrontParts, schedule } from "@/lib/calculators";

const kes = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;

export const Route = createFileRoute("/tools")({
  validateSearch: (s): { price?: number | undefined; rent?: number | undefined } => ({ ...(Number(s["price"]) > 0 ? { price: Math.round(Number(s["price"])) } : {}), ...(Number(s["rent"]) > 0 ? { rent: Math.round(Number(s["rent"])) } : {}) }),
  head: () => {
    const title = `Mortgage and rent calculators — ${BRAND.name}`;
    const desc = "Work out a monthly home-loan repayment, how much you can borrow, how much rent you can afford and what moving in costs.";
    return { meta: [{ title }, { name: "description", content: desc }, { property: "og:title", content: title }, { property: "og:description", content: desc }], links: [{ rel: "canonical", href: absUrl("/tools") }] };
  },
  component: Tools,
});


type Tab = "rent" | "loan" | "borrow";
const TABS: { id: Tab; label: string; short: string; icon: typeof Home }[] = [
  { id: "rent", label: "Renting costs", short: "Renting", icon: KeyRound },
  { id: "loan", label: "Monthly repayment", short: "Repayment", icon: Calculator },
  { id: "borrow", label: "How much can I borrow?", short: "Borrowing", icon: Wallet },
];

function Field({ id, label, value, onChange, suffix, step = 1, max, hint }: { id: string; label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; max?: number; hint?: string }) {
  // While the box has focus it shows exactly what was typed (so "1." and an empty box work); otherwise a tidy, grouped number.
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(0, n));
  const shown = draft ?? (Number.isFinite(value) ? value.toLocaleString("en-KE", { maximumFractionDigits: 2 }) : "0");
  const nudge = (dir: 1 | -1) => { setDraft(null); onChange(clamp(Math.round(((value || 0) + dir * step) * 100) / 100)); };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">{label}</label>
      <div className="calc-field">
        <input id={id} inputMode="decimal" autoComplete="off" aria-describedby={hint ? `${id}-hint` : undefined} value={shown}
          onFocus={(e) => { const el = e.currentTarget; setDraft(String(value)); requestAnimationFrame(() => el.select()); }}
          onBlur={() => setDraft(null)}
          onChange={(e) => { const t = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"); setDraft(t); const n = parseFloat(t); onChange(Number.isFinite(n) ? clamp(n) : 0); }}
          className="h-12 w-0 min-w-0 flex-1 px-4 text-base font-semibold" />
        {suffix && <span className="shrink-0 pr-2 text-xs font-bold text-muted-foreground">{suffix}</span>}
        <button type="button" className="calc-step" aria-label={`Decrease ${label}`} onClick={() => nudge(-1)}><Minus aria-hidden /></button>
        <button type="button" className="calc-step" aria-label={`Increase ${label}`} onClick={() => nudge(1)}><Plus aria-hidden /></button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

const Result = ({ label, value, big = false }: { label: string; value: string; big?: boolean }) => (
  <div className={big ? "rounded-2xl bg-primary p-5 text-primary-foreground" : "rounded-2xl border border-border bg-muted p-5"}>
    <p className={`text-sm font-semibold ${big ? "opacity-70" : "text-muted-foreground"}`}>{label}</p>
    <p className="mt-1 font-display text-2xl font-extrabold">{value}</p>
  </div>
);

function Split({ parts }: { parts: { label: string; value: number; cls: string }[] }) {
  const total = parts.reduce((a, b) => a + b.value, 0) || 1;
  return (
    <div className="mt-5">
      <div className="flex h-3 overflow-hidden rounded-full bg-foreground/5" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
        {parts.map((p) => <span key={p.label} className={p.cls} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold text-muted-foreground">
        {parts.map((p) => <span key={p.label} className="inline-flex items-center gap-1.5"><i className={`inline-block h-2.5 w-2.5 rounded-full ${p.cls}`} />{p.label} · {Math.round((p.value / total) * 100)}%</span>)}
      </div>
    </div>
  );
}

const LEVEL = {
  unknown: { title: "Add your income to see this", text: "We compare the monthly cost with what you earn." },
  comfortable: { title: "Comfortable", text: "Up to 30% of income is the usual safe limit. You should have room for food, transport and savings." },
  stretching: { title: "A stretch", text: "Between 30% and 40% of income. Doable, but check that the rest of your monthly bills still fit." },
  heavy: { title: "Heavy", text: "Above 40% of income. Look at a cheaper place, or share the cost, before you sign." },
} as const;

/** A short explanation that opens on tap, so the page stays tidy but the help is always one tap away. */
function Help({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group mt-6 rounded-2xl border border-border bg-muted/40 px-4 py-3 open:bg-muted/60">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">{title}<Plus className="size-4 shrink-0 transition group-open:rotate-45" aria-hidden /></summary>
      <div className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}

function Tools() {
  const search = Route.useSearch();
  const [tab, setTab] = useState<Tab>(search.price && !search.rent ? "loan" : "rent");
  // loan
  const [price, setPrice] = useState(search.price ?? 10_000_000);
  const [depositPct, setDepositPct] = useState(20);
  const [rate, setRate] = useState(13);
  const [years, setYears] = useState(20);
  const [extra, setExtra] = useState(0);
  const [stampPct, setStampPct] = useState(4);
  const [legalPct, setLegalPct] = useState(1.5);
  const [loanFeePct, setLoanFeePct] = useState(1);
  // borrowing
  const [income, setIncome] = useState(200_000);
  const [partner, setPartner] = useState(0);
  const [debts, setDebts] = useState(0);
  const [share, setShare] = useState(33);
  // renting
  const [rent, setRent] = useState(search.rent ?? 40_000);
  const [running, setRunning] = useState(3_000);
  const [depositMonths, setDepositMonths] = useState(2);
  const [advance, setAdvance] = useState(1);
  const [fee, setFee] = useState(0);
  const [setup, setSetup] = useState(10_000);
  const [stay, setStay] = useState(3);
  const [rise, setRise] = useState(5);

  const m = useMemo(() => mortgage(price, depositPct, rate, years), [price, depositPct, rate, years]);
  const plan = useMemo(() => schedule(m.loan, rate, years, extra), [m.loan, rate, years, extra]);
  const plain = useMemo(() => schedule(m.loan, rate, years), [m.loan, rate, years]);
  const costs = buyingCosts(price, m.loan, stampPct, legalPct, loanFeePct);
  const stress = mortgage(price, depositPct, rate + 2, years);
  const saved = Math.max(0, plain.totalInterest - plan.totalInterest);
  const monthsEarlier = Math.max(0, plain.months - plan.months);

  const totalIncome = income + partner;
  const borrow = useMemo(() => affordableLoan(totalIncome, debts, share, rate, years), [totalIncome, debts, share, rate, years]);
  const borrowStress = affordableLoan(totalIncome, debts, share, rate + 2, years);
  const maxPrice = depositPct < 100 ? borrow / (1 - depositPct / 100) : 0;
  const maxRepay = Math.max(0, totalIncome * (share / 100) - debts);

  const up = rentUpfrontParts(rent, depositMonths, advance, fee, setup);
  const monthlyCost = rent + running;
  const level = rentLevel(monthlyCost, income);
  const comfy = affordableRent(income, debts);
  const rentShare = income > 0 ? monthlyCost / income : 0;
  const yearsOfRent = useMemo(() => rentOverYears(rent, stay, rise), [rent, stay, rise]);
  const stayRent = yearsOfRent.reduce((a, r) => a + r.total, 0);
  const stayRunning = running * 12 * yearsOfRent.length;

  const head = tab === "loan" ? { label: "Monthly repayment", value: kes(m.monthly + extra) } : tab === "borrow" ? { label: "You could borrow about", value: kes(borrow) } : { label: "Monthly cost, rent and bills", value: kes(monthlyCost) };
  const reset = () => { setPrice(search.price ?? 10_000_000); setDepositPct(20); setRate(13); setYears(20); setExtra(0); setStampPct(4); setLegalPct(1.5); setLoanFeePct(1); setIncome(200_000); setPartner(0); setDebts(0); setShare(33); setRent(search.rent ?? 40_000); setRunning(3_000); setDepositMonths(2); setAdvance(1); setFee(0); setSetup(10_000); setStay(3); setRise(5); };
  const ym = (months: number) => { const y = Math.floor(months / 12), mo = months % 12; return [y ? `${y} year${y === 1 ? "" : "s"}` : "", mo ? `${mo} month${mo === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ") || "—"; };

  return (
    <main className="calm-fields mx-auto w-full max-w-6xl flex-1 px-4 pt-32 lg:pt-40 pb-24">
      <h1 className="text-center font-display text-2xl font-extrabold leading-[1.1] sm:text-4xl md:text-5xl">Plan your move, in numbers.</h1>
      <p className="mx-auto mt-3 max-w-2xl text-center text-base text-muted-foreground md:mt-4 md:text-lg">What renting really costs, what a home loan costs each month and in total, and how much you can borrow. Rates change and lenders decide, so treat these as a guide.</p>

      <div role="tablist" aria-label="Calculators" className="mt-8 grid w-full grid-cols-3 gap-1 rounded-2xl border border-border bg-card p-1 sm:mx-auto sm:grid sm:w-fit sm:rounded-full">
        {TABS.map(({ id, label, short, icon: Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} aria-label={label} onClick={() => setTab(id)}
            className={`flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-center text-[0.78rem] font-bold leading-none transition sm:flex-row sm:gap-2 sm:rounded-full sm:px-5 sm:py-2.5 sm:text-sm ${tab === id ? "seg-on" : "text-muted-foreground hover:text-foreground"}`}>
            <Icon className="size-5 shrink-0 sm:size-4" aria-hidden /><span className="truncate sm:hidden">{short}</span><span className="hidden whitespace-nowrap sm:inline">{label}</span>
          </button>
        ))}
      </div>

      <section className="mt-6 rounded-[2rem] border border-border bg-card p-6 shadow-sm md:p-8" aria-live="polite">
        <div className="mb-5 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Change any number, or use the + and − buttons. Your results update as you type.</p>
          <button type="button" onClick={reset} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-3 py-1.5 text-sm font-bold text-foreground hover:bg-foreground/[0.12]"><RotateCcw className="size-4" aria-hidden />Reset</button>
        </div>
        {/* Phones: the main answer stays in view while you edit the boxes below it. */}
        <div className="sticky top-[calc(var(--head-h,5.75rem)+0.5rem)] z-20 mb-5 lg:hidden">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-lg"><span className="min-w-0 text-xs font-semibold leading-tight opacity-80">{head.label}</span><span className="shrink-0 whitespace-nowrap font-display text-lg font-extrabold">{head.value}</span></div>
        </div>

        {tab === "rent" && (<>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="rinc" label="Monthly income (before tax)" value={income} onChange={setIncome} suffix="KES" step={5000} hint="What you earn each month. Rent is judged against this." />
            <Field id="rent" label="Rent you are considering" value={rent} onChange={setRent} suffix="KES" step={1000} />
            <Field id="run" label="Service charge and bills" value={running} onChange={setRunning} suffix="KES" step={500} hint="Service charge, water, garbage and security are often billed on top of rent. Ask the agent what is included." />
            <Field id="rdebt" label="Loan repayments you already make" value={debts} onChange={setDebts} suffix="KES" step={1000} />
            <Field id="dm" label="Deposit (months of rent)" value={depositMonths} onChange={setDepositMonths} step={0.5} hint="Usually 1 to 2 months. It is yours again at the end if nothing is damaged." />
            <Field id="adv" label="Rent in advance (months)" value={advance} onChange={setAdvance} hint="Counts towards your first month, so it is cash needed now, not an extra cost." />
            <Field id="fee" label="Agent fee (% of one month)" value={fee} onChange={setFee} suffix="%" hint="Some agents charge a viewing or letting fee. Many charge nothing to tenants." />
            <Field id="setup" label="Moving and set-up costs" value={setup} onChange={setSetup} suffix="KES" step={1000} hint="Movers, new locks, cleaning, connecting power and internet." />
            <Field id="stay" label="You plan to stay" value={stay} onChange={(n) => setStay(Math.min(10, Math.round(n)))} suffix="years" hint="Used for the cost over time below." />
            <Field id="rise" label="Rent increase each year" value={rise} onChange={setRise} suffix="%" step={0.5} max={30} hint="Many leases allow a yearly rise. Check what yours says." />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3">
            <div className="max-lg:hidden"><Result big label="Monthly cost, rent and bills" value={kes(monthlyCost)} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Result label="Cash needed to move in" value={kes(up.total)} />
              <Result label="Comfortable rent for your income" value={kes(comfy)} />
            </div>
            <div className="rounded-2xl border border-border bg-muted p-5">
              <div className="flex items-baseline justify-between gap-3"><p className="text-sm font-semibold text-muted-foreground">Share of your income</p><p className="font-display text-2xl font-extrabold">{income > 0 ? `${Math.round(rentShare * 100)}%` : "—"}</p></div>
              <div className="relative mt-3 h-2.5 rounded-full bg-foreground/10" role="img" aria-label={`${Math.round(rentShare * 100)}% of income. ${LEVEL[level].title}`}>
                <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${Math.min(100, (rentShare / 0.6) * 100)}%` }} />
                <i className="absolute -top-1 h-4.5 w-px bg-foreground/50" style={{ left: "50%" }} aria-hidden /><i className="absolute -top-1 h-4.5 w-px bg-foreground/50" style={{ left: "66.7%" }} aria-hidden />
              </div>
              <div className="mt-1 flex text-[0.68rem] font-semibold text-muted-foreground"><span style={{ width: "50%" }}>0</span><span style={{ width: "16.7%" }} className="-ml-2">30%</span><span className="-ml-1">40%</span></div>
              <p className="mt-3 text-sm"><strong>{LEVEL[level].title}.</strong> <span className="text-muted-foreground">{LEVEL[level].text}</span></p>
            </div>
            <div className="rounded-2xl border border-border bg-muted p-5">
              <p className="text-sm font-semibold text-muted-foreground">What you pay before moving in</p>
              <Split parts={[{ label: "Deposit", value: up.deposit, cls: "bg-slate-300" }, { label: "Advance rent", value: up.advance, cls: "bg-primary" }, { label: "Agent fee", value: up.agent, cls: "bg-slate-500" }, { label: "Set-up", value: up.setup, cls: "bg-slate-700" }]} />
              <p className="mt-3 text-xs text-muted-foreground">{kes(up.deposit)} of this is your deposit and comes back at the end of the lease if there is no damage.</p>
            </div>
          </div></div>
          <div className="mt-8 rounded-2xl border border-border bg-muted p-5">
            <p className="font-bold">Cost over {yearsOfRent.length} year{yearsOfRent.length === 1 ? "" : "s"}</p>
            <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[22rem] text-left text-sm"><thead><tr className="text-xs uppercase text-muted-foreground"><th className="py-2 pr-3 font-bold">Year</th><th className="py-2 pr-3 font-bold">Rent a month</th><th className="py-2 pr-3 font-bold">Rent for the year</th><th className="py-2 font-bold">With bills</th></tr></thead>
              <tbody>{yearsOfRent.map((r) => <tr key={r.year} className="border-t border-border"><td className="py-2 pr-3 font-semibold">{r.year}</td><td className="py-2 pr-3">{kes(r.monthly)}</td><td className="py-2 pr-3">{kes(r.total)}</td><td className="py-2">{kes(r.total + running * 12)}</td></tr>)}</tbody></table></div>
            <p className="mt-3 text-sm text-muted-foreground">Over the whole stay you pay about <strong className="text-foreground">{kes(stayRent + stayRunning)}</strong> in rent and bills, plus {kes(up.agent + up.setup)} in fees and set-up, and the deposit of {kes(up.deposit)} comes back.</p>
          </div>
          <Link to="/" search={{ for: "rent", max: String(comfy) }} className="mt-6 inline-flex items-center gap-2 text-base font-bold text-primary">See rentals within this budget →</Link>
          <Help title="How renting costs work">
            <p><strong className="text-foreground">Deposit</strong> is held by the landlord as security. <strong className="text-foreground">Advance rent</strong> is rent you pay early, so you do not pay it again later.</p>
            <p><strong className="text-foreground">The 30% rule:</strong> keeping rent and bills under about a third of your income leaves room for everything else. It is a guide, not a law.</p>
            <p>Ask in writing what the rent includes, how much it can rise, and how the deposit is returned.</p>
          </Help>
        </>)}

        {tab === "loan" && (<>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="price" label="Property price" value={price} onChange={setPrice} suffix="KES" step={100000} />
            <Field id="dep" label="Deposit" value={depositPct} onChange={(n) => setDepositPct(Math.min(100, n))} suffix="%" hint="Lenders often ask for 10% to 20% of the price." />
            <Field id="rate" label="Interest a year" value={rate} onChange={setRate} suffix="%" step={0.25} hint="Ask your lender for their current rate." />
            <Field id="yrs" label="Loan term" value={years} onChange={(n) => setYears(Math.min(40, n))} suffix="years" hint="A longer term means smaller payments but more interest." />
            <Field id="extra" label="Extra you can pay each month" value={extra} onChange={setExtra} suffix="KES" step={5000} hint="Paying more than the minimum clears the loan sooner. Check your lender allows it." />
            <Field id="stamp" label="Stamp duty" value={stampPct} onChange={setStampPct} suffix="%" step={0.5} hint="Paid once on the price. Check the rate for your area." />
            <Field id="legal" label="Legal fees" value={legalPct} onChange={setLegalPct} suffix="%" step={0.25} hint="Your lawyer's fee. Ask for a quote." />
            <Field id="lfee" label="Lender's fee" value={loanFeePct} onChange={setLoanFeePct} suffix="%" step={0.25} hint="Arrangement or processing fee, taken from the loan." />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3 sm:grid-cols-2">
            <div className="max-lg:hidden sm:col-span-2"><Result big label={extra > 0 ? "Monthly repayment with your extra" : "Monthly repayment"} value={kes(m.monthly + extra)} /></div>
            <Result label="Deposit to save" value={kes(m.deposit)} />
            <Result label="Loan amount" value={kes(m.loan)} />
            <Result label="Total interest" value={kes(plan.totalInterest)} />
            <Result label="Cash needed to buy now" value={kes(m.deposit + costs.total)} />
            {extra > 0 && <div className="rounded-2xl border border-border bg-muted p-5 sm:col-span-2"><p className="text-sm font-semibold text-muted-foreground">Your extra payment</p><p className="mt-1 text-sm">Loan paid off in <strong>{ym(plan.months)}</strong>, which is <strong>{ym(monthsEarlier)}</strong> earlier, and you save about <strong>{kes(saved)}</strong> in interest.</p></div>}
            <div className="sm:col-span-2"><Split parts={[{ label: "Deposit", value: m.deposit, cls: "bg-slate-300" }, { label: "Loan", value: m.loan, cls: "bg-primary" }, { label: "Interest", value: plan.totalInterest, cls: "bg-slate-500" }]} /></div>
            <div className="rounded-2xl border border-border bg-muted p-5 sm:col-span-2">
              <p className="text-sm font-semibold text-muted-foreground">One-off costs on top of the deposit</p>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm"><dt>Stamp duty</dt><dd className="font-semibold">{kes(costs.stamp)}</dd><dt>Legal fees</dt><dd className="font-semibold">{kes(costs.legal)}</dd><dt>Lender's fee</dt><dd className="font-semibold">{kes(costs.loanFee)}</dd><dt className="border-t border-border pt-1 font-bold">Total</dt><dd className="border-t border-border pt-1 font-bold">{kes(costs.total)}</dd></dl>
            </div>
            <div className="rounded-2xl border border-border bg-muted p-5 sm:col-span-2"><p className="text-sm font-semibold text-muted-foreground">If interest rises by 2 points</p><p className="mt-1 text-sm">Your repayment would go from {kes(m.monthly)} to <strong>{kes(stress.monthly)}</strong> a month, which is {kes(Math.max(0, stress.monthly - m.monthly))} more. Check you could still manage that.</p></div>
          </div></div>
          <details className="group mt-8 rounded-2xl border border-border bg-muted p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">Year by year: interest, principal and what you still owe<Plus className="size-4 shrink-0 transition group-open:rotate-45" aria-hidden /></summary>
            <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[24rem] text-left text-sm"><thead><tr className="text-xs uppercase text-muted-foreground"><th className="py-2 pr-3 font-bold">Year</th><th className="py-2 pr-3 font-bold">Interest paid</th><th className="py-2 pr-3 font-bold">Loan repaid</th><th className="py-2 font-bold">Still owed</th></tr></thead>
              <tbody>{plan.years.map((r) => <tr key={r.year} className="border-t border-border"><td className="py-2 pr-3 font-semibold">{r.year}</td><td className="py-2 pr-3">{kes(r.interest)}</td><td className="py-2 pr-3">{kes(r.principal)}</td><td className="py-2">{kes(r.balance)}</td></tr>)}</tbody></table></div>
            <p className="mt-3 text-xs text-muted-foreground">Early years are mostly interest. That is why paying extra early saves so much.</p>
          </details>
          <Help title="How a home loan works">
            <p><strong className="text-foreground">Deposit</strong> is the part you pay yourself. The <strong className="text-foreground">loan</strong> is the rest. You repay the loan plus <strong className="text-foreground">interest</strong> in equal monthly payments.</p>
            <p>Besides the deposit you pay stamp duty, legal fees and the lender's fee once. The figures here are typical starting points, so replace them with the quotes you are given.</p>
          </Help>
        </>)}

        {tab === "borrow" && (<>
          <p className="mb-4 text-sm text-muted-foreground">Lenders usually let repayments take up to about a third of your income. Change the share below to see how it moves.</p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="inc" label="Your monthly income (before tax)" value={income} onChange={setIncome} suffix="KES" step={5000} />
            <Field id="partner" label="Partner's or co-borrower's income" value={partner} onChange={setPartner} suffix="KES" step={5000} hint="Optional. Many lenders add a second income." />
            <Field id="debt" label="Loan repayments you already make" value={debts} onChange={setDebts} suffix="KES" step={1000} hint="Car loans, SACCO loans, cards. They use up part of what you can repay." />
            <Field id="share" label="Share of income for repayments" value={share} onChange={(n) => setShare(Math.min(60, n))} suffix="%" step={1} hint="About 33% is common. Lower is safer." />
            <Field id="rate2" label="Interest a year" value={rate} onChange={setRate} suffix="%" step={0.25} />
            <Field id="yrs2" label="Loan term" value={years} onChange={(n) => setYears(Math.min(40, n))} suffix="years" />
            <Field id="dep2" label="Deposit" value={depositPct} onChange={(n) => setDepositPct(Math.min(100, n))} suffix="%" />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3">
            <div className="max-lg:hidden"><Result big label="You could borrow about" value={kes(borrow)} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Result label="Property price with your deposit" value={kes(maxPrice)} />
              <Result label="Highest monthly repayment" value={kes(maxRepay)} />
            </div>
            <div className="rounded-2xl border border-border bg-muted p-5"><p className="text-sm font-semibold text-muted-foreground">If interest rises by 2 points</p><p className="mt-1 text-sm">You could borrow about <strong>{kes(borrowStress)}</strong> instead, which is {kes(Math.max(0, borrow - borrowStress))} less. Lenders often test your income against a higher rate like this.</p></div>
          </div></div>
          {borrow > 0 && <Link to="/" search={{ max: String(Math.round(maxPrice)), for: "sale" }} className="mt-6 inline-flex items-center gap-2 text-base font-bold text-primary">See homes up to this price →</Link>}
          <Help title="How much a lender will give you">
            <p>The lender takes your income, removes what you already repay, and checks that the new repayment stays within their limit.</p>
            <p>A bigger deposit, a longer term or a lower rate all raise the amount. Having no other loans helps the most.</p>
          </Help>
        </>)}
      </section>
    </main>
  );
}
