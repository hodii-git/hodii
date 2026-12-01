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
