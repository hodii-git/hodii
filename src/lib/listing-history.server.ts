/**
 * Writes the listing history (see listing-history.ts for what counts as a change).
 *
 * Every place that changes a listing goes through one of the `tracked*` functions here instead of calling the database
 * directly. They read the listing before and after the write and add what changed to the append-only `listingChanges`
 * log. Recording never blocks the write: if the log cannot be written, the listing still saves and the problem is
 * logged for the error alerts.
 */
import type { Db, Document, UpdateFilter, UpdateOptions, UpdateResult, DeleteResult, InsertOneResult } from "mongodb";
import { ensureCollectionIndexes } from "./mongodb/ensure";
import { classifyChange, diffListing, priceEntriesFromHistory, touchedFields, type ChangeActor, type ChangeKind, type FieldChange } from "./listing-history";

export type ChangeContext = { actor: ChangeActor; source: string };

const LOG = "listingChanges";
const PROPERTIES = "properties";
/** A bulk write touching more listings than this is still applied, but its changes are not logged one by one. */
const MAX_MANY = 20_000;

export const memberActor = (m: { userId: string }): ChangeActor => ({ kind: "member", userId: m.userId });
export const staffActor = (admin: { id?: string | null } | null | undefined, label?: string | null): ChangeActor => ({ kind: "staff", userId: admin?.id ?? null, label: label ?? null });
export const systemActor = (label?: string): ChangeActor => ({ kind: "system", userId: null, label: label ?? null });

type LogRow = {
  _id: string; schemaVersion: 1; propertyId: unknown; agencyId: unknown; at: Date; kind: ChangeKind;
  actor: { kind: ChangeActor["kind"]; userId: string | null; label: string | null }; source: string; baseline?: true; changes: FieldChange[];
};

function row(property: Document, kind: ChangeKind, changes: FieldChange[], ctx: ChangeContext, at: Date, baseline = false): LogRow {
  return {
    _id: crypto.randomUUID(), schemaVersion: 1, propertyId: property["_id"], agencyId: property["agencyId"], at, kind,
    actor: { kind: ctx.actor.kind, userId: ctx.actor.userId ?? null, label: ctx.actor.label ?? null }, source: ctx.source,
    ...(baseline ? { baseline: true as const } : {}), changes,
  };
}

/** The state a listing was in when history began for it, plus every earlier price it already remembered. */
export function baselineRows(before: Document, at: Date): LogRow[] {
  const ctx: ChangeContext = { actor: systemActor("baseline"), source: "baseline" };
  const price = before["price"] as { amount?: number } | null | undefined;
  const rows: LogRow[] = priceEntriesFromHistory(before["priceHistory"] as { amount: number; changedAt: Date }[] | undefined, price?.amount ?? null)
    .map((e) => row(before, "price", [{ field: "price.amount", from: e.from, to: e.to }], ctx, e.at, true));
  rows.push(row(before, "baseline", diffListing(null, before), ctx, at, true));
  return rows;
}

async function insertRows(db: Db, rows: LogRow[]) {
  await ensureCollectionIndexes(db, [LOG]);
  for (let i = 0; i < rows.length; i += 500) await db.collection(LOG).insertMany(rows.slice(i, i + 500) as never, { ordered: true });
}

/** Adds the difference between two copies of a listing to the log. `before` null is a new listing; `after` null is a deleted one. */
export async function recordChange(db: Db, before: Document | null, after: Document | null, ctx: ChangeContext, opts: { at?: Date; knownIds?: Set<unknown> } = {}): Promise<void> {
  try {
    const at = opts.at ?? new Date();
    const rows: LogRow[] = [];
    if (before) {
      const known = opts.knownIds ? opts.knownIds.has(before["_id"]) : await db.collection(LOG).findOne({ propertyId: before["_id"] } as never, { projection: { _id: 1 } });
      if (!known) rows.push(...baselineRows(before, new Date(at.getTime() - 1)));
    }
    if (!before && after) rows.push(row(after, "created", diffListing(null, after), ctx, at));
    else if (before && !after) {
      const price = before["price"] as { amount?: number } | null | undefined;
      rows.push(row(before, "deleted", [{ field: "status", from: before["status"] ?? null, to: null }, { field: "title", from: before["title"] ?? null, to: null }, { field: "price.amount", from: price?.amount ?? null, to: null }], ctx, at));
    } else if (before && after) {
      const changes = diffListing(before, after);
      if (changes.length) rows.push(row(after, classifyChange(changes), changes, ctx, at));
    }
    if (rows.length) await insertRows(db, rows);
  } catch (e) {
    console.error("[listing-history] could not record a change", e);
  }
}

/** updateOne that also records what changed. Pass `before` when the caller already holds the full listing. */
export async function trackedUpdateOne(
  db: Db, filter: Document, update: UpdateFilter<Document>, ctx: ChangeContext, opts: { before?: Document | null; options?: UpdateOptions } = {},
): Promise<UpdateResult<Document>> {
  const col = db.collection(PROPERTIES);
  let before: Document | null = null;
  try { before = opts.before !== undefined ? opts.before : await col.findOne(filter as never); } catch (e) { console.error("[listing-history] could not read before a change", e); }
  const result = await col.updateOne(filter as never, update, opts.options ?? {});
  if (before && (result?.modifiedCount ?? 0) > 0) {
    try { await recordChange(db, before, await col.findOne({ _id: before["_id"] } as never), ctx); } catch (e) { console.error("[listing-history] could not read after a change", e); }
  } else if (!before && result?.upsertedId != null) {
    // An upsert that created the listing.
    try { await recordChange(db, null, await col.findOne({ _id: result.upsertedId } as never), ctx); } catch (e) { console.error("[listing-history] could not read after an upsert", e); }
  }
  return result;
}

