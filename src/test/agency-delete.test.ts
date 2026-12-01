import { describe, expect, it } from "vitest";
import { deleteAgencyData } from "@/lib/admin-analytics.server";

/** A recording stand-in for MongoDB: it remembers what was asked of each collection. */
function fakeDb(listings: string[]) {
  const calls: string[] = [];
  const col = (name: string) => ({
    find: () => ({ toArray: async () => (name === "properties" ? listings.map((_id) => ({ _id })) : []) }),
    deleteMany: async (f: unknown) => { calls.push(`${name}.deleteMany ${JSON.stringify(f)}`); },
    deleteOne: async (f: unknown) => { calls.push(`${name}.deleteOne ${JSON.stringify(f)}`); },
    updateMany: async (f: unknown, u: unknown) => { calls.push(`${name}.updateMany ${JSON.stringify(f)} ${JSON.stringify(u).slice(0, 40)}`); },
  });
  return { db: { collection: col } as never, calls };
}

describe("deleteAgencyData", () => {
  it("removes the agency and everything it owns, but keeps payment records", async () => {
    const { db, calls } = fakeDb(["p1", "p2"]);
    const r = await deleteAgencyData(db, "ag1");
    expect(r).toEqual({ ok: true, listings: 2 });
    const all = calls.join("\n");
    for (const c of ["properties.deleteMany", "developments.deleteMany", "agencyReviews.deleteMany", "enquiries.deleteMany", "enquiryMessages.deleteMany", "agencies.deleteOne", "savedProperties.deleteMany", "importSources.deleteMany"]) expect(all).toContain(c);
    expect(all).toContain('agencyMembers.updateMany {"agencyId":"ag1"}');
    expect(all).not.toContain("payments");
    expect(all).toContain('"propertyId":{"$in":["p1","p2"]}');
  });
  it("does not touch saved properties when the agency had no listings", async () => {
    const { db, calls } = fakeDb([]);
    await deleteAgencyData(db, "ag2");
    expect(calls.join("\n")).not.toContain("savedProperties");
  });
});
