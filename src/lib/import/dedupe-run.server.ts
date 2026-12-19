import type { Db } from "mongodb";
import { DedupeIndex, keeper, type FpDoc, type Rank } from "./fingerprint";
import { trackedDeleteOne } from "../listing-history.server";

/** Finds (and with apply=true removes) extra copies of the same property. Used by scripts/dedupe-properties.ts and POST /api/import {kind:"dedupe"}. */
export async function dedupeProperties(db: Db, opts: { apply: boolean; probable?: boolean }) {
  const apply = opts.apply, probable = !!opts.probable;
  const props = db.collection("properties");
  const ix = new DedupeIndex(); const all = new Map<string, Rank & Record<string, unknown>>();
  for await (const r of props.find({ status: { $ne: "deleted" } })) { const d = { ...r, _id: String(r._id) } as unknown as Rank & Record<string, unknown>; all.set(d._id, d); ix.add(d as FpDoc); }
  const groups = ix.groups().filter((g) => g.match === "certain" || probable);
  const report = groups.map((g) => { const k = keeper(g.members as Rank[]); return { match: g.match, keep: k._id, remove: g.members.filter((m) => m._id !== k._id).map((m) => m._id), title: k.title, price: k.price?.amountKes }; });
  const removeCount = report.reduce((n, r) => n + r.remove.length, 0);
  let done = 0;
  if (apply) {
    for (const r of report) for (const id of r.remove) {
      const doc = all.get(id)!; const at = new Date();
      await db.collection("duplicateBackups").replaceOne({ _id: id as never }, { ...doc, _id: id, duplicateOf: r.keep, removedAt: at } as never, { upsert: true });
      const link = await db.collection("importSources").find({ propertyId: id }).toArray();
      for (const l of link) await db.collection("importSkips").updateOne({ _id: l._id }, { $set: { duplicateOf: r.keep, at } }, { upsert: true });
      await db.collection("importSources").deleteMany({ propertyId: id });
      // Whatever people attached to the removed copy follows the one that stays.
      for (const col of ["savedProperties", "enquiries", "propertyComments", "listingReports"]) {
        for await (const row of db.collection(col).find({ propertyId: id }, { projection: { _id: 1 } })) {
          try { await db.collection(col).updateOne({ _id: row._id }, { $set: { propertyId: r.keep } }); }
          catch { if (col === "savedProperties") await db.collection(col).deleteOne({ _id: row._id }); } // the same person had saved both copies
        }
      }
      await trackedDeleteOne(db, { _id: id as never }, { actor: { kind: "import", label: "duplicate cleanup" }, source: "dedupe" }); done++;
    }
  }
  return { checked: all.size, groups: groups.length, extraCopies: removeCount, removed: done, applied: apply, report };
}
