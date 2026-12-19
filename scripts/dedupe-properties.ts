#!/usr/bin/env bun
import { MongoClient } from "mongodb";
import { writeFile } from "node:fs/promises";
import { DedupeIndex, keeper, type FpDoc, type Rank } from "../src/lib/import/fingerprint";
import { trackedDeleteOne } from "../src/lib/listing-history.server";

/**
 * Finds the same property listed more than once (cloned, or scraped twice under different ids) and removes the extra copies.
 *
 *   bun scripts/dedupe-properties.ts                      # report only, changes nothing; writes dedupe-report.json
 *   bun scripts/dedupe-properties.ts --apply              # removes the "certain" copies
 *   bun scripts/dedupe-properties.ts --apply --include-probable   # also those with no photos but identical type, rooms, place and title
 *
 * "Certain" = same agency, same sale/rent, same price and at least half the photos in common. Units of one block that only share their specs stay.
 * Which copy stays: a hand-made one over a scraped one, published over draft, the one with enquiries/saves/views, more photos, then the oldest.
 * Before anything is deleted the full document goes to `duplicateBackups`; the removed listing's source id goes to `importSkips` so the scraper
 * never brings it back; its saves/enquiries are moved to the copy that stays. Nothing is deleted when --apply is missing.
 */
const args = process.argv.slice(2);
const apply = args.includes("--apply"), probable = args.includes("--include-probable");
if (!process.env["MONGODB_URI"]) throw new Error("Set MONGODB_URI (it is in your .env; run from the project folder so bun loads it)");
const client = await new MongoClient(process.env["MONGODB_URI"]).connect();
const db = client.db(process.env["MONGODB_DB"]?.trim() || "hodii");
try {
  const props = db.collection("properties");
  const ix = new DedupeIndex(); const all = new Map<string, Rank & Record<string, unknown>>();
  for await (const r of props.find({ status: { $ne: "deleted" } })) { const d = { ...r, _id: String(r._id) } as unknown as Rank & Record<string, unknown>; all.set(d._id, d); ix.add(d as FpDoc); }
  const groups = ix.groups().filter((g) => g.match === "certain" || probable);
  const report = groups.map((g) => { const k = keeper(g.members as Rank[]); return { match: g.match, keep: k._id, remove: g.members.filter((m) => m._id !== k._id).map((m) => m._id), title: k.title, price: k.price?.amountKes }; });
  const removeCount = report.reduce((n, r) => n + r.remove.length, 0);
  await writeFile("dedupe-report.json", JSON.stringify(report, null, 1));
  console.log(`${all.size} properties checked. ${groups.length} listings have copies; ${removeCount} extra copies ${apply ? "being removed" : "would be removed"}. Details: dedupe-report.json`);
  for (const r of report.slice(0, 15)) console.log(`  keep ${r.keep} drop ${r.remove.join(", ")}  (${r.match}) ${r.title ?? ""}`);
  if (!apply) { console.log("Nothing changed. Run again with --apply to remove them."); }
  else {
    let done = 0;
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
    console.log(`Removed ${done} copies. Backups are in the duplicateBackups collection.`);
  }
} finally { await client.close(); }
