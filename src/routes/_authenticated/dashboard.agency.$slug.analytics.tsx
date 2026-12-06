import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LoaderBlock } from "@/components/loader";
import { PageHeader, Stat, inputCls } from "@/components/dashboard/ui";
import { getAgencyAnalytics } from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/agency/$slug/analytics")({
  head: () => ({ meta: [{ title: "Analytics | Hodii" }, { name: "robots", content: "noindex" }] }),
  component: Analytics,
});

const TZ = "Africa/Nairobi";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const todayKe = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const shift = (d: string, days: number) => iso(new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000));
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (ym: string) => iso(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)));
const fmt = (d: string, long = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "short", ...(long ? { year: "numeric" } : {}), timeZone: "UTC" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "—");

type Preset = { id: string; label: string; range: (t: string) => [string, string] };
const PRESETS: Preset[] = [
  { id: "today", label: "Today", range: (t) => [t, t] },
  { id: "yesterday", label: "Yesterday", range: (t) => [shift(t, -1), shift(t, -1)] },
  { id: "7", label: "7 days", range: (t) => [shift(t, -6), t] },
  { id: "30", label: "30 days", range: (t) => [shift(t, -29), t] },
  { id: "90", label: "90 days", range: (t) => [shift(t, -89), t] },
  { id: "month", label: "This month", range: (t) => [monthStart(t), t] },
  { id: "lastmonth", label: "Last month", range: (t) => { const e = shift(monthStart(t), -1); return [monthStart(e), e]; } },
  { id: "year", label: "This year", range: (t) => [`${t.slice(0, 4)}-01-01`, t] },
];

function Analytics() {
  const { slug } = Route.useParams();
  const today = todayKe();
  const [pick, setPick] = useState<string>("30");
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: shift(today, -29), to: today });
  const [from, to] = pick === "custom" ? [custom.from <= custom.to ? custom.from : custom.to, custom.from <= custom.to ? custom.to : custom.from] : PRESETS.find((p) => p.id === pick)!.range(today);
  const { data, isPending, isError, error } = useQuery({ queryKey: ["agency", slug, "analytics", from, to], queryFn: () => getAgencyAnalytics({ data: { slug, from, to } }), placeholderData: (p) => p });
  const t = data?.totals;
  const days = data?.days ?? 0;
  const max = Math.max(1, ...(data?.series.map((s) => s.views) ?? [1]));
  const periodText = from === to ? fmt(from, true) : `${fmt(from, true)} to ${fmt(to, true)}`;
  return (
    <section className="space-y-5">
      <PageHeader title="Analytics" sub={`${periodText}${data ? ` · ${days} day${days === 1 ? "" : "s"}` : ""}${data?.scope === "own" ? " · your own listings" : ""}. Every number on this page is for these dates only.`} />
      <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date range">
          {PRESETS.map((p) => <button key={p.id} type="button" aria-pressed={pick === p.id} onClick={() => setPick(p.id)} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${pick === p.id ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-secondary"}`}>{p.label}</button>)}
          <button type="button" aria-pressed={pick === "custom"} onClick={() => setPick("custom")} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${pick === "custom" ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-secondary"}`}>Pick dates</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Month
            <input type="month" max={today.slice(0, 7)} value={pick === "custom" && custom.from === monthStart(custom.from) && custom.to === (monthEnd(custom.from.slice(0, 7)) < today ? monthEnd(custom.from.slice(0, 7)) : today) ? custom.from.slice(0, 7) : ""} onChange={(e) => { const ym = e.target.value; if (!ym) return; const end = monthEnd(ym); setCustom({ from: `${ym}-01`, to: end < today ? end : today }); setPick("custom"); }} className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">From
            <input type="date" max={today} value={from} onChange={(e) => { if (!e.target.value) return; setCustom({ from: e.target.value, to: to < e.target.value ? e.target.value : to }); setPick("custom"); }} className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">To
            <input type="date" max={today} value={to} onChange={(e) => { if (!e.target.value) return; setCustom({ from: from > e.target.value ? e.target.value : from, to: e.target.value }); setPick("custom"); }} className={`${inputCls} mt-1`} />
          </label>
        </div>
      </div>
      {isPending && <LoaderBlock className="py-10" />}
      {isError && <p role="alert" className="text-destructive">{error instanceof Error && !/^[[{]/.test(error.message) ? error.message : "Could not load analytics."}</p>}
      {data && t && (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
            <Stat label="Listing views" value={t.views.toLocaleString("en-KE")} {...(days > 1 ? { hint: `${Math.round(t.views / days).toLocaleString("en-KE")} a day` } : {})} />
            <Stat label="Unique viewers" value={t.visitors.toLocaleString("en-KE")} />
            <Stat label="Saves" value={t.saves.toLocaleString("en-KE")} hint={`${pct(t.saves, t.views)} of views`} />
            <Stat label="Contact clicks (call, WhatsApp)" value={t.contacts.toLocaleString("en-KE")} hint={`${pct(t.contacts, t.views)} of views`} />
            <Stat label="Enquiries" value={t.enquiries.toLocaleString("en-KE")} hint={`${pct(t.enquiries, t.views)} of views`} />
          </div>
          <figure className="rounded-2xl border border-border bg-card p-4">
            <figcaption className="mb-3 text-sm font-semibold">Views each day, {periodText}</figcaption>
            <div className="flex h-40 items-end gap-px" role="img" aria-label={`Daily views from ${fmt(from)} to ${fmt(to)}: ${t.views} in total`}>
              {data.series.map((s) => <div key={s.date} title={`${fmt(s.date)}: ${s.views} views, ${s.enquiries} enquiries`} className="min-w-px flex-1 rounded-t bg-foreground/70" style={{ height: `${Math.max(s.views ? 3 : 0.5, (s.views / max) * 100)}%` }} />)}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{fmt(from)}</span><span>{fmt(to)}</span></div>
          </figure>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-4">
              <h2 className="mb-2 text-sm font-semibold">Most viewed listings, {periodText}</h2>
              {data.top.length === 0 ? <p className="text-sm text-muted-foreground">No activity on your listings in these dates.</p> : (
                <ol className="divide-y divide-border">
                  {data.top.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate">{l.title}{l.ref ? <span className="text-muted-foreground"> · {l.ref}</span> : null}</span><span className="shrink-0 text-right tabular-nums"><b>{l.views}</b> views<span className="block text-xs text-muted-foreground">{l.enquiries} enquiries · {l.contacts} contacts</span></span></li>)}
                </ol>
              )}
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <h2 className="mb-2 text-sm font-semibold">Views by listing type, {periodText}</h2>
              {data.byType.length === 0 ? <p className="text-sm text-muted-foreground">Nothing in these dates.</p> : (
                <ul className="divide-y divide-border">
                  {data.byType.map((b) => <li key={b.label} className="flex items-center justify-between py-2 text-sm"><span className="capitalize">{b.label}</span><span className="tabular-nums"><b>{b.views}</b> views · {b.enquiries} enquiries</span></li>)}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
