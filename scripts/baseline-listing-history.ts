#!/usr/bin/env bun
import { MongoClient } from "mongodb";
import { baselineRows } from "../src/lib/listing-history.server";

/**
 * Starts the history of every listing that does not have one yet, from the state it is in today.
 *
 *   bun scripts/baseline-listing-history.ts            # shows how many listings would get a baseline, changes nothing
 *   bun scripts/baseline-listing-history.ts --apply    # writes the baselines
 *
 * Each baseline holds the listing as it is now, plus every earlier price the listing remembered (with the date it was
 * replaced). They are marked as baseline, so charts say honestly that history begins on this date. Safe to run again:
 * a listing that already has any history is left alone. A listing that has no history when it is first edited gets the
 * same baseline automatically, so running this is optional, but it lets history start for listings nobody edits.
 */
const apply = process.argv.includes("--apply");
if (!process.env["MONGODB_URI"]) throw new Error("Set MONGODB_URI (it is in your .env; run from the project folder so bun loads it)");
const client = await new MongoClient(process.env["MONGODB_URI"]).connect();
const db = client.db(process.env["MONGODB_DB"]?.trim() || "hodii");
try {
  const log = db.collection("listingChanges");
  const known = new Set<unknown>(await log.distinct("propertyId"));
  let checked = 0, started = 0, rows = 0;
  const at = new Date();
  let batch: unknown[] = [];
  const flush = async () => { if (apply && batch.length) await log.insertMany(batch as never, { ordered: true }); batch = []; };
  for await (const p of db.collection("properties").find({})) {
    checked++;
    if (known.has(p["_id"])) continue;
    const r = baselineRows(p, at);
    started++; rows += r.length; batch.push(...r);
    if (batch.length >= 500) await flush();
  }
  await flush();
  console.log(`${checked} listings checked. ${started} had no history${apply ? `; baselines written (${rows} rows).` : `; ${rows} rows would be written. Nothing changed: add --apply to write them.`}`);
} finally { await client.close(); }
