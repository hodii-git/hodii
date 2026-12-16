import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchPage } from "@/components/property/search-page";
import { searchQuery } from "@/lib/properties.functions";
import { absUrl } from "@/lib/site";
import { paramsFromUrl, type SearchUrl } from "@/lib/search-url";
import { searchHeading } from "@/lib/search-title";
import { adoptVisitSeed, visitSeed } from "@/lib/visit-seed";

const KEYS = ["q", "for", "cat", "type", "county", "area", "min", "max", "beds", "baths", "sqmMin", "sqmMax", "features", "furnishing", "cond", "verified", "sort", "page", "lat", "lng", "r", "poly", "view"] as const;

/** The homepage is the search page: filters, results and the map all live here, so nobody leaves it to search. */
export const Route = createFileRoute("/")({
  validateSearch: (s): SearchUrl => Object.fromEntries(KEYS.flatMap((k) => (typeof s[k] === "string" || typeof s[k] === "number" ? [[k, String(s[k])]] : []))),
  loaderDeps: ({ search }) => ({ search }),
  // Every search (filtered, sorted or paged) is a page of its own that Google may index: it has its own address, title and canonical link.
  head: ({ match }: { match: { search?: unknown } }) => {
    const search = (match.search ?? {}) as SearchUrl;
    const qs = new URLSearchParams(Object.entries(search).filter(([, v]) => v !== undefined && v !== "").sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, String(v)])).toString();
    const url = qs ? `${absUrl("/")}?${qs}` : absUrl("/");
    const base = "Hodii — Houses, apartments, land & rentals in Kenya";
    const title = qs ? `${searchHeading(paramsFromUrl(search)).title} | Hodii` : base;
    const description = qs ? `${searchHeading(paramsFromUrl(search)).title}. Listed by verified agencies and owners on Hodii.` : "Find houses, apartments, land and commercial property for sale and to rent across Kenya, listed by verified agencies and owners on Hodii.";
    return {
      meta: [
        { property: "og:url", content: url },
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  loader: ({ deps, context }) => {
    // The first page of results is ready before the page is sent (server) or fetched in the background (browser).
    // Every visit (and refresh) draws its own gentle reshuffle of the default order, so the same listings are not first for everybody.
    // One draw per visit, not per load: filters, paging and Back must not change the order of the same search.
    const seed = visitSeed();
    const q = searchQuery({ ...paramsFromUrl(deps.search), seed });
    // A slow or failed lookup must not take the whole page down: the page draws its own loading and error states.
    if (typeof window === "undefined") return context.queryClient.ensureQueryData(q).then(() => ({ seed }), () => ({ seed }));
    void context.queryClient.prefetchQuery(q);
    return { seed };
  },
  component: HomePage,
});

function HomePage() {
  const navigate = useNavigate({ from: "/" });
  const search = Route.useSearch();
  const { seed } = Route.useLoaderData();
  adoptVisitSeed(seed);
  return <SearchPage seed={seed} search={search} go={(s, o) => void navigate({ to: "/", search: s, ...(o?.resetScroll === false ? { resetScroll: false } : {}) })} />;
}
