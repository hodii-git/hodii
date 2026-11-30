import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { MongoClient } from "mongodb";
import { buildAgency, type ScrapedAgency } from "../src/lib/import/agency-map";

/**
 * Puts what the Python scraper collected (scraper/out) into MongoDB, after checking every document against the same
 * schema the site uses. A document that fails is reported and skipped; nothing invalid is ever written.
 *
 *   bun scripts/import-scraped.ts agencies [--dir scraper/out] [--dry-run]
 *
 * Needs (not for --dry-run): MONGODB_URI, MONGODB_DB (default hodii), HODII_IMPORT_USER_ID (an existing user who owns the imports),
 * HODII_IMPORT_PHONE (a Hodii-controlled Kenyan number, +2547…), HODII_IMPORT_EMAIL (default info@hodii.co.ke).
 * They only make the record valid: imported agencies are flagged `placeholder`, so the site never shows or uses that phone and email until the real agency saves its own. Re-running updates in place.
 */
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n: string) => rest.includes(n);
const arg = (n: string, d: string) => { const i = rest.indexOf(n); return i >= 0 && rest[i + 1] ? rest[i + 1]! : d; };
const dryRun = flag("--dry-run");
const dir = arg("--dir", "scraper/out");
const contact = { phone: process.env["HODII_IMPORT_PHONE"] ?? "+254700000000", email: process.env["HODII_IMPORT_EMAIL"] ?? "info@hodii.co.ke" };
const createdBy = process.env["HODII_IMPORT_USER_ID"] ?? "00000000-0000-4000-8000-000000000000";

if (cmd !== "agencies") { console.log("Usage: bun scripts/import-scraped.ts agencies [--dir scraper/out] [--dry-run]"); process.exit(cmd ? 1 : 0); }
if (!dryRun) for (const k of ["MONGODB_URI", "HODII_IMPORT_USER_ID", "HODII_IMPORT_PHONE"]) if (!process.env[k]) throw new Error(`Set ${k}`);

const files = (await readdir(join(dir, "agencies")).catch(() => [])).filter((f) => f.endsWith(".json"));
if (!files.length) throw new Error(`No agencies in ${dir}/agencies. Run the scraper first.`);
const recs = await Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, "agencies", f), "utf8")) as ScrapedAgency));

const client = dryRun ? null : await new MongoClient(process.env["MONGODB_URI"]!).connect();
const db = client?.db(process.env["MONGODB_DB"]?.trim() || "hodii");
let created = 0, updated = 0, bad = 0;
try {
  for (const rec of recs) {
    const taken = new Set<string>();
    const key = `${rec.source.site}:agency:${rec.card.slug}`;
    const known = db ? await db.collection("importSources").findOne({ _id: key as never }) : null;
    if (db && !known && (await db.collection("agencies").findOne({ slug: rec.card.slug }, { projection: { _id: 1 } }))) taken.add(rec.card.slug);
    const b = buildAgency(rec, { createdBy, contact, slugTaken: (s) => taken.has(s), ...(known ? { id: String(known["agencyId"]) } : {}) });
    if (b.problems.length) { bad++; console.log(`SKIP ${rec.card.slug}: ${b.problems.join("; ")}`); continue; }
    if (!db) { created++; continue; }
    const { _id, createdAt, ...rest2 } = b.doc as Record<string, unknown> & { _id: string; createdAt: Date };
    const r = await db.collection("agencies").updateOne({ _id: _id as never }, { $set: { ...rest2, updatedAt: new Date() }, $setOnInsert: { createdAt } }, { upsert: true });
    await db.collection("importSources").updateOne({ _id: key as never }, { $set: { kind: "agency", agencyId: _id, scraped: { listingCount: rec.profile.listingCount ?? rec.card.listingCount, forSaleCount: rec.profile.forSaleCount ?? null, forRentCount: rec.profile.forRentCount ?? null, statisticsText: rec.profile.statisticsText ?? null, listingMix: rec.profile.listingMix ?? null, salePriceRangeKes: rec.profile.salePriceRangeKes ?? null, rentPriceRangeKes: rec.profile.rentPriceRangeKes ?? null, serviceAreasPreview: rec.card.serviceAreasPreview, featured: rec.card.featured, addressLine: rec.profile.addressLine, logoThumbUrl: (rec.card as { logoThumbUrl?: string }).logoThumbUrl ?? null }, sourceUrl: rec.source.url, sourceId: rec.profile.sourceAgencyId, scrapedAt: new Date(rec.source.scrapedAt), importedAt: new Date(), raw: rec } }, { upsert: true });
    r.upsertedCount ? created++ : updated++;
  }
} finally { await client?.close(); }
console.log(`${dryRun ? "[dry run] valid: " : ""}${dryRun ? created : `created ${created}, updated ${updated}`}; skipped ${bad}; of ${recs.length}`);
process.exit(bad ? 2 : 0);
