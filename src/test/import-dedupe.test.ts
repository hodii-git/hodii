import { describe, expect, it } from "vitest";
import { claimListing } from "@/lib/import/dedupe";

describe("claimListing", () => {
  it("lets the first copy of a listing through and names the owner for later copies", () => {
    const seen = new Map<string, string>();
    expect(claimListing(seen, 10001577, "a-list-real-estate")).toBeNull();
    expect(claimListing(seen, "10001577", "bueno-property-management")).toBe("a-list-real-estate");
    expect(claimListing(seen, 10001577, "a-list-real-estate")).toBe("a-list-real-estate");
  });
  it("treats different listings independently", () => {
    const seen = new Map<string, string>();
    expect(claimListing(seen, 1, "a")).toBeNull();
    expect(claimListing(seen, 2, "b")).toBeNull();
  });
});
