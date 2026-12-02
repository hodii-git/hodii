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
