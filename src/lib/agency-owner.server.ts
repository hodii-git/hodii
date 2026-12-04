import type { Db } from "mongodb";
import { accounts } from "./admin.server";
import { agenciesCol, membersCol } from "./agency.server";
import { emailHash, ensureAuthIndexes, users } from "./auth.server";
import { encrypt } from "./community.server";
import { adminOwnsImported, adminSiteUser, agenciesWithoutOwner, ownerMembership } from "./import/owner";

/**
 * Agencies the scraper imported belong to nobody until the real agency claims them. Until then the first admin owns them,
 * through a normal site account made from the admin's own email, username and password hash (so the sign-in is the same).
 * Later the admin can invite the real owner from the agency's Team page.
 */

/** Ids of imported agencies: the ones the importer recorded, and any still flagged with the placeholder contact. */
async function importedAgencyIds(db: Db): Promise<string[]> {
  const ids = new Set<string>();
  for await (const r of db.collection("importSources").find({ kind: "agency" }, { projection: { agencyId: 1 } })) if (r["agencyId"]) ids.add(String(r["agencyId"]));
  for await (const r of agenciesCol(db).find({ "contact.placeholder": true }, { projection: { _id: 1 } })) ids.add(String(r._id));
  if (!ids.size) return [];
  const real = await agenciesCol(db).find({ _id: { $in: [...ids] }, handover: { $exists: false } }, { projection: { _id: 1 } }).toArray();
  return real.map((a) => String(a._id));
}

async function withoutOwner(db: Db) {
  const imported = await importedAgencyIds(db);
  if (!imported.length) return { imported, missing: [] as string[] };
  const owned = await membersCol(db).distinct("agencyId", { agencyId: { $in: imported }, role: "owner", status: "active" });
  return { imported, missing: agenciesWithoutOwner(imported, owned.map(String)) };
}

/** How many imported agencies there are and how many still have no owner. */
export async function importedOwnerStatus(db: Db) {
  const { imported, missing } = await withoutOwner(db);
  return { imported: imported.length, withoutOwner: missing.length };
}

/** The oldest enabled admin: the one account that owns imports, so every run picks the same person. */
async function primaryAdmin(db: Db) {
  const a = await accounts(db).find({ role: "admin", disabled: false }).sort({ createdAt: 1 }).limit(1).next();
  if (!a) throw new Error("There is no admin account yet");
  return a;
}

/** The admin's normal site account: found by email, or created with the admin's password hash. Returns its id. */
export async function ensureAdminSiteAccount(db: Db): Promise<{ id: string; username: string; email: string; created: boolean }> {
  const admin = await primaryAdmin(db);
  await ensureAuthIndexes(db);
  const hash = await emailHash(admin.email);
  const found = await users(db).findOne({ emailHash: hash }, { projection: { _id: 1, username: 1 } });
  if (found) return { id: found._id, username: found.username, email: admin.email, created: false };
  const doc = adminSiteUser({ username: admin.username, emailHash: hash, emailEnc: await encrypt(admin.email.toLowerCase()), passwordHash: admin.passwordHash });
  try { await users(db).insertOne(doc as never); }
  catch (e) {
    const dup = e as { code?: number; keyPattern?: Record<string, unknown> };
    if (dup.code !== 11000) throw e;
    if (dup.keyPattern?.["username"]) throw new Error(`The username "${admin.username}" is already used by another site account. Rename that account or the admin first.`);
    const again = await users(db).findOne({ emailHash: hash }, { projection: { _id: 1, username: 1 } });
    if (!again) throw e;
    return { id: again._id, username: again.username, email: admin.email, created: false };
  }
  return { id: doc._id, username: doc.username, email: admin.email, created: true };
}

export async function isImported(db: Db, agencyId: string): Promise<boolean> {
  return !!(await db.collection("importSources").findOne({ kind: "agency", agencyId }, { projection: { _id: 1 } }))
    || !!(await agenciesCol(db).findOne({ _id: agencyId, "contact.placeholder": true }, { projection: { _id: 1 } }));
}

/** Ids and email hashes of the admin team, so their site accounts can be told apart from a real owner's. */
export async function adminSiteIdentities(db: Db) {
  const admins = await accounts(db).find({ role: "admin", disabled: false }).limit(20).toArray();
  const hashes = await Promise.all(admins.map((a) => emailHash(a.email)));
  const siteUsers = hashes.length ? await users(db).find({ emailHash: { $in: hashes } }, { projection: { _id: 1 } }).toArray() : [];
  return { hashes, userIds: siteUsers.map((u) => String(u._id)) };
}

/** Makes the admin the owner of every imported agency that has none. Safe to repeat: agencies that already have an owner are left alone. */
export async function assignAdminOwner(db: Db) {
  const { imported, missing } = await withoutOwner(db);
  if (!missing.length) return { imported: imported.length, assigned: 0, owner: null as null | { username: string; email: string; created: boolean } };
  const owner = await ensureAdminSiteAccount(db);
  const now = new Date();
  for (let i = 0; i < missing.length; i += 500) {
    const ops = missing.slice(i, i + 500).map((agencyId) => {
      const { _id, agencyId: _a, userId: _u, role: _r, status: _s, invite: _i, updatedAt: _up, joinedAt: _j, ...rest } = ownerMembership({ agencyId, userId: owner.id, now });
      return { updateOne: { filter: { agencyId, userId: owner.id }, update: { $set: { role: "owner" as const, status: "active" as const, invite: null, joinedAt: now, updatedAt: now }, $setOnInsert: { _id, ...rest } }, upsert: true } };
    });
    await membersCol(db).bulkWrite(ops as never, { ordered: false });
  }
  return { imported: imported.length, assigned: missing.length, owner: { username: owner.username, email: owner.email, created: owner.created } };
}

/**
 * Opening an imported agency's dashboard as the site admin works at once, without waiting for the daily owner sweep or a button:
 * if this agency was imported and the signed-in site account belongs to an admin, the owner membership is created now.
 * Returns true when access was granted.
 */
export async function grantAdminOwnerNow(db: Db, userId: string, agencyId: string): Promise<boolean> {
  // Once handed to a real owner the agency is theirs: the admin does not get it back by opening the dashboard.
  if (await agenciesCol(db).findOne({ _id: agencyId, handover: { $exists: true } }, { projection: { _id: 1 } })) return false;
  const imported = await isImported(db, agencyId);
  if (!imported) return false;
  const user = await users(db).findOne({ _id: userId }, { projection: { emailHash: 1 } });
  const admins = await accounts(db).find({ role: "admin", disabled: false }).limit(20).toArray();
  const adminEmailHashes = await Promise.all(admins.map((a) => emailHash(a.email)));
  if (!adminOwnsImported({ imported, userEmailHash: user?.emailHash ?? null, adminEmailHashes })) return false;
  const now = new Date();
  const { _id, agencyId: _a, userId: _u, role: _r, status: _s, invite: _i, updatedAt: _up, joinedAt: _j, ...rest } = ownerMembership({ agencyId, userId, now });
  await membersCol(db).updateOne({ agencyId, userId }, { $set: { role: "owner", status: "active", invite: null, joinedAt: now, updatedAt: now }, $setOnInsert: { _id, ...rest } } as never, { upsert: true });
  return true;
}
