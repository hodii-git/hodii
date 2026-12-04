import type { Db, Document } from "mongodb";
import { rankInfo, type PackageMeta, type RankInfo } from "./promotions";

// Server-only: for a page of listings, says which level each is and exactly where that level comes from
// (the boost, or the package with its id, size, term and whether it was bought or came with a new owner).

export async function rankInfos(db: Db, docs: readonly Document[], now = Date.now()): Promise<RankInfo[]> {
  const infos = docs.map((d) => rankInfo(d["promotion"], now));
  const ids = [...new Set(infos.map((i) => i.package?.id).filter((x): x is string => !!x))];
  if (!ids.length) return infos;
  const rows = await db.collection("premiumPackages").find({ _id: { $in: ids as never } }, { projection: { slots: 1, listingIds: 1, startsAt: 1, endsAt: 1, days: 1, source: 1 } }).toArray();
  const meta = new Map<string, PackageMeta>(rows.map((r) => [String(r._id), {
    slots: Number(r["slots"]), used: Array.isArray(r["listingIds"]) ? r["listingIds"].length : 0, days: Number(r["days"]),
    startsAt: (r["startsAt"] as Date).toISOString(), endsAt: (r["endsAt"] as Date).toISOString(), source: r["source"] === "handover" ? "handover" : "purchase",
  }]));
  for (const i of infos) if (i.package) i.package.meta = meta.get(i.package.id);
  return infos;
}
