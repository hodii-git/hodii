import { createFileRoute } from "@tanstack/react-router";
import { Crown, Rocket, Sparkles, Home, type LucideIcon } from "lucide-react";
import { WbPage } from "@/components/wb/shell";
import { Faq, PageHero, Reviews, SplitBtn, Wrap, hodiiFaqs } from "@/components/wb/ui";
import { paintings } from "@/lib/wb-images";
import { getPublicPricing } from "@/lib/pricing.functions";
import { defaults } from "@/lib/settings-registry";

export const Route = createFileRoute("/info/pricing")({
  loader: async () => ({ v: (await getPublicPricing().catch(() => null))?.v ?? defaults() }),
  head: () => ({ meta: [{ title: "Pricing and limits | Hodii" }, { name: "description", content: "What is free, what is paid, and how listing limits work on Hodii." }] }),
  component: Pricing,
});

const kes = (n: number) => `KES ${Number(n).toLocaleString("en-KE")}`;
const Card = ({ title, price, note, children, badge, featured, icon: Icon }: { title: string; price: string; note?: string; children: React.ReactNode; badge?: string; featured?: boolean; icon: LucideIcon }) => (
  <section className={`reveal price-card relative flex flex-col overflow-hidden rounded-[1.75rem] p-6 sm:p-7 ${featured ? "premium-hero" : "bg-card"}`} style={featured ? undefined : { boxShadow: "0 0 0 1px var(--border)" }}>
    {badge && <span className="absolute right-4 top-4 rounded-full bg-[rgb(var(--t-ov)/0.10)] px-3 py-1 text-xs font-bold text-foreground ring-1 ring-[rgb(var(--t-ov)/0.15)]">{badge}</span>}
    <span className={`grid size-11 place-items-center rounded-xl ${featured ? "ph-tile" : "bg-[rgb(var(--t-ov)/0.10)] text-foreground ring-1 ring-[rgb(var(--t-ov)/0.10)]"}`}><Icon className="size-5" aria-hidden /></span>
    <h2 className="mt-4 font-display text-lg font-bold">{title}</h2>
    <p className="mt-2 font-display text-3xl font-extrabold">{price}</p>
    {note && <p className="mt-1 text-sm font-medium text-muted-foreground">{note}</p>}
    <div className="mt-5 space-y-2.5 border-t border-border pt-4 text-sm text-foreground/80">{children}</div>
  </section>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="reveal mt-6 space-y-4 rounded-[1.75rem] bg-card p-6 sm:p-8" style={{ boxShadow: "0 0 0 1px var(--border)" }}>
    <h2 className="font-display text-2xl font-semibold">{title}</h2>
    {children}
  </section>
);

function Pricing() {
  const { v } = Route.useLoaderData();
  const n = (k: string) => Number(v[k]);
  return (
    <WbPage slug="pricing">
      <PageHero img={paintings.valley} title="Free to search. Fair to list." description={<p>Searching and enquiring are free for everyone. Agencies list for free too, with a cap. Paying lifts the cap and moves your listings up. Amounts below are live.</p>}>
        <div className="rise mt-10 flex justify-center"><SplitBtn to="/list-property">List a property</SplitBtn></div>
      </PageHero>
      <Wrap className="pb-16">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card icon={Home} title="Basic" price="Free" note="Every agency, always">
          <p>Up to <b>{n("basic.maxLive")}</b> live Basic listings.</p>
          <p>Up to <b>{n("basic.maxStored")}</b> Basic listings in total, counting drafts, paused and frozen ones.</p>
          <p>Verified badge once we approve your verification. You can list before that.</p>
        </Card>
        <Card icon={Rocket} badge="Popular" title="Boost one listing" price={`Silver from ${kes(n("boost.dailyBase"))} / day`} note={`Gold costs ${n("boost.goldMultiplier")}× Silver. Default ${n("boost.defaultDays")} days, up to ${n("boost.maxDays")}`}>
          <p>Silver daily rate depends on the listing price: {kes(n("boost.dailyHigh"))} (high), {kes(n("boost.dailyMid"))} (mid), {kes(n("boost.dailyBase"))} (base). Gold is {n("boost.goldMultiplier")}× that. Longer boosts get a discount.</p>
          <p>A Silver or Gold listing does not count towards your Basic cap.</p>
        </Card>
        <Card featured icon={Crown} badge="Best value" title="Premium packages" price={`Silver ${kes(n("premium.priceKes"))}`} note={`Gold ${kes(Math.round((n("premium.priceKes") * n("premium.goldMultiplier")) / 10) * 10)} · ${n("premium.days")} days, ${n("premium.slots")} listings`}>
          <p>Extra slots {kes(n("premium.extraSlotKes"))} each for Silver ({n("premium.goldMultiplier")}× for Gold), up to {n("premium.maxSlots")} in one package.</p>
          <p>A listing is Silver or Gold the same way whether it is boosted on its own or in a package: it ranks the same and looks the same. Listings in a package do not count towards your Basic cap, and package members get more AI searches.</p>
        </Card>
        <Card icon={Sparkles} title="Extra space pack" price={kes(n("space.priceKes"))} note={`${n("space.slots")} more Basic listings for ${n("space.days")} days`}>
          <p>For agencies that need more free-style listings without boosting each one.</p>
        </Card>
      </div>

      <Section title="How the limits work">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>Only Basic listings are counted. Silver and Gold listings are not.</li>
          <li>When a boost or package ends, the listing stays visible as Basic for <b>{n("basic.graceDays")} days</b>. After that, if you are over your cap, listings are <b>frozen</b> (never deleted): first the ones that just lost their Silver or Gold level, then the Basic listings with the fewest views.</li>
          <li>A frozen listing is hidden from search. Bring it back by freeing space (freeze or delete another), buying a boost, a package slot or a space pack.</li>
          <li>You can freeze a listing yourself at any time to make room. Nothing is lost.</li>
          <li>Listings expire after 90 days. Renew to keep them live.</li>
        </ul>
      </Section>

      <Section title="How ranking works">
        <p className="max-w-3xl text-sm">Results are ordered by how well they match the search first. Silver listings get a small lift and Gold listings a bigger one (the same however it was bought), never a guaranteed top spot, and paid listings take at most <b>{n("rank.maxPaidSharePct")}%</b> of a results page. New listings get a small lift for {n("rank.freshDays")} days.</p>
      </Section>

      <Section title="AI search allowance">
        <p className="text-sm">Per {n("ai.windowHours")} hours: visitors {n("ai.guestLimit")}, signed-in accounts {n("ai.userLimit")}, agency members {n("ai.agencyLimit")}, agencies with a package {n("ai.premiumLimit")}. Normal typed search is unlimited.</p>
      </Section>

        <p className="mt-10 text-sm opacity-60">Payments are by M-Pesa. Questions? Visit the help centre or write to us from the contact page.</p>
      </Wrap>
      <Reviews />
      <Faq items={hodiiFaqs} />
    </WbPage>
  );
}
