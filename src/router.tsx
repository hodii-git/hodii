import { QueryClient, dehydrate, hydrate, type DehydratedState } from "@tanstack/react-query";
import { createRouter, stringifySearchWith } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { PageSkeleton } from "./components/states";

export const getRouter = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false, retry: 1 } } });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Plain addresses: ?beds=2, not ?beds="2". The default writer wraps any text that looks like a number in quotes (to tell it from a real number),
    // which made every search with a number in it redirect to a quoted, duplicate address.
    stringifySearch: stringifySearchWith((v) => JSON.stringify(v)),
    defaultPreloadStaleTime: 0,
    // Start loading a page as soon as a link is hovered or touched.
    defaultPreload: "intent",
    defaultPendingComponent: PageSkeleton,
    defaultPendingMs: 150,
    // Send what the server already fetched (the first page of results, the signed-in user, ...) to the browser, so the browser's first
    // render is the same as the server's HTML. Without this the browser started empty (a loading skeleton) while the server had drawn
    // real content, React saw the difference, threw the page away and rebuilt it (a flicker), and sometimes that rebuild ended on the
    // "This page didn't load" screen.
    // (Typed as a string only to satisfy the router's serialisable-data check; it is the query cache's own plain data.)
    dehydrate: () => ({ queryClientState: dehydrate(queryClient) as unknown as string }),
    hydrate: (dehydrated) => { const state = dehydrated?.queryClientState as unknown as DehydratedState | undefined; if (state) hydrate(queryClient, state); },
  });

  return router;
};
