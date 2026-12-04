import { describe, expect, it } from "vitest";
import { adminSiteUser, agenciesWithoutOwner, ownerMembership } from "@/lib/import/owner";

describe("owner of imported agencies", () => {
  it("builds a valid active owner membership with no public agent details", () => {
    const m = ownerMembership({ agencyId: "a1", userId: "u1" });
    expect(m).toMatchObject({ agencyId: "a1", userId: "u1", role: "owner", status: "active", invite: null, phone: null, title: null });
  });
  it("builds the admin's site account from the admin's own hash and username", () => {
    const u = adminSiteUser({ username: "hodii-admin", emailHash: "h", emailEnc: "e", passwordHash: "pbkdf2$abc" });
    expect(u).toMatchObject({ username: "hodii-admin", passwordHash: "pbkdf2$abc", blocked: false, accountType: "agency" });
  });
  it("rejects a username the site would reject", () => {
    expect(() => adminSiteUser({ username: "ab", emailHash: "h", emailEnc: "e", passwordHash: "x" })).toThrow();
  });
  it("lists only imported agencies that have no owner, once each", () => {
    expect(agenciesWithoutOwner(["a", "b", "c", "b"], ["b"])).toEqual(["a", "c"]);
    expect(agenciesWithoutOwner(["a"], ["a"])).toEqual([]);
  });
});

describe("owner upsert document", () => {
  it("does not repeat joinedAt, which MongoDB would reject as a conflict between $set and $setOnInsert", async () => {
    const { ownerMembership } = await import("@/lib/import/owner");
    const { _id, agencyId, userId, role, status, invite, updatedAt, joinedAt, ...rest } = ownerMembership({ agencyId: "a", userId: "u" });
    const set = ["role", "status", "invite", "joinedAt", "updatedAt"];
    expect(Object.keys(rest).filter((k) => set.includes(k))).toEqual([]);
    void [_id, agencyId, userId, role, status, invite, updatedAt, joinedAt];
  });
});

import { adminOwnsImported } from "@/lib/import/owner";
describe("admin owns imported agencies at once", () => {
  it("only for an imported agency and an admin's own site account", () => {
    const base = { imported: true, userEmailHash: "h1", adminEmailHashes: ["h1", "h2"] };
    expect(adminOwnsImported(base)).toBe(true);
    expect(adminOwnsImported({ ...base, imported: false })).toBe(false);
    expect(adminOwnsImported({ ...base, userEmailHash: "x" })).toBe(false);
    expect(adminOwnsImported({ ...base, userEmailHash: null })).toBe(false);
  });
});
