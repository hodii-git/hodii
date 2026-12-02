/**
 * One place that says how each admin list can be ordered. The dropdown shows `label`; the server turns `value`
 * into a database sort, so nothing typed by a visitor is ever used as a field name.
 */
export type SortOpt = { value: string; label: string; /** Database sort. A field starting with "$" is computed by the query, not stored. */ by: Record<string, 1 | -1> };

export const LISTING_SORTS = [
  { value: "updated", label: "Recently updated", by: { updatedAt: -1 } },
  { value: "latest", label: "Latest", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest", by: { createdAt: 1 } },
  { value: "price_high", label: "Highest price", by: { "price.amount": -1 } },
  { value: "price_low", label: "Lowest price", by: { "price.amount": 1 } },
  { value: "enquiries_high", label: "Most enquiries", by: { "stats.enquiries": -1 } },
  { value: "enquiries_low", label: "Fewest enquiries", by: { "stats.enquiries": 1 } },
  { value: "phone_high", label: "Most phone checks", by: { "stats.phoneReveals": -1 } },
  { value: "phone_low", label: "Fewest phone checks", by: { "stats.phoneReveals": 1 } },
  { value: "whatsapp_high", label: "Most WhatsApp clicks", by: { "stats.whatsappClicks": -1 } },
  { value: "views_high", label: "Most views", by: { "stats.views": -1 } },
  { value: "views_low", label: "Fewest views", by: { "stats.views": 1 } },
  { value: "saves_high", label: "Most saves", by: { "stats.saves": -1 } },
  { value: "comments_high", label: "Most comments", by: { $comments: -1 } },
  { value: "comments_low", label: "Fewest comments", by: { $comments: 1 } },
  { value: "expiring", label: "Expiring soonest", by: { expiresAt: 1 } },
  { value: "title_az", label: "Title A to Z", by: { title: 1 } },
  { value: "title_za", label: "Title Z to A", by: { title: -1 } },
] as const satisfies readonly SortOpt[];

export const AGENCY_SORTS = [
  { value: "latest", label: "Latest agency", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest agency", by: { createdAt: 1 } },
  { value: "name_az", label: "Name A to Z", by: { name: 1 } },
  { value: "name_za", label: "Name Z to A", by: { name: -1 } },
  { value: "listings_high", label: "Most live listings", by: { $liveListings: -1 } },
  { value: "listings_low", label: "Fewest live listings", by: { $liveListings: 1 } },
  { value: "enquiries_high", label: "Most enquiries", by: { $enquiries: -1 } },
  { value: "enquiries_low", label: "Fewest enquiries", by: { $enquiries: 1 } },
] as const satisfies readonly SortOpt[];

export const USER_SORTS = [
  { value: "latest", label: "Newest accounts", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest accounts", by: { createdAt: 1 } },
  { value: "name_az", label: "Name A to Z", by: { username: 1 } },
  { value: "name_za", label: "Name Z to A", by: { username: -1 } },
  { value: "seen_recent", label: "Signed in most recently", by: { lastSignInAt: -1 } },
  { value: "seen_old", label: "Signed in longest ago", by: { lastSignInAt: 1 } },
] as const satisfies readonly SortOpt[];

export const COMMENT_SORTS = [
  { value: "latest", label: "Latest", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest", by: { createdAt: 1 } },
] as const satisfies readonly SortOpt[];

export const PAYMENT_SORTS = [
  { value: "latest", label: "Latest", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest", by: { createdAt: 1 } },
  { value: "amount_high", label: "Highest amount", by: { amountKes: -1 } },
  { value: "amount_low", label: "Lowest amount", by: { amountKes: 1 } },
] as const satisfies readonly SortOpt[];

export const REVIEW_SORTS = [
  { value: "latest", label: "Latest", by: { createdAt: -1 } },
  { value: "oldest", label: "Oldest", by: { createdAt: 1 } },
  { value: "rating_high", label: "Highest rating", by: { rating: -1 } },
  { value: "rating_low", label: "Lowest rating", by: { rating: 1 } },
  { value: "reports_high", label: "Most reports", by: { $reports: -1 } },
] as const satisfies readonly SortOpt[];

/** The values of a list, in the shape zod's enum wants. */
export const sortValues = <T extends readonly SortOpt[]>(list: T) => list.map((o) => o.value) as unknown as [T[number]["value"], ...T[number]["value"][]];

/** The stored-field part of a sort (computed "$" fields are dropped), with `_id` as the tie-breaker so paging never repeats or skips a row. */
export function storedSort(list: readonly SortOpt[], value: string, fallback: string): Record<string, 1 | -1> {
  const o = list.find((x) => x.value === value) ?? list.find((x) => x.value === fallback)!;
  const out: Record<string, 1 | -1> = {};
  for (const [k, v] of Object.entries(o.by)) if (!k.startsWith("$")) out[k] = v;
  out["_id"] = 1;
  return out;
}

/** The computed field a sort needs, if any ("$comments" -> "comments"), and which way. */
export function computedSort(list: readonly SortOpt[], value: string): { field: string; dir: 1 | -1 } | null {
  const o = list.find((x) => x.value === value);
  const e = o ? Object.entries(o.by).find(([k]) => k.startsWith("$")) : undefined;
  return e ? { field: e[0].slice(1), dir: e[1] } : null;
}
