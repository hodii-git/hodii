import { useState } from "react";
import { ArrowUpRight, Eye, Heart, Home, MessageCircle, Timer } from "lucide-react";
import { deltaOf, formatValue, kes } from "@/lib/analytics/format";
import { activity, agents, funnel, leadsThisWeek, portfolio, rentDistribution, rentTrend, stats, topListings } from "@/lib/analytics/sample";
import { AnalyticsRoot, AreaTrend, ColumnChart, CompareToggle, Distribution, Donut, Funnel, Heatmap, InsightCard, Leaderboard, Panel, RangeBand, RangePicker, StatCard, DeltaChip } from "./index";

type Range = "7d" | "30d" | "90d" | "12m";
type Theme = "site" | "light" | "dark";

/** Every analytics component on one page, with realistic sample data. This is where the look is checked. */
export function AnalyticsKitPage({ embedded = false }: { embedded?: boolean }) {
  const [range, setRange] = useState<Range>("7d");
  const [compare, setCompare] = useState(true);
  const [theme, setTheme] = useState<Theme>("site");
  const week = leadsThisWeek.series.points;
  const total = week.reduce((a, p) => a + p.y, 0);
  const prevTotal = (leadsThisWeek.compare?.points ?? []).reduce((a, p) => a + p.y, 0);
  const trend = rentTrend.series.points;
  const last = trend[trend.length - 1]!;
  const first = trend[0]!;

  return (
    <AnalyticsRoot theme={theme === "site" ? undefined : theme} className="an-page" style={{ minHeight: "100dvh", borderRadius: 0, paddingTop: embedded ? "1.25rem" : "6.5rem", paddingBottom: embedded ? "2rem" : "6rem" }}>
      <div className="mx-auto grid max-w-[1180px] gap-4 sm:gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3 px-1 pt-2">
          <div>
            <p className="an-label">Chart kit preview · sample data</p>
            <h1 className="an-big" style={{ fontSize: "clamp(26px, 5vw, 36px)", margin: 0 }}>Agency analytics</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <RangePicker value={range} onChange={setRange} options={[{ value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }, { value: "90d", label: "90 days" }, { value: "12m", label: "12 months" }]} />
            <CompareToggle checked={compare} onChange={setCompare} label="Compare" />
            <RangePicker label="Theme" value={theme} onChange={setTheme} options={[{ value: "site", label: "Site" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Leads" icon={<MessageCircle size={14} />} value={stats.leads.value} delta={deltaOf(stats.leads.value, stats.leads.prev)} spark={stats.leads.spark} />
          <StatCard label="Views" icon={<Eye size={14} />} value={stats.views.value} delta={deltaOf(stats.views.value, stats.views.prev)} spark={stats.views.spark} color="var(--an-5)" />
          <StatCard label="Saves" icon={<Heart size={14} />} value={stats.saves.value} delta={deltaOf(stats.saves.value, stats.saves.prev)} spark={stats.saves.spark} color="var(--an-2)" />
          <StatCard label="First reply" icon={<Timer size={14} />} value={stats.reply.value} unit="minutes" invert delta={deltaOf(stats.reply.value, stats.reply.prev)} spark={stats.reply.spark} color="var(--an-3)" />
        </div>

        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Panel title="Leads" subtitle="Enquiries, calls and messages" action="menu" confidence={leadsThisWeek.confidence!} noun="events">
            <div className="flex flex-wrap items-end gap-3">
              <p className="an-big">{formatValue(total, "count")}</p>
              <DeltaChip delta={deltaOf(total, prevTotal)} suffix="vs last week" />
            </div>
            <ColumnChart points={week} unit="count" trend={compare ? leadsThisWeek.compare!.points : undefined} label="Leads this week" bubble={(p, i) => { const prev = leadsThisWeek.compare?.points[i]?.y ?? 0; const d = deltaOf(p.y, prev); return d.pct === null ? String(p.y) : `${d.pct > 0 ? "+" : ""}${Math.round(d.pct * 100)}%`; }} />
          </Panel>

          <Panel title="Top listings" subtitle="Most viewed this week" action="menu">
            <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible" style={{ scrollbarWidth: "none" }}>
              {topListings.map((l) => (
                <article key={l.id} className="min-w-[72%] snap-start rounded-[20px] p-2.5 sm:min-w-0" style={{ background: "var(--an-tint)" }}>
                  <div className="grid aspect-[4/3] place-items-center rounded-[14px] text-white" style={{ background: `linear-gradient(145deg, color-mix(in oklab, ${l.tone} 75%, white), ${l.tone})` }}><Home size={30} strokeWidth={1.6} aria-hidden /></div>
                  <h4 className="mt-2.5 truncate text-[13.5px] font-extrabold" style={{ margin: "10px 0 0" }}>{l.title}</h4>
                  <p className="an-sub truncate">{l.area}</p>
                  <p className="mt-1.5 flex items-center gap-1 text-[12px] font-bold" style={{ color: "var(--an-muted)" }}><Eye size={13} aria-hidden />{l.views.toLocaleString("en-KE")} views</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <b className="text-[13px] font-extrabold">{l.price.replace(" / mo", "")}<span className="text-[11px] font-semibold" style={{ color: "var(--an-muted)" }}> /mo</span></b>
                    <button type="button" className="an-btn dark">Explore <ArrowUpRight size={12} /></button>
                  </div>
                </article>
              ))}
            </div>
          </Panel>
        </div>

        <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
          <Panel title="Portfolio" subtitle="Your listings by status" action="menu" confidence={portfolio.confidence!}>
            <Donut items={portfolio.items} centerValue={String(portfolio.total)} centerLabel="listings" hatchKey="paused" />
          </Panel>
          <Panel title="Market trends" subtitle="Median monthly rent, 2-bedroom, Kilimani" action="menu" confidence={rentTrend.confidence!}
            footer={<span>Typical range shaded</span>}>
            <AreaTrend series={rentTrend.series} {...(compare && rentTrend.compare ? { compare: rentTrend.compare } : {})} unit="kes" hatched label="Median rent" />
            <div className="grid grid-cols-2 gap-3 border-t pt-3" style={{ borderColor: "var(--an-line)" }}>
              <div><p className="an-label">Now</p><p className="text-[19px] font-extrabold">{kes(last.y)}</p><DeltaChip delta={deltaOf(last.y, first.y)} suffix="this year" /></div>
              <div><p className="an-label">A year earlier</p><p className="text-[19px] font-extrabold">{kes(rentTrend.compare!.points[11]!.y)}</p></div>
            </div>
          </Panel>
          <Panel title="Lead performing agents" subtitle="Leads replied to against leads received" action="menu">
            <Leaderboard rows={agents} valueLabel={(r) => `${r.value}/${r.target}`} />
          </Panel>
        </div>

        <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          <Panel title="Price against similar listings" subtitle="1-bedroom to rent, Kasarani. Same type, same bedrooms, within 2 km." confidence={rentDistribution.confidence!}>
            <RangeBand quantiles={rentDistribution.quantiles} value={rentDistribution.markers[0]!.value} />
            <div className="border-t pt-3" style={{ borderColor: "var(--an-line)" }}>
              <p className="an-label mb-1">A higher-priced listing for comparison</p>
              <RangeBand quantiles={rentDistribution.quantiles} value={24_500} compact />
            </div>
          </Panel>
          <Panel title="Spread of similar prices" subtitle="How many comparable listings at each price" confidence={rentDistribution.confidence!}>
            <Distribution bins={rentDistribution.bins} quantiles={rentDistribution.quantiles} value={rentDistribution.markers[0]!.value} />
          </Panel>
        </div>

        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Panel title="From search to let" subtitle="Where people drop off" action="menu"><Funnel steps={funnel.steps} /></Panel>
          <div className="grid gap-3 sm:gap-4">
            <Panel title="When people look" subtitle="Views by day and hour" action="menu"><Heatmap matrix={activity} /></Panel>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <InsightCard tone="opportunity" title="Your 2-bedroom in Kilimani is 12% above similar listings" evidence="Based on 23 comparable listings" action={{ label: "See comparison", onClick: () => undefined }}>Listings priced within 8% of the middle price got about twice the enquiries.</InsightCard>
          <InsightCard tone="warning" title="19 listings have not been confirmed for 14 days" evidence="Confirmed listings are shown first" action={{ label: "Confirm all", onClick: () => undefined }}>Visitors trust listings that show a recent confirmation.</InsightCard>
          <InsightCard tone="good" title="Replies are 31% faster than last month" evidence="Median first reply: 42 min">Fast replies are the biggest driver of enquiries that turn into viewings.</InsightCard>
          <InsightCard tone="info" title="Searches for 3-bedrooms in Karen found nothing" evidence="38 searches this month">You have no 3-bedroom listing there. This is unmet demand.</InsightCard>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          <Panel title="Loading" state="loading" minHeight={110} />
          <Panel title="No data yet" state="empty" emptyText="No enquiries in this period yet." minHeight={110} />
          <Panel title="Could not load" state="error" minHeight={110} />
        </div>
      </div>
    </AnalyticsRoot>
  );
}
