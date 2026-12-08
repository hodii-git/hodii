import { describe, expect, it } from "vitest";
import { checkOwner } from "@/lib/import/dedupe";

const BUENO = "bbbbbbbb-0000-4000-8000-000000000001", REAL = "aaaaaaaa-0000-4000-8000-000000000002", UNKNOWN = "cccccccc-0000-4000-8000-000000000003";
const hodiiBueno = "H-BUENO", hodiiReal = "H-REAL";
const a = { folderAgencyId: hodiiBueno, folderSourceId: BUENO, folderSlug: "bueno-homes", bySourceId: new Map([[BUENO, hodiiBueno], [REAL, hodiiReal]]) };
const page = (agencyId: string | null, agencySlug: string | null = null) => ({ detail: { analytics: agencyId ? { agencyId } : null, agencySlug } });

describe("which agency a scraped listing belongs to", () => {
  it("a listing whose page names the folder's agency is kept there", () => {
    expect(checkOwner(a, page(BUENO))).toMatchObject({ verdict: "ok", agencyId: hodiiBueno });
  });
  it("a listing filed under Bueno whose page names another imported agency goes to that agency", () => {
    expect(checkOwner(a, page(REAL))).toMatchObject({ verdict: "reroute", agencyId: hodiiReal });
  });
  it("a listing whose page names an agency we never imported is skipped, not given to the folder", () => {
    expect(checkOwner(a, page(UNKNOWN)).verdict).toBe("misfiled");
  });
  it("without an id the page's agency slug decides", () => {
    expect(checkOwner(a, page(null, "bueno-homes")).verdict).toBe("ok");
    expect(checkOwner(a, page(null, "someone-else")).verdict).toBe("misfiled");
  });
  it("a page that names nobody is skipped unless allowed", () => {
    expect(checkOwner(a, page(null)).verdict).toBe("unverified");
    expect(checkOwner(a, page(null), true).verdict).toBe("ok");
  });
  it("ids compare without caring about letter case", () => {
    expect(checkOwner(a, page(BUENO.toUpperCase())).verdict).toBe("ok");
  });
  it("when the folder agency's own site id is unknown, a different named agency we hold still wins, and an unknown one falls back to the slug", () => {
    const blind = { ...a, folderSourceId: null };
    expect(checkOwner(blind, page(REAL)).verdict).toBe("reroute");
    expect(checkOwner(blind, page(UNKNOWN, "bueno-homes")).verdict).toBe("ok");
  });
});
