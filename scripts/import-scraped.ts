import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { MongoClient } from "mongodb";
import { buildAgency, type ScrapedAgency } from "../src/lib/import/agency-map";
import { buildListing, type ScrapedListing } from "../src/lib/import/listing-map";
import { checkOwner, claimListing } from "../src/lib/import/dedupe";
import { DedupeIndex, type FpDoc } from "../src/lib/import/fingerprint";
import { buildDevelopment, type ScrapedDevelopment } from "../src/lib/import/development-map";
import { trackedBulkWrite, trackedDeleteOne, type ChangeContext } from "../src/lib/listing-history.server";
const IMPORT_CTX: ChangeContext = { actor: { kind: "import", label: "scraped import" }, source: "import" };

/**
 * Puts what the Python scraper collected (scraper/out) into MongoDB, after checking every document against the same
 * schema the site uses. A document that fails is reported and skipped; nothing invalid is ever written.
 *
 *   bun scripts/import-scraped.ts agencies     [--dir scraper/out] [--dry-run]
 *   bun scripts/import-scraped.ts listings     [--dir scraper/out] [--dry-run] [--agency <slug>] [--allow-unverified] [--remove-misfiled]
 *     A listing goes to the agency its own page names (not the folder it sits in): another imported agency gets it, an unknown one is skipped,
 *     and a listing whose page names nobody is skipped unless --allow-unverified. --remove-misfiled also deletes copies an earlier run wrongly attached to the folder's agency.
 *   bun scripts/import-scraped.ts developments [--dir scraper/out] [--dry-run]
 * Run them in that order: listings and developments are attached to the agency imported first.
 * A listing or development that is missing something a published one needs (a bathroom count, a county, a photo) is saved as a draft and listed in the report; it is never guessed.
 *
 * Needs (not for --dry-run): MONGODB_URI (from .env), MONGODB_DB (default hodii). Optional: HODII_IMPORT_USER_ID (the user who owns the imports),
 * HODII_IMPORT_PHONE (a Hodii-controlled Kenyan number, +2547…), HODII_IMPORT_EMAIL (default info@hodii.co.ke).
 * They only make the record valid: imported agencies are flagged `placeholder`, so the site never shows or uses that phone and email until the real agency saves its own. Re-running updates in place.
 */
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n: string) => rest.includes(n);
const arg = (n: string, d: string) => { const i = rest.indexOf(n); return i >= 0 && rest[i + 1] ? rest[i + 1]! : d; };
const dryRun = flag("--dry-run");
const dir = arg("--dir", "scraper/out");
const onlyAgency = arg("--agency", "");
const explain = flag("--explain");
const allowUnverified = flag("--allow-unverified");
const removeMisfiled = flag("--remove-misfiled");
const contact = { phone: process.env["HODII_IMPORT_PHONE"] ?? "+254700000000", email: process.env["HODII_IMPORT_EMAIL"] ?? "info@hodii.co.ke" };
const createdBy = process.env["HODII_IMPORT_USER_ID"] ?? "00000000-0000-4000-8000-000000000000";

const USAGE = "Usage: bun scripts/import-scraped.ts agencies|listings|developments [--dir scraper/out] [--dry-run] [--agency <slug>] [--explain] [--allow-unverified] [--remove-misfiled]";
if (!["agencies", "listings", "developments"].includes(cmd ?? "")) { console.log(USAGE); process.exit(cmd ? 1 : 0); }
if (!dryRun && !process.env["MONGODB_URI"]) throw new Error("Set MONGODB_URI (it is in your .env; run from the project folder so bun loads it)");

const readJson = async <T>(path: string) => JSON.parse(await readFile(path, "utf8")) as T;
const jsonFiles = async (d: string) => (await readdir(d).catch(() => [])).filter((f) => f.endsWith(".json")).sort();
const site = "buyrentkenya.com";

const client = dryRun ? null : await new MongoClient(process.env["MONGODB_URI"]!).connect();
const db = client?.db(process.env["MONGODB_DB"]?.trim() || "hodii");
let code = 0;
try {
  if (cmd === "agencies") code = await importAgencies();
  else if (cmd === "listings") code = await importListings();
  else code = await importDevelopments();
} finally { await client?.close(); }
process.exit(code);

