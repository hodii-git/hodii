import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { PropertyGrid, PropertyGridSkeleton } from "@/components/property/property-card";
import { collectionQuery } from "@/lib/feed.functions";
import { absUrl } from "@/lib/site";

/** The full list behind a home page shelf ("Most popular", "Villas to rent in Runda", "Price drops"...). */
export const Route = createFileRoute("/collections/$id")({
  loader: async ({ params, context }) => context.queryClient.ensureQueryData(collectionQuery(params.id, 1)).catch(() => null),
  head: ({ loaderData, params }) => ({
    meta: [
      { title: `${loaderData?.title ?? "Homes"} | Hodii` },
      { name: "description", content: loaderData?.subtitle ? `${loaderData.title}. ${loaderData.subtitle}.` : `${loaderData?.title ?? "Homes"} in Kenya on Hodii.` },
      { property: "og:url", content: absUrl(`/collections/${params.id}`) },
    ],
    links: [{ rel: "canonical", href: absUrl(`/collections/${params.id}`) }],
  }),
  component: Collection,
});

function Page({ id, page }: { id: string; page: number }) {
  const q = useQuery(collectionQuery(id, page));
  if (q.isLoading) return <PropertyGridSkeleton count={8} />;
  return <PropertyGrid items={q.data?.items ?? []} />;
}

function Collection() {
  const { id } = Route.useParams();
  const first = useQuery(collectionQuery(id, 1));
  const [pages, setPages] = useState(1);
  const data = first.data;
  const perPage = data?.pageSize ?? 24;
  const more = !!data && data.total > pages * perPage && pages < 20;
  return (
    <main id="main" className="mx-auto w-full max-w-[96rem] px-4 pb-24 pt-32 md:px-8 lg:pt-40">
      <Link to="/" className="mb-4 inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground"><ChevronLeft className="size-4" aria-hidden />Home</Link>
      {!first.isLoading && !data ? (
        <div className="rounded-3xl border border-border p-8 text-center"><h1 className="text-2xl font-extrabold">That list is not available</h1><p className="mt-2 text-muted-foreground">Shelves change as new homes are listed. Head back to the home page to see what is on now.</p></div>
      ) : (
        <>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{data?.title ?? " "}</h1>
          {data?.subtitle && <p className="mt-1 text-muted-foreground">{data.subtitle}</p>}
          <div className="mt-6 space-y-6">
            {Array.from({ length: pages }, (_, i) => <Page key={i} id={id} page={i + 1} />)}
          </div>
          {more && <div className="mt-8 flex justify-center"><button type="button" onClick={() => setPages((p) => p + 1)} className="rounded-full border border-border bg-card px-6 py-2.5 font-semibold shadow-sm transition hover:-translate-y-0.5">Show more</button></div>}
        </>
      )}
    </main>
  );
}
