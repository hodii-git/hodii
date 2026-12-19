/**
 * Listing history: what changed, worked out from two copies of a listing.
 *
 * Pure and shared, so it can be tested without a database. The server side (`listing-history.server.ts`) reads the
 * listing before and after a write, hands both here, and stores the result in the append-only `listingChanges` log.
 *
 * Every field is tracked except the ones listed in IGNORED, which are derived, counters or bookkeeping. A new field
 * added to the listing is therefore tracked automatically, so a write path can never forget it.
 */

export type ChangeActor = {
  /** member: someone in the agency. staff: Hodii staff. import: the importer or scraper. system: something the site did by itself (a payment, an expiry, a package). */
  kind: "member" | "staff" | "import" | "system";
  userId?: string | null;
  /** Staff name or other display label, when there is no user id. */
  label?: string | null;
};

export type ChangeKind = "created" | "updated" | "price" | "status" | "confirmed" | "outcome" | "promotion" | "deleted" | "baseline";

export type FieldChange = { field: string; from: unknown; to: unknown };

/** Top-level fields and dotted paths that are not history: derived values, running counters and bookkeeping. */
const IGNORED = new Set(["_id", "stats", "updatedAt", "createdAt", "slug", "referenceCode", "priceHistory", "price.amountKes", "searchText"]);
const isIgnored = (path: string) => IGNORED.has(path) || IGNORED.has(path.split(".")[0] ?? "");

/** Text longer than this is stored as a length and a fingerprint, not copied into the log. */
const LONG_TEXT = 160;

/** A short, stable fingerprint (FNV-1a, 32 bit). It only has to tell two texts or lists apart, not be secret. */
export function fingerprint(value: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date) && Object.getPrototypeOf(v) === Object.prototype;

/** JSON with sorted keys, so two equal values always give the same text. */
export function stableStringify(v: unknown): string {
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (isPlainObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(",")}}`;
  if (v === undefined) return "null";
  return JSON.stringify(v);
}

/** What one value looks like in the log: small, and never the full text of a description or the full list of photos. */
function summarise(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") return v.length > LONG_TEXT ? { length: v.length, fingerprint: fingerprint(v) } : v;
  if (Array.isArray(v)) {
    if (v.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x))) return [...v].sort();
    return { count: v.length, fingerprint: fingerprint(stableStringify(v)) };
  }
  return v;
}

/** The tracked state of a listing as flat dotted paths: `price.amount`, `details.bedrooms`, `location.areaSlug`, `features` and so on. */
export function flattenListing(doc: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!doc) return out;
  const walk = (value: unknown, path: string, depth: number) => {
    if (isIgnored(path)) return;
    if (isPlainObject(value) && depth < 3) {
      const keys = Object.keys(value);
      if (keys.length === 0) { out[path] = null; return; }
      for (const k of keys) walk(value[k], `${path}.${k}`, depth + 1);
      return;
    }
    out[path] = summarise(value);
  };
  for (const k of Object.keys(doc)) walk(doc[k], k, 0);
  return out;
}

/** Field by field: what is different between two copies of a listing. `before` null means a new listing. */
export function diffListing(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined): FieldChange[] {
  const a = flattenListing(before);
  const b = flattenListing(after);
  const changes: FieldChange[] = [];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const k of keys) {
    const from = k in a ? a[k] : null;
    const to = k in b ? b[k] : null;
    if (stableStringify(from) !== stableStringify(to)) changes.push({ field: k, from, to });
  }
  return changes;
}

const STATUS_FIELDS = new Set(["status", "closedReason", "frozen", "expiresAt", "publishedAt", "moderation", "verified"]);
const CONFIRM_FIELDS = new Set(["lastConfirmedAt"]);
const PROMO_FIELDS = new Set(["promotion"]);
const top = (field: string) => field.split(".")[0] ?? field;

/** A plain label for the kind of change, from which fields moved. A closing with a reason is an outcome. */
export function classifyChange(changes: readonly FieldChange[]): ChangeKind {
  if (changes.length === 0) return "updated";
  const fields = changes.map((c) => c.field);
  if (changes.every((c) => CONFIRM_FIELDS.has(top(c.field)))) return "confirmed";
  const closing = changes.find((c) => c.field === "status" && c.to === "closed");
  if (closing && changes.some((c) => c.field === "closedReason" && c.to)) return "outcome";
  if (changes.every((c) => fields.includes(c.field) && (c.field === "price.amount" || c.field === "price.currency" || c.field === "price.period"))) return "price";
  if (changes.every((c) => STATUS_FIELDS.has(top(c.field)) || CONFIRM_FIELDS.has(top(c.field)))) return "status";
  if (changes.every((c) => PROMO_FIELDS.has(top(c.field)))) return "promotion";
  return "updated";
}

/** Top-level fields that an update touches, to read only those before and after a bulk write. */
export function touchedFields(update: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const [op, body] of Object.entries(update)) {
    if (!op.startsWith("$") || !isPlainObject(body)) continue;
    if (op === "$inc") continue;
    for (const key of Object.keys(body)) out.add(key.split(".")[0] ?? key);
  }
  return [...out];
}

/** The price history of a listing as log entries: each earlier price, the date it was replaced, and what replaced it. */
export function priceEntriesFromHistory(
  history: readonly { amount: number; changedAt: Date | string }[] | undefined,
  currentAmount: number | null,
): { at: Date; from: number; to: number | null }[] {
  const rows = [...(history ?? [])].map((h) => ({ amount: h.amount, at: new Date(h.changedAt) })).sort((x, y) => x.at.getTime() - y.at.getTime());
  return rows.map((r, i) => ({ at: r.at, from: r.amount, to: i + 1 < rows.length ? (rows[i + 1] as { amount: number }).amount : currentAmount }));
}
