import { describe, expect, it, vi } from "vitest";
import { classifyChange, diffListing, fingerprint, flattenListing, priceEntriesFromHistory, stableStringify, touchedFields } from "@/lib/listing-history";
import { memberActor, recordChange, trackedDeleteOne, trackedInsertOne, trackedUpdateMany, trackedUpdateOne } from "@/lib/listing-history.server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- a loose in-memory document for the fake database

const listing = (over: Doc = {}): Doc => ({
  _id: "p1", agencyId: "a1", status: "published", closedReason: null, title: "2 bedroom in Kilimani", description: "x".repeat(300),
  price: { amount: 85000, currency: "KES", amountKes: 85000, period: "month" },
  priceHistory: [], features: ["parking", "balcony"], images: [{ url: "https://a/1.jpg" }, { url: "https://a/2.jpg" }],
  location: { countyCode: 47, areaSlug: "kilimani", point: { type: "Point", coordinates: [36.78, -1.29] } },
  details: { bedrooms: 2, bathrooms: 2 }, promotion: { tier: "none", until: null }, stats: { views: 10, saves: 1, enquiries: 0, phoneReveals: 0, whatsappClicks: 0, shares: 0 },
  updatedAt: new Date("2026-01-01"), createdAt: new Date("2025-12-01"), lastConfirmedAt: new Date("2026-01-01"), expiresAt: new Date("2026-04-01"), ...over,
});

describe("what counts as a change", () => {
  it("ignores counters, derived values and bookkeeping", () => {
    const before = listing();
    const after = listing({ stats: { views: 99, saves: 9, enquiries: 3, phoneReveals: 1, whatsappClicks: 1, shares: 1 }, updatedAt: new Date(), price: { ...(before["price"] as object), amountKes: 1 } });
    expect(diffListing(before, after)).toEqual([]);
  });
  it("sees a price change as price.amount from one number to the next", () => {
    const changes = diffListing(listing(), listing({ price: { amount: 80000, currency: "KES", amountKes: 80000, period: "month" } }));
    expect(changes).toEqual([{ field: "price.amount", from: 85000, to: 80000 }]);
    expect(classifyChange(changes)).toBe("price");
  });
  it("reaches into nested fields such as the area and bedrooms", () => {
    const changes = diffListing(listing(), listing({ location: { countyCode: 47, areaSlug: "lavington", point: { type: "Point", coordinates: [36.78, -1.29] } }, details: { bedrooms: 3, bathrooms: 2 } }));
    expect(changes.map((c) => c.field)).toEqual(["details.bedrooms", "location.areaSlug"]);
  });
  it("does not care about the order of features, but notices one added", () => {
    expect(diffListing(listing(), listing({ features: ["balcony", "parking"] }))).toEqual([]);
    const added = diffListing(listing(), listing({ features: ["parking", "balcony", "pool"] }));
    expect(added[0]).toMatchObject({ field: "features", to: ["balcony", "parking", "pool"] });
  });
  it("keeps long text as a length and fingerprint, never the text itself", () => {
    const [c] = diffListing(listing(), listing({ description: "y".repeat(310) }));
    expect(c).toMatchObject({ field: "description", from: { length: 300, fingerprint: fingerprint("x".repeat(300)) }, to: { length: 310 } });
    expect(JSON.stringify(c)).not.toContain("xxxxxxxx");
  });
  it("records photos as a count and fingerprint, so reordering is a change too", () => {
    const [added] = diffListing(listing(), listing({ images: [...listing()["images"], { url: "https://a/3.jpg" }] }));
    expect(added).toMatchObject({ field: "images", from: { count: 2 }, to: { count: 3 } });
    const [reordered] = diffListing(listing(), listing({ images: [...listing()["images"]].reverse() }));
    expect(reordered).toMatchObject({ field: "images", from: { count: 2 }, to: { count: 2 } });
    expect((reordered as { from: { fingerprint: string }; to: { fingerprint: string } }).from.fingerprint).not.toBe((reordered as { to: { fingerprint: string } }).to.fingerprint);
  });
  it("treats a new listing as everything changing from nothing", () => {
    const changes = diffListing(null, listing());
    expect(changes.find((c) => c.field === "price.amount")).toEqual({ field: "price.amount", from: null, to: 85000 });
    expect(changes.some((c) => c.field.startsWith("stats"))).toBe(false);
  });
  it("labels the kind of change", () => {
    expect(classifyChange(diffListing(listing(), listing({ lastConfirmedAt: new Date("2026-02-01") })))).toBe("confirmed");
    expect(classifyChange(diffListing(listing(), listing({ status: "closed", closedReason: "let" })))).toBe("outcome");
    expect(classifyChange(diffListing(listing(), listing({ status: "paused" })))).toBe("status");
    expect(classifyChange(diffListing(listing(), listing({ promotion: { tier: "boost", until: new Date("2026-03-01") } })))).toBe("promotion");
    expect(classifyChange(diffListing(listing(), listing({ title: "New title", status: "paused" })))).toBe("updated");
  });
  it("has one stable text for equal values, whatever the key order", () => {
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stableStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
  });
  it("lists the top-level fields an update touches, leaving counters out", () => {
    expect(touchedFields({ $set: { "price.amount": 1, status: "paused" }, $unset: { frozen: "" }, $inc: { "stats.views": 1 } }).sort()).toEqual(["frozen", "price", "status"]);
  });
  it("turns the remembered price history into dated entries", () => {
    const rows = priceEntriesFromHistory([{ amount: 90000, changedAt: new Date("2026-01-10") }, { amount: 88000, changedAt: new Date("2026-02-10") }], 85000);
    expect(rows).toEqual([{ at: new Date("2026-01-10"), from: 90000, to: 88000 }, { at: new Date("2026-02-10"), from: 88000, to: 85000 }]);
  });
});

