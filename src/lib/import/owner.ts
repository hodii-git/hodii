import { agencyMemberSchema, userSchema } from "@/lib/mongodb/property-schemas";
import type { z } from "zod";

// Imported agencies (from the scraper) belong to nobody until a real agency claims them. Until then the Hodii admin owns them,
// signed in with the same email, username and password as the admin console. Pure helpers: the database work is in agency-owner.server.ts.

/** The owner membership for one agency. Public agent fields stay empty: the admin is a holder, not a listed agent. */
export function ownerMembership(a: { agencyId: string; userId: string; id?: string; now?: Date }): z.infer<typeof agencyMemberSchema> {
  const now = a.now ?? new Date();
  return agencyMemberSchema.parse({
    _id: a.id ?? crypto.randomUUID(), schemaVersion: 1, agencyId: a.agencyId, userId: a.userId, role: "owner", status: "active", invite: null,
    title: null, phone: null, whatsapp: null, photoUrl: null, bio: null, joinedAt: now, createdAt: now, updatedAt: now,
  });
}

/**
 * The normal sign-in account for the admin. The password is carried over as the stored hash, so it is the same password
 * as the admin console and nobody ever sees it in clear.
 */
export function adminSiteUser(a: { id?: string; username: string; emailHash: string; emailEnc: string; passwordHash: string; now?: Date }): z.infer<typeof userSchema> {
  const now = a.now ?? new Date();
  return userSchema.parse({
    _id: a.id ?? crypto.randomUUID(), schemaVersion: 1, emailHash: a.emailHash, emailEnc: a.emailEnc, username: a.username, passwordHash: a.passwordHash,
    blocked: false, createdAt: now, lastSignInAt: null, accountType: "agency",
  });
}

/** Imported agencies that have no active owner yet, in the order given. */
export function agenciesWithoutOwner(importedIds: readonly string[], ownedIds: Iterable<string>): string[] {
  const owned = new Set(ownedIds);
  return [...new Set(importedIds)].filter((id) => !owned.has(id));
}

/** The site admin owns every imported agency that nobody has claimed: true when the agency is imported and the signed-in account is an admin's own site account. */
export function adminOwnsImported(a: { imported: boolean; userEmailHash: string | null; adminEmailHashes: readonly string[] }): boolean {
  return a.imported && !!a.userEmailHash && a.adminEmailHashes.includes(a.userEmailHash);
}
