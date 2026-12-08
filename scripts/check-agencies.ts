import { MongoClient } from "mongodb";

/**
 * Finds where the imported agencies went and why /agencies may look empty. Read-only: it changes nothing.
 *
 *   bun scripts/check-agencies.ts [--site https://www.hodii.co.ke]
 *
 * Run it from the project folder with the same .env you used for the import. It prints which cluster and database it looked at,
 * how many agencies are there (and how many the /agencies page would show), where the imported ones are, and whether the live site shows them.
 */
const args = process.argv.slice(2);
const arg = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1]! : d; };
const uri = process.env["MONGODB_URI"];
const dbName = process.env["MONGODB_DB"]?.trim() || "hodii";
const site = arg("--site", "https://www.hodii.co.ke").replace(/\/$/, "");
if (!uri) { console.log("MONGODB_URI is not set. Run this from the project folder so bun loads your .env."); process.exit(1); }

const host = /@([^/?]+)/.exec(uri)?.[1] ?? "(unknown host)";
const line = (s = "") => console.log(s);
line("This script is looking at:");
line(`  cluster   ${host}`);
line(`  database  ${dbName}${process.env["MONGODB_DB"] ? "" : "   (MONGODB_DB is not set, so the default is used)"}`);
line();

const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 }).connect().catch((e: Error) => { console.log(`Could not connect: ${e.message.split("\n")[0]}`); process.exit(2); });
let sampleNames: string[] = [];
try {
  const db = client.db(dbName);
  const agencies = db.collection("agencies");
  const total = await agencies.countDocuments({});
  const active = await agencies.countDocuments({ status: "active" });
  line(`agencies in this database:           ${total}`);
  line(`  shown by /agencies (status active): ${active}`);
  const byStatus = await agencies.aggregate([{ $group: { _id: { status: "$status", verification: "$verification.status" }, n: { $sum: 1 } } }, { $sort: { n: -1 } }]).toArray();
  for (const r of byStatus) line(`  status ${String(r["_id"]?.status).padEnd(10)} verification ${String(r["_id"]?.verification).padEnd(11)} ${r["n"]}`);

  const imports = db.collection("importSources");
  const imported = await imports.countDocuments({ kind: "agency" });
  line();
  line(`import records (importSources, kind agency): ${imported}`);
  if (imported) {
    const ids = (await imports.find({ kind: "agency" }, { projection: { agencyId: 1 } }).limit(5000).toArray()).map((r) => String(r["agencyId"]));
    const found = await agencies.countDocuments({ _id: { $in: ids as never[] } });
    line(`  of those, found in agencies:      ${found} of ${ids.length}${found < ids.length ? "   <-- some are missing" : ""}`);
    const sample = await agencies.find({ _id: { $in: ids.slice(0, 200) as never[] } }, { projection: { name: 1, slug: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(5).toArray();
    sampleNames = sample.map((s) => String(s["name"]));
    for (const s of sample) line(`  e.g. ${String(s["name"]).padEnd(36)} /agency/${s["slug"]}   status=${s["status"]}`);
  }

  line();
  line("Other databases on this cluster that have agencies:");
  try {
    const dbs = (await client.db().admin().listDatabases()).databases.map((d) => d.name).filter((n) => !["admin", "local", "config"].includes(n));
    for (const n of dbs) {
      const c = await client.db(n).collection("agencies").countDocuments({}).catch(() => 0);
      const i = await client.db(n).collection("importSources").countDocuments({ kind: "agency" }).catch(() => 0);
      if (c || i) line(`  ${n.padEnd(20)} agencies ${String(c).padStart(5)}   imported ${String(i).padStart(5)}${n === dbName ? "   <-- the one above" : ""}`);
    }
  } catch { line("  (this user is not allowed to list databases; set MONGODB_DB to try another name)"); }

  line();
  line(`Does the live site show them?  ${site}/agencies`);
  try {
    const res = await fetch(`${site}/agencies`, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "hodii-check/1" } });
    const html = await res.text();
    line(`  HTTP ${res.status}, ${html.length} bytes`);
    const esc = (s: string) => s.replace(/&/g, "&amp;");
    const seen = sampleNames.filter((n) => html.includes(n) || html.includes(esc(n)));
    if (sampleNames.length) line(`  sample agencies found on the page: ${seen.length} of ${sampleNames.length}`);
    line(/No agencies|nothing here|empty/i.test(html) ? "  the page contains an empty-state message" : "");
  } catch (e) { line(`  could not fetch the site: ${(e as Error).message}`); }

  line();
  if (!total) line("VERDICT: nothing is in this database. The import went somewhere else: check the databases listed above and set MONGODB_DB to that name.");
  else if (!active) line("VERDICT: agencies exist but none has status \"active\", so /agencies hides them. Re-run the import, or set status to active.");
  else line(`VERDICT: ${active} agencies are in ${host} / ${dbName} and visible to /agencies. If the live site still shows none, it is reading a different\n         database: compare MONGODB_URI and MONGODB_DB in your host's environment variables with the ones printed above, then redeploy.\n         (The directory also caches for about a minute.)`);
} finally { await client.close(); }