/* ───────────── a small in-memory database, enough for the recorder ───────────── */
const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
const get = (d: Doc, path: string) => path.split(".").reduce<any>((x, k) => x?.[k], d); // eslint-disable-line @typescript-eslint/no-explicit-any
function put(d: Doc, path: string, value: unknown) {
  const parts = path.split(".");
  let cur = d;
  for (const k of parts.slice(0, -1)) cur = (cur[k] ??= {});
  cur[parts[parts.length - 1] as string] = value;
}
const matches = (d: Doc, q: Doc) => Object.entries(q).every(([k, v]) => (v && typeof v === "object" && "$in" in (v as object) ? (v as { $in: unknown[] }).$in.includes(get(d, k)) : get(d, k) === v));
function memoryDb(seed: Doc[] = []) {
  const store: Record<string, Doc[]> = { properties: seed.map(clone), listingChanges: [] };
  const control = { failLogWrites: false };
  const col = (name: string) => {
    const rows = () => (store[name] ??= []);
    const project = (d: Doc, p?: Doc) => (p ? Object.fromEntries(Object.entries(d).filter(([k]) => k === "_id" || p[k])) : d);
    const apply = (d: Doc, u: Doc) => {
      for (const [k, v] of Object.entries((u["$set"] as Doc) ?? {})) put(d, k, clone(v));
      for (const k of Object.keys((u["$unset"] as Doc) ?? {})) put(d, k, undefined);
    };
    return {
      findOne: async (q: Doc, o?: { projection?: Doc }) => { const d = rows().find((x) => matches(x, q)); return d ? clone(project(d, o?.projection)) : null; },
      find: (q: Doc, o?: { projection?: Doc }) => { const hit = rows().filter((x) => matches(x, q)); const chain = { sort: () => chain, limit: () => chain, toArray: async () => hit.map((d) => clone(project(d, o?.projection))) }; return chain; },
      updateOne: async (q: Doc, u: Doc) => { const d = rows().find((x) => matches(x, q)); if (!d) return { matchedCount: 0, modifiedCount: 0 }; const was = stableStringify(d); apply(d, u); return { matchedCount: 1, modifiedCount: stableStringify(d) === was ? 0 : 1 }; },
      updateMany: async (q: Doc, u: Doc) => { let n = 0; for (const d of rows().filter((x) => matches(x, q))) { const was = stableStringify(d); apply(d, u); if (stableStringify(d) !== was) n++; } return { matchedCount: n, modifiedCount: n }; },
      createIndex: async () => "index",
      insertOne: async (d: Doc) => { rows().push(clone(d)); return { acknowledged: true, insertedId: d["_id"] }; },
      insertMany: async (ds: Doc[]) => { if (name === "listingChanges" && control.failLogWrites) throw new Error("log is down"); rows().push(...ds.map(clone)); return { insertedCount: ds.length }; },
      deleteOne: async (q: Doc) => { const i = rows().findIndex((x) => matches(x, q)); if (i >= 0) rows().splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; },
    };
  };
  return { db: { collection: col } as never, store, control };
}
const ctx = { actor: memberActor({ userId: "u1" }), source: "editor" };

