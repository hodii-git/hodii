import { pickCriteria, hasSearchCriteria, type SearchCriteria } from "./search-events";
import { stableStringify } from "./listing-history";
import { visitorId } from "./visitor";
import { recordSearch } from "./properties.functions";

const sent = new Set<string>();

/** Tells the server, once per distinct search in this visit, what was searched for and how many listings answered. Never blocks or shows an error. */
export function trackSearch(params: Record<string, unknown>, resultCount: number) {
  if (typeof window === "undefined") return;
  const criteria = pickCriteria(params) as SearchCriteria;
  if (!hasSearchCriteria(criteria)) return;
  const key = stableStringify({ ...criteria, resultCount });
  if (sent.has(key) || sent.size > 200) return;
  sent.add(key);
  void recordSearch({ data: { visitorId: visitorId(), criteria: criteria as never, resultCount } }).catch(() => undefined);
}