/** Agency ids by scraped slug, from what the agencies import recorded. */
async function agencyIndex() {
  const bySlug = new Map<string, string>(), bySourceId = new Map<string, string>();
  if (!db) return { bySlug, bySourceId };
  for await (const r of db.collection("importSources").find({ kind: "agency" }, { projection: { _id: 1, agencyId: 1, sourceId: 1 } })) {
    bySlug.set(String(r._id).split(":agency:")[1] ?? "", String(r["agencyId"]));
    if (r["sourceId"]) bySourceId.set(String(r["sourceId"]).toLowerCase(), String(r["agencyId"]));
  }
  return { bySlug, bySourceId };
}

async function importAgencies() {
  const files = await jsonFiles(join(dir, "agencies"));
  if (!files.length) throw new Error(`No agencies in ${dir}/agencies. Run the scraper first.`);
  const recs = await Promise.all(files.map((f) => readJson<ScrapedAgency>(join(dir, "agencies", f))));
  let created = 0, updated = 0, bad = 0;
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
  console.log(`${dryRun ? "[dry run] valid: " : ""}${dryRun ? created : `created ${created}, updated ${updated}`}; skipped ${bad}; of ${recs.length}`);
  return bad ? 2 : 0;
}

async function importListings() {
  const idx = await agencyIndex();
  const known = new Map<string, string>(); // importKey -> property id
  if (db) for await (const r of db.collection("importSources").find({ kind: "listing" }, { projection: { propertyId: 1 } })) known.set(String(r._id), String(r["propertyId"]));
  // Every scraper property already saved, by its source listing id, so a re-run (or a run after a crash) finds and updates them instead of inserting copies.
  const byExt = new Map<string, { id: string; referenceCode: string; slug: string; publishedAt: Date | null; agencyId: string }>();
  if (db) for await (const r of db.collection("properties").find({ "source.kind": "scraper" }, { projection: { referenceCode: 1, slug: 1, publishedAt: 1, agencyId: 1, "source.externalId": 1 } })) {
    const ext = (r as { source?: { externalId?: unknown } }).source?.externalId;
    if (ext !== undefined && ext !== null) byExt.set(String(ext), { id: String(r._id), referenceCode: String(r["referenceCode"]), slug: String(r["slug"]), publishedAt: (r["publishedAt"] as Date | null) ?? null, agencyId: String(r["agencyId"] ?? "") });
  }
  // Listings that were removed as copies of another one (scripts/dedupe-properties.ts) or found to be copies here: never bring them back.
  const skipped = new Set<string>(); const fp = new DedupeIndex(); let copies = 0;
  if (db) {
    for await (const r of db.collection("importSkips").find({}, { projection: { _id: 1 } })) skipped.add(String(r._id));
    for await (const r of db.collection("properties").find({}, { projection: { agencyId: 1, listingType: 1, propertyType: 1, title: 1, price: 1, details: 1, location: 1, images: 1 } })) fp.add(r as unknown as FpDoc);
  }
  const sourceOf = new Map<string, string>(); for (const [sid, aid] of idx.bySourceId) sourceOf.set(aid, sid); // our agency id -> the site's
  let rerouted = 0, misfiled = 0, unverified = 0, removed = 0;
  const seen = new Map<string, string>(); let dupes = 0; // source listing id -> the agency folder that has it in this run
  const folders = (await readdir(join(dir, "listings")).catch(() => [])).filter((f) => !onlyAgency || f === onlyAgency).sort();
  if (!folders.length) throw new Error(`No listings in ${dir}/listings. Run:  python -m brk.cli listings --all`);
  let created = 0, updated = 0, drafts = 0, bad = 0, noAgency = 0, total = 0;
  const reasons = new Map<string, number>();
  for (const folder of folders) {
    const agencyId = idx.bySlug.get(folder) ?? (db ? undefined : "00000000-0000-4000-8000-000000000001");
    const files = await jsonFiles(join(dir, "listings", folder));
    total += files.length;
    if (!agencyId) { noAgency += files.length; console.log(`SKIP agency ${folder}: not imported yet (run the agencies import first), ${files.length} listings`); continue; }
    const ops: Parameters<ReturnType<NonNullable<typeof db>["collection"]>["bulkWrite"]>[0] = [];
    const sources: typeof ops = [];
    for (const f of files) {
      const rec = await readJson<ScrapedListing>(join(dir, "listings", folder, f));
      const key = `${rec.source.site}:listing:${rec.source.externalId}`;
      const ext = String(rec.source.externalId);
      const who = checkOwner({ folderAgencyId: agencyId, folderSourceId: sourceOf.get(agencyId) ?? null, folderSlug: folder, bySourceId: idx.bySourceId }, rec, allowUnverified);
      if (who.verdict === "misfiled" || who.verdict === "unverified") {
        who.verdict === "misfiled" ? misfiled++ : unverified++;
        const wrong = byExt.get(ext);
        if (who.verdict === "misfiled" && removeMisfiled && db && wrong && wrong.agencyId === agencyId) { await trackedDeleteOne(db, { _id: wrong.id as never }, IMPORT_CTX); await db.collection("importSources").deleteOne({ _id: key as never }); byExt.delete(ext); removed++; }
        if (misfiled + unverified <= 20) console.log(`SKIP ${folder}/${f}: ${who.verdict === "misfiled" ? `its page names another agency (${who.seenId ?? rec.detail.agencySlug}), not ${folder}` : "its page names no agency, so it cannot be checked (use --allow-unverified to import it anyway)"}`);
        continue;
      }
      const owner = who.agencyId; if (who.verdict === "reroute") rerouted++;
      const claimedBy = claimListing(seen, ext, owner);
      if (claimedBy) { dupes++; console.log(`SKIP ${folder}/${f}: listing ${ext} is already imported under ${claimedBy}`); continue; }
      if (skipped.has(key)) { copies++; continue; }
      const prev = byExt.get(ext);
      const pid = prev?.id ?? known.get(key);
      const old = prev ?? (pid && db ? await db.collection("properties").findOne({ _id: pid as never }, { projection: { referenceCode: 1, slug: 1, publishedAt: 1 } }) : null);
      let b: ReturnType<typeof buildListing>;
      try { b = buildListing(rec, { agencyId: owner, createdBy, ...(old ? { existing: { id: pid!, referenceCode: String(old["referenceCode"]), slug: String(old["slug"]), publishedAt: (old["publishedAt"] as Date | null) ?? null } } : {}) }); } catch (e) { bad++; console.log(`SKIP ${folder}/${f}: ${(e as Error).message}`); continue; }
      if (!b.doc) { bad++; console.log(`SKIP ${folder}/${f}: ${b.problems.join("; ")}`); continue; }
      if (b.incomplete.length && explain) console.log(`DRAFT ${folder}/${f}: ${b.incomplete.join("; ")} | type=${rec.detail.propertyTypeText} | facts=${JSON.stringify(rec.detail.facts ?? {})} | photos=${(rec.detail.images ?? []).length} (sizes ${[...new Set((rec.detail.images ?? []).map((i) => `${i.width}x${i.height}`))].join(",")}) | price=${rec.detail.priceText} | title=${rec.detail.title}`);
      if (b.incomplete.length) { drafts++; for (const r of b.incomplete) reasons.set(r, (reasons.get(r) ?? 0) + 1); }
      if (!old) { // a new id: make sure it is not the same property already listed (or listed earlier in this run) under another id
        const twin = fp.find(b.doc as unknown as FpDoc);
        if (twin) {
          copies++; console.log(`SKIP ${folder}/${f}: same property as ${twin.doc._id} (same agency, price and photos)`);
          if (db) await db.collection("importSkips").updateOne({ _id: key as never }, { $set: { duplicateOf: twin.doc._id, sourceUrl: rec.source.url, at: new Date() } }, { upsert: true });
          skipped.add(key); continue;
        }
        fp.add(b.doc as unknown as FpDoc);
      }
      old ? updated++ : created++;
      const { _id, createdAt, ...body } = b.doc as Record<string, unknown> & { _id: string; createdAt: Date };
      ops.push({ updateOne: { filter: { _id: _id as never }, update: { $set: { ...body, updatedAt: new Date() }, $setOnInsert: { createdAt } }, upsert: true } });
      sources.push({ updateOne: { filter: { _id: key as never }, update: { $set: { kind: "listing", propertyId: _id, agencySlug: folder, sourceUrl: rec.source.url, scrapedAt: new Date(rec.source.scrapedAt), importedAt: new Date() } }, upsert: true } });
    }
    if (db && ops.length) for (let i = 0; i < ops.length; i += 500) {
      try { await trackedBulkWrite(db, ops.slice(i, i + 500) as never, IMPORT_CTX, { ordered: false }); } catch (e) { throw bulkProblem(e, folder); }
      await db.collection("importSources").bulkWrite(sources.slice(i, i + 500) as never, { ordered: false });
    }
    console.log(`${folder}: ${ops.length} of ${files.length}`);
  }
  console.log(`${dryRun ? "[dry run] " : ""}listings: ${created} new, ${updated} updated (${drafts} saved as drafts), skipped ${bad}, duplicates ${dupes + copies}, no agency ${noAgency}; of ${total}`);
  if (rerouted || misfiled || unverified) console.log(`Ownership check: ${rerouted} attached to the agency their page names (not their folder's), ${misfiled} skipped as another agency's${removeMisfiled ? ` (${removed} wrong copies removed)` : ""}, ${unverified} skipped as unverifiable.`);
  if (reasons.size) console.log("Drafts because:\n" + [...reasons].sort((a, b) => b[1] - a[1]).map(([r, n]) => `  ${n}  ${r}`).join("\n"));
  return bad || noAgency ? 2 : 0;
}

