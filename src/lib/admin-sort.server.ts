import type { Collection, Document } from "mongodb";
import { computedSort, storedSort, type SortOpt } from "./admin-sort";

/** Stages that compute the number a "$" sort needs, ending with it stored in `_c`. */
export type SortLookups = Record<string, Document[]>;

/**
 * One page of a list in the order the admin picked. Plain sorts run on stored fields; sorts on a count (comments, live listings, ...)
 * count first, take the ids in order, then load those rows, so the page projection stays the same for every sort.
 */
export async function sortedDocs(col: Collection<Document>, o: { filter: Document; projection: Document; list: readonly SortOpt[]; sort: string; fallback: string; offset: number; limit: number; lookups?: SortLookups }): Promise<Document[]> {
  const comp = computedSort(o.list, o.sort);
  const stages = comp ? o.lookups?.[comp.field] : undefined;
  if (!comp || !stages) return col.find(o.filter, { projection: o.projection }).sort(storedSort(o.list, o.sort, o.fallback) as never).skip(o.offset).limit(o.limit).toArray();
  const ids = (await col.aggregate([{ $match: o.filter }, ...stages, { $sort: { _c: comp.dir, _id: 1 } }, { $skip: o.offset }, { $limit: o.limit }, { $project: { _id: 1 } }]).toArray()).map((d) => d["_id"]);
  const docs = await col.find({ _id: { $in: ids } } as never, { projection: o.projection }).toArray();
  const by = new Map(docs.map((d) => [String(d["_id"]), d]));
  const out: Document[] = [];
  for (const id of ids) { const d = by.get(String(id)); if (d) out.push(d); }
  return out;
}

/** Counts rows of another collection that point at this one, stored in `_c`. */
export const countOf = (from: string, foreignKey: string, extra: Document = {}): Document[] => [
  { $lookup: { from, let: { id: "$_id" }, pipeline: [{ $match: { $expr: { $eq: [`$${foreignKey}`, "$$id"] }, ...extra } }, { $count: "n" }], as: "_cm" } },
  { $addFields: { _c: { $ifNull: [{ $arrayElemAt: ["$_cm.n", 0] }, 0] } } },
];
