import { compactCount } from "@/lib/format-count";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Stars } from "@/components/agency/stars";
import { AreaBanner, AreaList, Chat, RatingBars, ReviewForm, Reviews } from "@/components/neighbourhood/parts";
import { ShareButton } from "@/components/share-button";
import { NotFoundPage } from "@/components/states";
import { makeKey } from "@/lib/neighbourhood";
import { neighbourhoodQuery } from "@/lib/neighbourhoods.functions";
import { absUrl } from "@/lib/site";

type Search = { tab?: "reviews" | "chat" | undefined };
export const Route = createFileRoute("/neighbourhoods/$county/$area")({
  validateSearch: (s): Search => ({ ...(s["tab"] === "chat" || s["tab"] === "reviews" ? { tab: s["tab"] } : {}) }),
  loader: async ({ params, context }) => { const d = await context.queryClient.ensureQueryData(neighbourhoodQuery(makeKey(params.county, params.area))); if (!d) throw notFound(); return d; },
  head: ({ loaderData: d, params }) => {
    const title = d ? `${d.area.name}, ${d.area.county}: ratings, reviews and chat — Hodii` : "Neighbourhood — Hodii";
    const s = d?.area.summary;
    return { meta: [{ title }, { name: "description", content: d ? `${d.area.name} in ${d.area.county}${s?.overall ? `, rated ${s.overall.toFixed(1)}/5 by ${s.count} ${s.count === 1 ? "person" : "people"}` : ""}. Security, amenities, transport and what residents say.` : "" }], links: [{ rel: "canonical", href: absUrl(`/neighbourhoods/${params.county}/${params.area}`) }] };
  },
  notFoundComponent: NotFoundPage,
  component: Page,
});

function Page() {
  const { county, area } = Route.useParams();
  const key = makeKey(county, area);
  const { data: d } = useQuery({ ...neighbourhoodQuery(key), initialData: Route.useLoaderData() });
  if (!d) return null;
  const a = d.area, s = a.summary, path = `/neighbourhoods/${county}/${area}`;
  return (
    <main className="mx-auto max-w-[82rem] px-4 pt-36 pb-24">
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted-foreground"><Link to="/neighbourhoods" className="hover:underline">Neighbourhoods</Link> / <span>{a.name}</span></nav>
      <header className="overflow-hidden rounded-3xl bg-card shadow-[var(--lift-shadow)]">
        <AreaBanner images={d.images} />
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold md:text-3xl">{a.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{a.county}</span>
              {s.overall ? <span className="inline-flex items-center gap-2"><Stars value={s.overall} /><span className="font-bold text-foreground">{s.overall.toFixed(1)}</span><span>({s.count})</span></span> : <span>No ratings yet</span>}
              <span>{compactCount(a.listings)} {a.listings === 1 ? "listing" : "listings"}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ShareButton title={`${a.name}, ${a.county}`} />
            <Link to="/neighbourhoods/compare" search={{ a: key }} className="inline-flex h-10 items-center rounded-full border border-input bg-background px-5 text-sm font-bold">Compare</Link>
            <Link to="/" search={{ county: a.countyCode ? String(a.countyCode) : undefined, area: a.areaSlug } as never} className="cta inline-flex h-10 items-center rounded-full px-5 text-sm font-bold">See {a.listings} {a.listings === 1 ? "listing" : "listings"}</Link>
          </div>
        </div>
      </header>

      <div className="mt-6 grid items-stretch gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="relative"><AreaList current={key} /></div>
        <Chat areaKey={key} path={`${path}#chat`} name={a.name} />
      </div>

      <section aria-label="Ratings" className="mt-6 grid gap-6 rounded-3xl bg-card p-6 shadow-[var(--lift-shadow)] md:grid-cols-[14rem_1fr]">
        <div>
          <h2 className="text-lg font-extrabold">Ratings</h2>
          {s.overall ? <><p className="mt-2 text-5xl font-extrabold tabular-nums">{s.overall.toFixed(1)}</p><Stars value={s.overall} size={18} /><p className="mt-1 text-sm text-muted-foreground">{s.count} {s.count === 1 ? "review" : "reviews"}</p></> : <p className="mt-2 text-muted-foreground">No ratings yet. Be the first.</p>}
          <dl className="mt-4 space-y-1 text-sm">
            {d.averages.rent && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Average rent</dt><dd className="font-bold">KES {d.averages.rent.toLocaleString("en-KE")}</dd></div>}
            {d.averages.sale && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Average sale</dt><dd className="font-bold">KES {d.averages.sale.toLocaleString("en-KE")}</dd></div>}
          </dl>
        </div>
        <RatingBars s={s} />
      </section>
      <div className="mt-6 grid gap-6"><ReviewForm areaKey={key} path={path} /><Reviews areaKey={key} /></div>
    </main>
  );
}
