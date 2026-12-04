import type { Db } from "mongodb";
import { adminSiteIdentities, isImported } from "./agency-owner.server";
import { agenciesCol, membersCol } from "./agency.server";
import { handoverSlots } from "./basic-limit";
import { emailHash, users } from "./auth.server";
import { ownerMembership } from "./import/owner";
import { notify } from "./notifications.server";
import { attachListings } from "./packages.server";
import { packageEnds } from "./promotions";
import { getSettings } from "./settings.server";

// Server-only: the admin moves an imported agency to its real owner.
// - The new owner becomes the owner; the admin's own site account stops being one.
// - For the welcome period (default 90 days) the agency has no Basic limits.
// - It also gets a free Silver package (15% of its listings) and a free Gold package (10%), running the same time, filled with its
//   best-viewed listings. Slots left open can be filled later, and listings swapped, like in any package.

export class HandoverError extends Error {}

export const HANDOVER_STATUSES = ["published", "pending_review", "paused", "frozen", "expired"];

async function freePackage(db: Db, agencyId: string, owner: string, level: "silver" | "gold", slots: number, days: number, now: Date) {
  const _id = crypto.randomUUID();
  await db.collection("premiumPackages").insertOne({
    _id: _id as never, schemaVersion: 1, agencyId, purchasedBy: owner, paymentId: `handover:${level}:${agencyId}`.slice(0, 64), slots, days, priceKes: 0,
    startsAt: now, endsAt: packageEnds(days, now), listingIds: [], level, source: "handover", renewedFrom: null, noticeSoonAt: null, noticeEndedAt: null, createdAt: now, updatedAt: now,
  });
  return _id;
}

export async function handoverAgency(db: Db, input: { agencyId: string; newOwnerEmail: string }) {
  const agency = await agenciesCol(db).findOne({ _id: input.agencyId }, { projection: { name: 1, handover: 1 } });
  if (!agency) throw new HandoverError("Agency not found");
  if (agency.handover) throw new HandoverError("This agency has already been handed over");
  if (!(await isImported(db, input.agencyId))) throw new HandoverError("Only imported agencies can be handed over");
  const email = input.newOwnerEmail.trim().toLowerCase();
  const person = email ? await users(db).findOne({ emailHash: emailHash(email) }, { projection: { _id: 1, username: 1 } }) : null;
  if (!person) throw new HandoverError("There is no Hodii account with that email. Ask the owner to sign up first, then hand the agency over.");
  const newOwner = String(person._id);

  const v = await getSettings();
  const now = new Date();
  const days = Number(v["handover.graceDays"]);
  const props = db.collection("properties");
  const total = await props.countDocuments({ agencyId: input.agencyId, status: { $in: HANDOVER_STATUSES } });
  const slots = handoverSlots(total, Number(v["handover.silverPct"]), Number(v["handover.goldPct"]));

  // Ownership first: the new owner in, the admin's own site account out.
  const admin = await adminSiteIdentities(db);
  const { _id, agencyId: _a, userId: _u, role: _r, status: _s, invite: _i, updatedAt: _up, joinedAt: _j, ...rest } = ownerMembership({ agencyId: input.agencyId, userId: newOwner, now });
  await membersCol(db).updateOne({ agencyId: input.agencyId, userId: newOwner }, { $set: { role: "owner", status: "active", invite: null, joinedAt: now, updatedAt: now }, $setOnInsert: { _id, ...rest } } as never, { upsert: true });
  const adminIds = admin.userIds.filter((u) => u !== newOwner);
  if (adminIds.length) await membersCol(db).updateMany({ agencyId: input.agencyId, userId: { $in: adminIds }, role: "owner" }, { $set: { status: "removed", updatedAt: now } });
  await agenciesCol(db).updateOne({ _id: input.agencyId }, { $set: { handover: { at: now, from: admin.userIds[0] ?? null, to: newOwner, graceUntil: packageEnds(days, now), listings: total, silverSlots: slots.silver, goldSlots: slots.gold }, updatedAt: now } } as never);

  // The best-viewed live listings fill Gold first, then Silver.
  const best = (await props.find({ agencyId: input.agencyId, status: "published" }, { projection: { _id: 1 } }).sort({ "stats.views": -1, publishedAt: -1 }).limit(slots.gold + slots.silver).toArray()).map((d) => String(d._id));
  const made: { level: "silver" | "gold"; id: string; slots: number; filled: number }[] = [];
  for (const [level, n, from] of [["gold", slots.gold, 0], ["silver", slots.silver, slots.gold]] as const) {
    if (n < 1) continue;
    const id = await freePackage(db, input.agencyId, newOwner, level, n, days, now);
    const r = await attachListings(db, { agencyId: input.agencyId }, id, best.slice(from, from + n), { quiet: true });
    if ("added" in r) made.push({ level, id, slots: n, filled: r.added.length });
  }
  await notify(db, [newOwner], {
    kind: "promotion", title: `${String(agency["name"])} is yours`,
    body: `You own this agency now. For ${days} days you have no Basic listing limit${made.length ? `, plus a free ${made.map((p) => `${p.level === "gold" ? "Gold" : "Silver"} package (${p.slots} slots)`).join(" and ")}` : ""}. Add your own contact details in Agency settings.`,
    link: "/dashboard", dedupeKey: `handover:${input.agencyId}`,
  });
  return { agencyId: input.agencyId, newOwner, listings: total, welcomeDays: days, graceUntil: packageEnds(days, now).toISOString(), packages: made };
}
