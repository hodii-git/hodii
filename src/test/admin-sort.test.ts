import { describe, expect, it } from "vitest";
import { AGENCY_SORTS, COMMENT_SORTS, LISTING_SORTS, PAYMENT_SORTS, REVIEW_SORTS, USER_SORTS, computedSort, sortValues, storedSort } from "@/lib/admin-sort";

const ALL = { LISTING_SORTS, AGENCY_SORTS, USER_SORTS, COMMENT_SORTS, PAYMENT_SORTS, REVIEW_SORTS };

describe("admin sorts", () => {
  it("has unique values and labels in every list", () => {
    for (const [name, list] of Object.entries(ALL)) {
      expect(new Set(list.map((o) => o.value)).size, name).toBe(list.length);
      expect(new Set(list.map((o) => o.label)).size, name).toBe(list.length);
    }
  });
  it("offers the sorts that were asked for on listings", () => {
    const v = LISTING_SORTS.map((o) => o.value);
    for (const k of ["latest", "oldest", "price_high", "price_low", "enquiries_high", "enquiries_low", "phone_high", "comments_high", "comments_low", "title_az", "title_za"]) expect(v).toContain(k);
  });
  it("offers latest, oldest and A to Z on agencies", () => {
    const v = AGENCY_SORTS.map((o) => o.value);
    for (const k of ["latest", "oldest", "name_az", "name_za", "listings_high", "listings_low"]) expect(v).toContain(k);
  });
  it("sorts stored fields with _id as the tie-breaker", () => {
    expect(storedSort(LISTING_SORTS, "price_high", "updated")).toEqual({ "price.amount": -1, _id: 1 });
    expect(storedSort(LISTING_SORTS, "title_az", "updated")).toEqual({ title: 1, _id: 1 });
  });
  it("falls back for an unknown value", () => {
    expect(storedSort(LISTING_SORTS, "anything; drop", "updated")).toEqual({ updatedAt: -1, _id: 1 });
  });
  it("marks counted sorts as computed and drops them from the stored sort", () => {
    expect(computedSort(LISTING_SORTS, "comments_high")).toEqual({ field: "comments", dir: -1 });
    expect(computedSort(LISTING_SORTS, "comments_low")).toEqual({ field: "comments", dir: 1 });
    expect(computedSort(AGENCY_SORTS, "listings_low")).toEqual({ field: "liveListings", dir: 1 });
    expect(computedSort(LISTING_SORTS, "price_high")).toBeNull();
    expect(storedSort(LISTING_SORTS, "comments_high", "updated")).toEqual({ _id: 1 });
  });
  it("lists every value for a zod enum", () => {
    expect(sortValues(COMMENT_SORTS)).toEqual(["latest", "oldest"]);
  });
});
