import { getRequestHeader } from "@tanstack/react-start/server";
import type { Db } from "mongodb";
import { ensureCollectionIndexes } from "./mongodb/ensure";
import { sha256 } from "./password.server";
import { hasSearchCriteria, searchEventFields, type SearchCriteria } from "./search-events";

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit/i;
const deviceOf = (ua: string) => (/ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : ua ? "desktop" : "unknown");

/** Adds one anonymous search record. Returns false when nothing was kept (a bot, or a visit with nothing asked for). */
export async function recordSearch(db: Db, input: { criteria: SearchCriteria; resultCount: number; visitorId: string }): Promise<boolean> {
  const ua = getRequestHeader("user-agent") ?? "";
  if (BOT.test(ua) || !hasSearchCriteria(input.criteria)) return false;
  await ensureCollectionIndexes(db, ["searchEvents"]);
  await db.collection("searchEvents").insertOne({
    _id: crypto.randomUUID() as never, schemaVersion: 1, occurredAt: new Date(), visitorHash: await sha256(`hodii-visitor:${input.visitorId}`),
    ...searchEventFields(input.criteria, input.resultCount), device: deviceOf(ua),
  });
  return true;
}
