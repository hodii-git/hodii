import { describe, expect, it } from "vitest";
import { AGENCY_DEFAULT_COLUMNS, AGENCY_MAX_PAGE_SIZE, agencyColumns, agencyPageSize } from "../lib/agency-grid";

describe("agency directory grid", () => {
  it("counts columns the way CSS auto-fill does (18rem cards, 1rem gap)", () => {
    expect(agencyColumns(300, 16)).toBe(1);
    expect(agencyColumns(591, 16)).toBe(1);
    expect(agencyColumns(592, 16)).toBe(2);
    expect(agencyColumns(1760, 16)).toBe(5);
    expect(agencyColumns(1900, 16)).toBe(6);
  });

  it("falls back to the wide-screen default when it cannot measure", () => {
    expect(agencyColumns(0, 16)).toBe(AGENCY_DEFAULT_COLUMNS);
    expect(agencyColumns(NaN, 16)).toBe(AGENCY_DEFAULT_COLUMNS);
    expect(agencyColumns(1200, 0)).toBe(AGENCY_DEFAULT_COLUMNS);
  });

  it("always asks for whole rows, never a partial last row on a full page", () => {
    for (let cols = 1; cols <= 12; cols++) {
      const size = agencyPageSize(cols);
      expect(size % cols).toBe(0);
      expect(size).toBeLessThanOrEqual(AGENCY_MAX_PAGE_SIZE);
      expect(size).toBeGreaterThanOrEqual(Math.min(12, AGENCY_MAX_PAGE_SIZE));
    }
  });
});
