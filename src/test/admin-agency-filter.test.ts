import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { adminListings, agencyPropertyIds, agencySearchInput, listingsInput, searchAgencies } from "@/lib/admin-analytics.server";

/** Records the filter each collection is asked for, and answers with what it was given. */
function spyDb(data: Record<string, Record<string, unknown>[]>) {
  const seen: Record<string, unknown[]> = {};
  const cursor = (rows: Record<string, unknown>[]) => { const c: Record<string, unknown> = {}; for (const k of ["sort", "skip", "limit"]) c[k] = () => c; c["toArray"] = async () => rows; return c; };
  const db = { collection: (name: string) => ({
    find: (f: unknown) => { (seen[name] ??= []).push(f); return cursor(data[name] ?? []); },
    countDocuments: async (f: unknown) => { (seen[name + ":count"] ??= []).push(f); return (data[name] ?? []).length; },
  }) } as unknown as Db;
  return { db, seen };
}

describe("admin agency filter", () => {
  it("lists only one agency's listings when an agency is picked", async () => {
    const { db, seen } = spyDb({ properties: [], agencies: [] });
    await adminListings(db, listingsInput.parse({ agencyId: "ag-1", status: "all" }));
    expect(seen["properties"]![0]).toMatchObject({ agencyId: "ag-1" });
    expect(seen["properties:count"]![0]).toMatchObject({ agencyId: "ag-1" });
  });
  it("does not filter by agency when none is picked", async () => {
    const { db, seen } = spyDb({ properties: [], agencies: [] });
    await adminListings(db, listingsInput.parse({ status: "all" }));
    expect(seen["properties"]![0]).not.toHaveProperty("agencyId");
  });
  it("searches agencies by name or address name, escaping what was typed", async () => {
    const { db, seen } = spyDb({ agencies: [{ _id: "a1", name: "Acme Realty", slug: "acme-realty", kind: "estate_agency", address: { area: "Kilimani" }, logo: null }] });
    const out = await searchAgencies(db, "ac.me(");
    const f = seen["agencies"]![0] as { $or: { name: RegExp }[] };
    expect(f.$or[0]!.name.test("Ac.me( Homes")).toBe(true);
    expect(f.$or[0]!.name.test("Acxme Homes")).toBe(false);
    expect(out).toEqual([{ id: "a1", name: "Acme Realty", slug: "acme-realty", kind: "estate_agency", area: "Kilimani", logo: null }]);
  });
  it("lists agencies with nothing typed and trims the query", async () => {
    const { db, seen } = spyDb({ agencies: [] });
    await searchAgencies(db, "");
    expect(seen["agencies"]![0]).toEqual({});
    expect(agencySearchInput.parse({ q: "  acme  " }).q).toBe("acme");
  });
  it("finds the property ids that belong to an agency", async () => {
    const { db, seen } = spyDb({ properties: [{ _id: "p1" }, { _id: "p2" }] });
    expect(await agencyPropertyIds(db, "ag-1")).toEqual(["p1", "p2"]);
    expect(seen["properties"]![0]).toEqual({ agencyId: "ag-1" });
  });
});
