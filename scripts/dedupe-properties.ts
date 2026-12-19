#!/usr/bin/env bun
import { MongoClient } from "mongodb";
import { writeFile } from "node:fs/promises";
import { dedupeProperties } from "../src/lib/import/dedupe-run.server";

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
  const r = await dedupeProperties(db, { apply, probable });
  await writeFile("dedupe-report.json", JSON.stringify(r.report, null, 1));
  console.log(`${r.checked} properties checked. ${r.groups} listings have copies; ${r.extraCopies} extra copies ${apply ? `removed (${r.removed}), backups in duplicateBackups` : "would be removed. Nothing changed; run again with --apply"}. Details: dedupe-report.json`);
} finally { await client.close(); }
