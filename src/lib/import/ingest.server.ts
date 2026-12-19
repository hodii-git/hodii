import type { Db } from "mongodb";
import { buildAgency, type ScrapedAgency } from "./agency-map";
import { buildListing, type ScrapedListing } from "./listing-map";
import { checkOwner } from "./dedupe";
import { DedupeIndex, bucketKey, type FpDoc } from "./fingerprint";
import { tracked, type ChangeContext } from "../listing-history.server";
const IMPORT_CTX: ChangeContext = { actor: { kind: "import", label: "uploaded import" }, source: "import" };

/**
 * Takes scraped records sent by the phone scraper (the same JSON the desktop scraper saves) and stores them with the same rules as
 * scripts/import-scraped.ts: same mappers, same schema checks, one property per source listing id, never the same property twice
 * (fingerprint), and nothing that was removed as a copy comes back (importSkips). Safe to send the same records again.
 */
export type Result = { key: string; status: "created" | "updated" | "duplicate" | "skipped"; reason?: string };
const contact = () => ({ phone: process.env["HODII_IMPORT_PHONE"] ?? "+254700000000", email: process.env["HODII_IMPORT_EMAIL"] ?? "info@hodii.co.ke" });
const createdBy = () => process.env["HODII_IMPORT_USER_ID"] ?? "00000000-0000-4000-8000-000000000000";
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;

export async function ingestAgencies(db: Db, recs: ScrapedAgency[]): Promise<Result[]> {
  const out: Result[] = [];
  for (const rec of recs) {
    const key = `${rec?.source?.site}:agency:${rec?.card?.slug}`;
    try {
      const known = await db.collection("importSources").findOne({ _id: key as never });
      const taken = new Set<string>();
      if (!known && (await db.collection("agencies").findOne({ slug: rec.card.slug }, { projection: { _id: 1 } }))) taken.add(rec.card.slug);
      const b = buildAgency(rec, { createdBy: createdBy(), contact: contact(), slugTaken: (s) => taken.has(s), ...(known ? { id: String(known["agencyId"]) } : {}) });
      if (b.problems.length) { out.push({ key, status: "skipped", reason: b.problems.join("; ") }); continue; }
      const { _id, createdAt, ...body } = b.doc as Record<string, unknown> & { _id: string; createdAt: Date };
      const r = await db.collection("agencies").updateOne({ _id: _id as never }, { $set: { ...body, updatedAt: new Date() }, $setOnInsert: { createdAt } }, { upsert: true });
      await db.collection("importSources").updateOne({ _id: key as never }, { $set: { kind: "agency", agencyId: _id, sourceUrl: rec.source.url, sourceId: rec.profile.sourceAgencyId, scrapedAt: new Date(rec.source.scrapedAt), importedAt: new Date(), raw: rec } }, { upsert: true });
      out.push({ key, status: r.upsertedCount ? "created" : "updated" });
    } catch (e) { out.push({ key, status: "skipped", reason: (e as Error).message }); }
  }
  return out;
}

export async function ingestListings(db: Db, folder: string, recs: ScrapedListing[], allowUnverified = false): Promise<Result[]> {
  const src = db.collection("importSources");
  const folderAgency = await src.findOne({ _id: `buyrentkenya.com:agency:${folder}` as never });
  if (!folderAgency) return recs.map((r) => ({ key: `${r?.source?.externalId}`, status: "skipped" as const, reason: `agency ${folder} is not imported yet` }));
  const agencyId = String(folderAgency["agencyId"]);
  const bySourceId = new Map<string, string>(); let folderSourceId: string | null = null;
  for await (const r of src.find({ kind: "agency" }, { projection: { agencyId: 1, sourceId: 1 } })) {
    if (r["sourceId"]) bySourceId.set(String(r["sourceId"]).toLowerCase(), String(r["agencyId"]));
    if (String(r["agencyId"]) === agencyId && r["sourceId"]) folderSourceId = String(r["sourceId"]).toLowerCase();
  }
  // Only the properties that could be copies of these: same agency, same price, same sale/rent.
  const props = db.collection("properties"); const fp = new DedupeIndex(); const out: Result[] = [];
  const agencies = [...new Set([agencyId, ...bySourceId.values()])];
  for await (const r of props.find({ agencyId: { $in: agencies } }, { projection: { agencyId: 1, listingType: 1, propertyType: 1, title: 1, price: 1, details: 1, location: 1, images: 1 } })) fp.add({ ...r, _id: String(r._id) } as unknown as FpDoc);

  for (const rec of recs) {
    const ext = String(rec?.source?.externalId ?? ""); const key = `${rec?.source?.site}:listing:${ext}`;
    try {
      if (!ext) { out.push({ key, status: "skipped", reason: "no listing id" }); continue; }
      if (await db.collection("importSkips").findOne({ _id: key as never }, { projection: { _id: 1 } })) { out.push({ key, status: "duplicate", reason: "removed earlier as a copy" }); continue; }
      const who = checkOwner({ folderAgencyId: agencyId, folderSourceId, folderSlug: folder, bySourceId }, rec, allowUnverified);
      if (who.verdict === "misfiled" || who.verdict === "unverified") { out.push({ key, status: "skipped", reason: who.verdict === "misfiled" ? "page names another agency" : "page names no agency" }); continue; }
      const prev = await props.findOne({ "source.kind": "scraper", "source.externalId": rec.source.externalId as never }, { projection: { referenceCode: 1, slug: 1, publishedAt: 1, agencyId: 1 } });
      const known = prev ? null : await src.findOne({ _id: key as never }, { projection: { propertyId: 1 } });
      const old = prev ?? (known ? await props.findOne({ _id: String(known["propertyId"]) as never }, { projection: { referenceCode: 1, slug: 1, publishedAt: 1 } }) : null);
      const b = buildListing(rec, { agencyId: who.agencyId, createdBy: createdBy(), ...(old ? { existing: { id: String(old._id), referenceCode: String(old["referenceCode"]), slug: String(old["slug"]), publishedAt: (old["publishedAt"] as Date | null) ?? null } } : {}) });
      if (!b.doc) { out.push({ key, status: "skipped", reason: b.problems.join("; ") }); continue; }
      if (!old) {
        const twin = fp.find(b.doc as unknown as FpDoc);
        if (twin) { await db.collection("importSkips").updateOne({ _id: key as never }, { $set: { duplicateOf: twin.doc._id, sourceUrl: rec.source.url, at: new Date() } }, { upsert: true }); out.push({ key, status: "duplicate", reason: `same as ${twin.doc._id}` }); continue; }
      }
      const { _id, createdAt, ...body } = b.doc as Record<string, unknown> & { _id: string; createdAt: Date };
      try { await tracked(db, IMPORT_CTX).updateOne({ _id: _id as never }, { $set: { ...body, updatedAt: new Date() }, $setOnInsert: { createdAt } }, { options: { upsert: true } }); }
      catch (e) { if (isDup(e)) { out.push({ key, status: "duplicate", reason: "already saved" }); continue; } throw e; }
      await src.updateOne({ _id: key as never }, { $set: { kind: "listing", propertyId: _id, agencySlug: folder, sourceUrl: rec.source.url, scrapedAt: new Date(rec.source.scrapedAt), importedAt: new Date() } }, { upsert: true });
      if (!old && bucketKey(b.doc as unknown as FpDoc)) fp.add(b.doc as unknown as FpDoc);
      out.push({ key, status: old ? "updated" : "created" });
    } catch (e) { out.push({ key, status: "skipped", reason: (e as Error).message.slice(0, 200) }); }
  }
  return out;
}