describe("recording changes", () => {
  it("starts a listing's history with a baseline, including the prices it already remembered", async () => {
    const { db, store } = memoryDb([listing({ priceHistory: [{ amount: 95000, changedAt: new Date("2026-01-05") }] })]);
    await trackedUpdateOne(db, { _id: "p1" }, { $set: { "price.amount": 80000 } }, ctx);
    const log = store["listingChanges"] as Doc[];
    expect(log.map((r) => r["kind"])).toEqual(["price", "baseline", "price"]);
    expect(log[0]).toMatchObject({ baseline: true, at: new Date("2026-01-05"), changes: [{ field: "price.amount", from: 95000, to: 85000 }] });
    expect(log[2]).toMatchObject({ propertyId: "p1", agencyId: "a1", actor: { kind: "member", userId: "u1" }, source: "editor", changes: [{ field: "price.amount", from: 85000, to: 80000 }] });
    expect(log[2]).not.toHaveProperty("baseline");
  });
  it("does not repeat the baseline on later changes", async () => {
    const { db, store } = memoryDb([listing()]);
    await trackedUpdateOne(db, { _id: "p1" }, { $set: { status: "paused" } }, ctx);
    await trackedUpdateOne(db, { _id: "p1" }, { $set: { status: "published" } }, ctx);
    expect((store["listingChanges"] as Doc[]).map((r) => r["kind"])).toEqual(["baseline", "status", "status"]);
  });
  it("writes nothing for an update that changes nothing", async () => {
    const { db, store } = memoryDb([listing()]);
    await trackedUpdateOne(db, { _id: "p1" }, { $set: { status: "published" } }, ctx);
    expect(store["listingChanges"]).toEqual([]);
  });
  it("never lets a failed log write stop the listing from saving", async () => {
    const { db, store, control } = memoryDb([listing()]);
    control.failLogWrites = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await trackedUpdateOne(db, { _id: "p1" }, { $set: { status: "paused" } }, ctx);
    expect(result.modifiedCount).toBe(1);
    expect((store["properties"] as Doc[])[0]?.["status"]).toBe("paused");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it("uses the listing the caller already holds, without reading it again", async () => {
    const held = listing();
    const { db, store } = memoryDb([held]);
    await trackedUpdateOne(db, { _id: "p1" }, { $set: { "details.bedrooms": 3 } }, ctx, { before: held });
    expect((store["listingChanges"] as Doc[]).at(-1)).toMatchObject({ changes: [{ field: "details.bedrooms", from: 2, to: 3 }] });
  });
  it("records a bulk change per listing, with only the fields it touched", async () => {
    const { db, store } = memoryDb([listing({ _id: "p1" }), listing({ _id: "p2", status: "paused" }), listing({ _id: "p3", agencyId: "other" })]);
    await trackedUpdateMany(db, { agencyId: "a1" }, { $set: { status: "paused", "promotion.tier": "none" } }, { actor: { kind: "staff", userId: "s1" }, source: "moderation" });
    const log = store["listingChanges"] as Doc[];
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ propertyId: "p1", kind: "status", actor: { kind: "staff", userId: "s1" }, changes: [{ field: "status", from: "published", to: "paused" }] });
  });
  it("records a new listing and a deleted one", async () => {
    const { db, store } = memoryDb();
    await trackedInsertOne(db, listing({ _id: "p9" }), ctx);
    await trackedDeleteOne(db, { _id: "p9" }, ctx);
    const log = store["listingChanges"] as Doc[];
    expect(log.map((r) => r["kind"])).toEqual(["created", "deleted"]);
    expect(log[1]?.["changes"]).toContainEqual({ field: "title", from: "2 bedroom in Kilimani", to: null });
    expect((store["properties"] as Doc[])).toHaveLength(0);
  });
  it("can record a before and after pair directly", async () => {
    const { db, store } = memoryDb();
    await recordChange(db, listing(), listing({ price: { amount: 70000, currency: "KES", amountKes: 70000, period: "month" } }), { actor: { kind: "import" }, source: "import" });
    expect((store["listingChanges"] as Doc[]).at(-1)).toMatchObject({ kind: "price", actor: { kind: "import", userId: null } });
  });
  it("flattens a listing to dotted paths without the ignored fields", () => {
    const flat = flattenListing(listing());
    expect(Object.keys(flat)).toContain("location.areaSlug");
    expect(Object.keys(flat)).not.toContain("stats.views");
    expect(Object.keys(flat)).not.toContain("price.amountKes");
  });
});
