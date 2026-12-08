/**
 * The same portal listing can be scraped under more than one agency, but the database holds one property per source listing
 * (unique source.kind + source.externalId). The first copy seen wins and later copies are skipped.
 * Returns the folder that already has the listing, or null when this is the first copy (and claims it).
 */
export function claimListing(seen: Map<string, string>, externalId: string | number, folder: string): string | null {
  const id = String(externalId);
  const owner = seen.get(id);
  if (owner !== undefined) return owner;
  seen.set(id, folder);
  return null;
}

export type OwnerInput = { folderAgencyId: string; folderSourceId: string | null; folderSlug: string; bySourceId: Map<string, string> };
export type OwnerRecord = { detail: { analytics?: { agencyId?: string | null } | null; sourceAgencyId?: string | null; agencySlug?: string | null } };
export type OwnerVerdict = { verdict: "ok" | "reroute" | "misfiled" | "unverified"; agencyId: string; seenId: string | null };

/**
 * Whose listing is this? The listing page names its own agency, and that, not the folder it was saved in, decides.
 *   ok          the page names the folder's agency (or, with no id on the page, links to the folder's slug)
 *   reroute     the page names another agency we have imported: attach it there
 *   misfiled    the page names an agency we do not have (or a different slug): leave it out
 *   unverified  the page names nobody: left out unless allowed
 */
export function checkOwner(a: OwnerInput, rec: OwnerRecord, allowUnverified = false): OwnerVerdict {
  const seenId = (rec.detail.analytics?.agencyId ?? rec.detail.sourceAgencyId ?? null)?.toLowerCase() ?? null;
  const out = (verdict: OwnerVerdict["verdict"], agencyId = a.folderAgencyId): OwnerVerdict => ({ verdict, agencyId, seenId });
  if (seenId) {
    const mine = a.bySourceId.get(seenId);
    if (mine === a.folderAgencyId) return out("ok");
    if (mine) return out("reroute", mine);
    if (a.folderSourceId) return a.folderSourceId.toLowerCase() === seenId ? out("ok") : out("misfiled");
  }
  const slug = rec.detail.agencySlug;
  if (slug) return slug === a.folderSlug ? out("ok") : out("misfiled");
  return allowUnverified ? out("ok") : out("unverified");
}