/** updateMany that also records what changed on each listing. Only the fields the update touches are read, so large bulk actions stay cheap. */
export async function trackedUpdateMany(db: Db, filter: Document, update: UpdateFilter<Document>, ctx: ChangeContext): Promise<UpdateResult<Document>> {
  const col = db.collection(PROPERTIES);
  const fields = touchedFields(update as Record<string, unknown>);
  const projection: Record<string, 1> = { agencyId: 1 };
  for (const f of fields) projection[f] = 1;
  let befores: Document[] = [];
  try { befores = await col.find(filter as never, { projection }).limit(MAX_MANY + 1).toArray(); } catch (e) { console.error("[listing-history] could not read before a bulk change", e); }
  const result = await col.updateMany(filter as never, update);
  if (befores.length > MAX_MANY) {
    console.error(`[listing-history] a bulk change touched more than ${MAX_MANY} listings; its changes were not logged one by one`);
  } else if (befores.length > 0 && (result?.modifiedCount ?? 0) > 0) {
    try {
      const ids = befores.map((b) => b["_id"]);
      const afters = new Map<unknown, Document>();
      for (let i = 0; i < ids.length; i += 1000) for (const a of await col.find({ _id: { $in: ids.slice(i, i + 1000) } } as never, { projection }).toArray()) afters.set(a["_id"], a);
      const at = new Date();
      const rows: LogRow[] = [];
      for (const b of befores) {
        const a = afters.get(b["_id"]);
        if (!a) continue;
        const changes = diffListing(b, a);
        if (changes.length) rows.push(row(a, classifyChange(changes), changes, ctx, at));
      }
      if (rows.length) await insertRows(db, rows);
    } catch (e) {
      console.error("[listing-history] could not record a bulk change", e);
    }
  }
  return result;
}

/** insertOne that also records the new listing. */
export async function trackedInsertOne(db: Db, doc: Document, ctx: ChangeContext): Promise<InsertOneResult<Document>> {
  const result = await db.collection(PROPERTIES).insertOne(doc);
  await recordChange(db, null, doc, ctx);
  return result;
}

/** deleteOne that first records that the listing existed and what it was. */
export async function trackedDeleteOne(db: Db, filter: Document, ctx: ChangeContext): Promise<DeleteResult> {
  const col = db.collection(PROPERTIES);
  let before: Document | null = null;
  try { before = await col.findOne(filter as never); } catch (e) { console.error("[listing-history] could not read before a delete", e); }
  const result = await col.deleteOne(filter as never);
  if (before && (result?.deletedCount ?? 0) > 0) await recordChange(db, before, null, ctx);
  return result;
}

/** Removes a listing's history, for when its agency's data is deleted. */
export async function purgeAgencyHistory(db: Db, agencyId: string): Promise<void> {
  await db.collection(LOG).deleteMany({ agencyId } as never);
}

/** The history of one listing, newest first. */
export async function listingHistory(db: Db, propertyId: string, limit = 200): Promise<Document[]> {
  return db.collection(LOG).find({ propertyId } as never).sort({ at: -1 }).limit(Math.min(limit, 500)).toArray();
}

/** The listings collection, with the same call shapes, where every write is also added to the history. */
export function tracked(db: Db, ctx: ChangeContext) {
  return {
    updateOne: (filter: Document, update: UpdateFilter<Document>, opts?: { before?: Document | null; options?: UpdateOptions }) => trackedUpdateOne(db, filter, update, ctx, opts),
    updateMany: (filter: Document, update: UpdateFilter<Document>) => trackedUpdateMany(db, filter, update, ctx),
    insertOne: (doc: Document) => trackedInsertOne(db, doc, ctx),
    deleteOne: (filter: Document) => trackedDeleteOne(db, filter, ctx),
  };
}

/** bulkWrite for importers: upserts listings and records, for each one, whether it was created or what changed. */
export async function trackedBulkWrite(db: Db, ops: Document[], ctx: ChangeContext, options: { ordered?: boolean } = {}) {
  const col = db.collection(PROPERTIES);
  const ids = ops.map((o) => (o["updateOne"] as { filter?: { _id?: unknown } } | undefined)?.filter?._id).filter((x) => x !== undefined);
  const beforeMap = new Map<unknown, Document>();
  let known = new Set<unknown>();
  try {
    for (const b of await col.find({ _id: { $in: ids } } as never).toArray()) beforeMap.set(b["_id"], b);
    known = new Set((await db.collection(LOG).distinct("propertyId", { propertyId: { $in: ids } } as never)) as unknown[]);
  } catch (e) { console.error("[listing-history] could not read before an import", e); }
  const result = await col.bulkWrite(ops as never, options);
  try {
    const at = new Date();
    for (const a of await col.find({ _id: { $in: ids } } as never).toArray()) await recordChange(db, beforeMap.get(a["_id"]) ?? null, a, ctx, { at, knownIds: known });
  } catch (e) { console.error("[listing-history] could not record an import", e); }
  return result;
}