/** A bulk write that fails reports hundreds of errors; say what went wrong in a few lines instead. */
function bulkProblem(e: unknown, folder: string): Error {
  const we = (e as { writeErrors?: unknown }).writeErrors;
  const list = (Array.isArray(we) ? we : we ? [we] : []) as { errmsg?: string }[];
  if (!list.length) return e as Error;
  const kinds = [...new Set(list.map((w) => String(w.errmsg ?? "").replace(/\s+/g, " ")))].slice(0, 3);
  return new Error(`${folder}: ${list.length} listings could not be saved. ${kinds.join(" | ")}`);
}

async function importDevelopments() {
  const idx = await agencyIndex();
  const files = await jsonFiles(join(dir, "developments"));
  if (!files.length) throw new Error(`No developments in ${dir}/developments. Run:  python -m brk.cli developments`);
  // A development page never names its county, but its own unit listings do (the site's breadcrumb), so borrow it from there.
  const countyOf = new Map<string, string>();
  for (const folder of await readdir(join(dir, "listings")).catch(() => [])) for (const f of await jsonFiles(join(dir, "listings", folder))) {
    const l = await readJson<ScrapedListing>(join(dir, "listings", folder, f));
    if (l.detail.breadcrumb[2]) countyOf.set(l.source.url, l.detail.breadcrumb[2]);
  }
  let created = 0, updated = 0, drafts = 0, bad = 0;
  for (const f of files) {
    const rec = await readJson<ScrapedDevelopment>(join(dir, "developments", f));
    const key = `${rec.source.site}:development:${rec.source.externalId}`;
    const agencyId = (rec.development.sourceAgencyId && idx.bySourceId.get(String(rec.development.sourceAgencyId))) || (db ? undefined : "00000000-0000-4000-8000-000000000001");
    if (!agencyId) { bad++; console.log(`SKIP ${f}: its agency (site id ${rec.development.sourceAgencyId ?? "unknown"}) is not imported yet`); continue; }
    const hint = rec.development.unitTypes.flatMap((u) => u.listingUrls).map((u) => countyOf.get(u)).find(Boolean) ?? null;
    const src = db ? await db.collection("importSources").findOne({ _id: key as never }) : null;
    const old = src && db ? await db.collection("developments").findOne({ _id: String(src["developmentId"]) as never }, { projection: { slug: 1, publishedAt: 1 } }) : null;
    const b = buildDevelopment(rec, { agencyId, createdBy, countyHint: hint, ...(old ? { existing: { id: String(src!["developmentId"]), slug: String(old["slug"]), publishedAt: (old["publishedAt"] as Date | null) ?? null } } : {}) });
    if (!b.doc) { bad++; console.log(`SKIP ${f}: ${b.problems.join("; ")}`); continue; }
    if (b.incomplete.length) { drafts++; console.log(`DRAFT ${f}: ${b.incomplete.join("; ")}`); }
    old ? updated++ : created++;
    if (!db) continue;
    const { _id, createdAt, ...body } = b.doc as Record<string, unknown> & { _id: string; createdAt: Date };
    await db.collection("developments").updateOne({ _id: _id as never }, { $set: { ...body, updatedAt: new Date() }, $setOnInsert: { createdAt } }, { upsert: true });
    await db.collection("importSources").updateOne({ _id: key as never }, { $set: { kind: "development", developmentId: _id, sourceUrl: rec.source.url, scrapedAt: new Date(rec.source.scrapedAt), importedAt: new Date() } }, { upsert: true });
  }
  console.log(`${dryRun ? "[dry run] " : ""}developments: ${created} new, ${updated} updated (${drafts} drafts), skipped ${bad}; of ${files.length}`);
  return bad ? 2 : 0;
}
