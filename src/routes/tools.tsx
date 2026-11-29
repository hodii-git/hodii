import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BRAND } from "@/lib/brand";
import { absUrl } from "@/lib/site";
import { Calculator, Home, KeyRound, Minus, Plus, RotateCcw, Wallet } from "lucide-react";
import { affordableLoan, affordableRent, mortgage, rentUpfront } from "@/lib/calculators";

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


type Tab = "loan" | "borrow" | "rent";
const TABS: { id: Tab; label: string; short: string; icon: typeof Home }[] = [
  { id: "loan", label: "Monthly repayment", short: "Repayment", icon: Calculator },
  { id: "borrow", label: "How much can I borrow?", short: "Borrowing", icon: Wallet },
  { id: "rent", label: "Renting costs", short: "Renting", icon: KeyRound },
];

function Field({ id, label, value, onChange, suffix, step = 1, max }: { id: string; label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; max?: number }) {
  // While the box has focus it shows exactly what was typed (so "1." and an empty box work); otherwise a tidy, grouped number.
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(0, n));
  const shown = draft ?? (Number.isFinite(value) ? value.toLocaleString("en-KE", { maximumFractionDigits: 2 }) : "0");
  const nudge = (dir: 1 | -1) => { setDraft(null); onChange(clamp(Math.round(((value || 0) + dir * step) * 100) / 100)); };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">{label}</label>
      <div className="calc-field">
        <input id={id} inputMode="decimal" autoComplete="off" value={shown}
          onFocus={(e) => { const el = e.currentTarget; setDraft(String(value)); requestAnimationFrame(() => el.select()); }}
          onBlur={() => setDraft(null)}
          onChange={(e) => { const t = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"); setDraft(t); const n = parseFloat(t); onChange(Number.isFinite(n) ? clamp(n) : 0); }}
          className="h-12 w-0 min-w-0 flex-1 px-4 text-base font-semibold" />
        {suffix && <span className="shrink-0 pr-2 text-xs font-bold text-muted-foreground">{suffix}</span>}
        <button type="button" className="calc-step" aria-label={`Decrease ${label}`} onClick={() => nudge(-1)}><Minus aria-hidden /></button>
        <button type="button" className="calc-step" aria-label={`Increase ${label}`} onClick={() => nudge(1)}><Plus aria-hidden /></button>
      </div>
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

function Tools() {
  const search = Route.useSearch();
  const [tab, setTab] = useState<Tab>(search.rent ? "rent" : "loan");
  const [price, setPrice] = useState(search.price ?? 10_000_000);
  const [depositPct, setDepositPct] = useState(20);
  const [rate, setRate] = useState(13);
  const [years, setYears] = useState(20);
  const [income, setIncome] = useState(200_000);
  const [debts, setDebts] = useState(0);
  const [rent, setRent] = useState(search.rent ?? 40_000);
  const [depositMonths, setDepositMonths] = useState(2);
  const [advance, setAdvance] = useState(1);
  const [fee, setFee] = useState(0);
  const m = useMemo(() => mortgage(price, depositPct, rate, years), [price, depositPct, rate, years]);
  const borrow = useMemo(() => affordableLoan(income, debts, 33, rate, years), [income, debts, rate, years]);
  const upfront = rentUpfront(rent, depositMonths, advance, fee);
  const comfy = affordableRent(income, debts);
  const maxPrice = depositPct < 100 ? borrow / (1 - depositPct / 100) : 0;
  const head = tab === "loan" ? { label: "Monthly repayment", value: kes(m.monthly) } : tab === "borrow" ? { label: "You could borrow about", value: kes(borrow) } : { label: "Comfortable rent (30% of income)", value: kes(comfy) };
  const reset = () => { setPrice(search.price ?? 10_000_000); setDepositPct(20); setRate(13); setYears(20); setIncome(200_000); setDebts(0); setRent(search.rent ?? 40_000); setDepositMonths(2); setAdvance(1); setFee(0); };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-32 lg:pt-40 pb-24">
      <h1 className="font-display text-2xl font-extrabold leading-[1.1] sm:text-4xl md:text-5xl">Plan your move, in numbers.</h1>
      <p className="mt-3 max-w-2xl text-base text-muted-foreground md:mt-4 md:text-lg">Quick estimates for a home loan, what you can borrow, and what moving in really costs. Rates change and lenders decide, so treat these as a guide.</p>

      <div role="tablist" aria-label="Calculators" className="mt-8 grid w-full grid-cols-3 gap-1 rounded-2xl border border-border bg-card p-1 sm:inline-grid sm:w-auto sm:rounded-full">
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
          <button type="button" onClick={reset} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-sm font-bold text-foreground hover:bg-white/[0.12]"><RotateCcw className="size-4" aria-hidden />Reset</button>
        </div>
        {/* Phones: the main answer stays in view while you edit the boxes below it. */}
        <div className="sticky top-[calc(var(--head-h,5.75rem)+0.5rem)] z-20 mb-5 lg:hidden">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-lg"><span className="min-w-0 text-xs font-semibold leading-tight opacity-80">{head.label}</span><span className="shrink-0 whitespace-nowrap font-display text-lg font-extrabold">{head.value}</span></div>
        </div>
        {tab === "loan" && (<>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="price" label="Property price" value={price} onChange={setPrice} suffix="KES" step={100000} />
            <Field id="dep" label="Deposit" value={depositPct} onChange={(n) => setDepositPct(Math.min(100, n))} suffix="%" />
            <Field id="rate" label="Interest a year" value={rate} onChange={setRate} suffix="%" step={0.25} />
            <Field id="yrs" label="Loan term" value={years} onChange={(n) => setYears(Math.min(40, n))} suffix="years" />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3 sm:grid-cols-2">
            <div className="max-lg:hidden sm:col-span-2"><Result big label="Monthly repayment" value={kes(m.monthly)} /></div>
            <Result label="Deposit to save" value={kes(m.deposit)} />
            <Result label="Loan amount" value={kes(m.loan)} />
            <div className="sm:col-span-2"><Result label="Total interest" value={kes(m.totalInterest)} /></div>
            <div className="sm:col-span-2"><Split parts={[{ label: "Deposit", value: m.deposit, cls: "bg-slate-300" }, { label: "Loan", value: m.loan, cls: "bg-primary" }, { label: "Interest", value: m.totalInterest, cls: "bg-slate-500" }]} /></div>
          </div></div>
        </>)}
        {tab === "borrow" && (<>
          <p className="mb-4 text-sm text-muted-foreground">Lenders usually let repayments take up to about a third of your income. This uses the rate, term and deposit from the repayment tab.</p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="inc" label="Monthly income (before tax)" value={income} onChange={setIncome} suffix="KES" step={5000} />
            <Field id="debt" label="Loan repayments you already make" value={debts} onChange={setDebts} suffix="KES" step={1000} />
            <Field id="rate2" label="Interest a year" value={rate} onChange={setRate} suffix="%" step={0.25} />
            <Field id="dep2" label="Deposit" value={depositPct} onChange={(n) => setDepositPct(Math.min(100, n))} suffix="%" />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3">
            <div className="max-lg:hidden"><Result big label="You could borrow about" value={kes(borrow)} /></div>
            <Result label="Property price with your deposit" value={kes(maxPrice)} />
          </div></div>
          {borrow > 0 && <Link to="/" search={{ max: String(Math.round(maxPrice)), for: "sale" }} className="mt-6 inline-flex items-center gap-2 text-base font-bold text-primary">See homes up to this price →</Link>}
        </>)}
        {tab === "rent" && (<>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2"><div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-2">
            <Field id="rinc" label="Monthly income" value={income} onChange={setIncome} suffix="KES" step={5000} />
            <Field id="rent" label="Rent you are considering" value={rent} onChange={setRent} suffix="KES" step={1000} />
            <Field id="dm" label="Deposit (months of rent)" value={depositMonths} onChange={setDepositMonths} step={0.5} />
            <Field id="adv" label="Rent in advance (months)" value={advance} onChange={setAdvance} />
            <Field id="fee" label="Agent fee (% of one month)" value={fee} onChange={setFee} suffix="%" />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-3">
            <div className="max-lg:hidden"><Result big label="Comfortable rent (30% of income)" value={kes(comfy)} /></div>
            <Result label="Cash needed to move in" value={kes(upfront)} />
            <Result label="Rent as a share of income" value={income > 0 ? `${Math.round((rent / income) * 100)}%` : "—"} />
          </div></div>
          <Link to="/" search={{ for: "rent", max: String(comfy) }} className="mt-6 inline-flex items-center gap-2 text-base font-bold text-primary">See rentals within this budget →</Link>
        </>)}
      </section>
    </main>
  );
}
