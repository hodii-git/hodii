import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { FeedBatch, RecentSearch } from "@/lib/feed/types";

const feed = () => import("./feed/home-feed.server");
const db = () => import("./community.server");
const auth = () => import("./auth.server");
const cdn = async (s: number, swr: number) => (await import("./cdn-cache.server")).cachePublic(s, swr);

const recentSchema = z.object({
  listingType: z.string().max(20).optional(), propertyTypes: z.array(z.string().max(40)).max(4).optional(), countyCodes: z.array(z.number().int()).max(3).optional(),
  areaSlugs: z.array(z.string().max(80)).max(3).optional(), priceMin: z.number().nonnegative().optional(), priceMax: z.number().nonnegative().optional(),
  bedroomsMin: z.number().int().min(0).max(20).optional(), features: z.array(z.string().max(40)).max(6).optional(), at: z.number(),
});

/** The home page's shelves, a few at a time. Not personal, so it is cached at the edge and shared. */
export const getHomeFeed = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ offset: z.number().int().min(0).max(200).default(0), limit: z.number().int().min(1).max(8).default(6), countyCode: z.number().int().min(1).max(47).optional() }).parse(d))
  .handler(async ({ data }): Promise<FeedBatch & { unavailable?: true }> => {
    await cdn(120, 600);
    try {
      const { withDb } = await db(); const { loadHomeFeed } = await feed();
      return await withDb((d) => loadHomeFeed(d, { offset: data.offset, limit: data.limit, countyCode: data.countyCode ?? null }));
    } catch (e) { console.error("getHomeFeed", e); return { rails: [], next: null, unavailable: true }; }
  });

/** "Recommended for you" and "Pick up where you left off". Personal, so never cached or shared. */
export const getPersonalFeed = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ visitorId: z.string().min(8).max(64).optional(), recent: z.array(recentSchema).max(8).default([]) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const { withDb } = await db(); const { currentUser } = await auth(); const { loadPersonal } = await feed();
      const me = await currentUser().catch(() => null);
      return await withDb((d) => loadPersonal(d, { userId: me?.id ?? null, visitorId: data.visitorId ?? null, recent: data.recent as RecentSearch[] }));
    } catch (e) { console.error("getPersonalFeed", e); return { forYou: null, recent: null }; }
  });

/** The full list behind a shelf's "See all". */
export const getCollection = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().min(1).max(100), page: z.number().int().min(1).max(20).default(1) }).parse(d))
  .handler(async ({ data }) => {
    await cdn(120, 600);
    try {
      const { withDb } = await db(); const { loadCollection } = await feed();
      return await withDb((d) => loadCollection(d, data.id, data.page));
    } catch (e) { console.error("getCollection", e); return null; }
  });

export const homeFeedQuery = (offset: number, limit: number, countyCode?: number) =>
  queryOptions({ queryKey: ["home-feed", offset, limit, countyCode ?? null], queryFn: () => getHomeFeed({ data: { offset, limit, ...(countyCode ? { countyCode } : {}) } }), staleTime: 2 * 60_000 });
export const collectionQuery = (id: string, page: number) =>
  queryOptions({ queryKey: ["collection", id, page], queryFn: () => getCollection({ data: { id, page } }), staleTime: 2 * 60_000 });
