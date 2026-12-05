import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { applyMapAsk, askFrom, basicSearch, nearIn } from "@/lib/ai-search.server";
import { forgetAreas, resolveNear, resolvePlaces, type Geocoder, type PlaceHit } from "@/lib/places.server";
import type { AiStatus } from "@/lib/ai-search.server";

// The map is searched by name: nothing about any landmark is built in. These stand-ins play the map.
const MAP: Record<string, PlaceHit> = {
  "sarit centre": { id: "1", label: "Sarit Centre", detail: "Westlands, Nairobi", kind: "place", lat: -1.2597, lng: 36.8029 },
  "uon": { id: "2", label: "University of Nairobi", detail: "Nairobi", kind: "place", lat: -1.2794, lng: 36.8167 },
  "strathmore university": { id: "3", label: "Strathmore University", detail: "Madaraka, Nairobi", kind: "place", lat: -1.3098, lng: 36.8123 },
  "karen primary school": { id: "4", label: "Karen Primary School", detail: "Karen, Nairobi", kind: "place", lat: -1.3249, lng: 36.7089 },
};
const geocode: Geocoder = async (q) => { const k = q.toLowerCase().replace(/,.*$/, "").trim(); return MAP[k] ? [MAP[k]!] : []; };
const status = { limit: 0 } as unknown as AiStatus;
const ask = (text: string, current?: object) => basicSearch(null, { text, current: current as never }, status, geocode).then((r) => { if (!r.ok) throw new Error("no"); return r; });

describe("reading a distance from a place", () => {
  it("within 3km of a mall", async () => {
    const r = await ask("2 bedroom apartment within 3km of Sarit Centre under 80k");
    expect(r.criteria.circle).toMatchObject({ radiusM: 3000, label: "Sarit Centre" });
    expect(r.criteria).toMatchObject({ bedroomsMin: 2, priceMax: 80000 });
    expect(r.criteria.q).toBeUndefined();
    expect(r.reply).toMatch(/3 km of Sarit Centre/);
  });
  it("metres, and the walking-distance phrasing", () => {
    expect(nearIn("flat 500 metres from UON", false).ask).toMatchObject({ place: "UON", radiusKm: 0.5 });
    expect(nearIn("a place in walking distance from Strathmore University for rent", false).ask).toMatchObject({ place: "Strathmore University", radiusKm: 1 });
    expect(nearIn("3 bedroom 2km around Karen Primary School", false).ask).toMatchObject({ place: "Karen Primary School", radiusKm: 2 });
  });
  it("money is not a distance", () => { expect(nearIn("2 bedroom under 50k", false).ask).toBeNull(); expect(nearIn("a 3m house", false).ask).toBeNull(); });
  it("'not so far from' and 'close to' use a sensible default distance", async () => {
    const r = await ask("not so far from UON");
    expect(r.criteria.circle).toMatchObject({ radiusM: 2000, label: "University of Nairobi" });
  });
});

describe("changing the distance already set", () => {
  const pin = { circle: { lat: -1.2597, lng: 36.8029, radiusM: 3000, label: "Sarit Centre" }, bedroomsMin: 2 };
  it("reduce and increase", async () => {
    expect((await ask("reduce the distance", pin)).criteria.circle).toMatchObject({ radiusM: 1500, label: "Sarit Centre" });
    expect((await ask("make it wider", pin)).criteria.circle).toMatchObject({ radiusM: 6000, label: "Sarit Centre" });
    expect((await ask("closer", pin)).criteria.bedroomsMin).toBe(2);
  });
  it("closer to a new place moves the pin and tightens it", async () => {
    expect((await ask("closer to UON", pin)).criteria.circle).toMatchObject({ radiusM: 1500, label: "University of Nairobi" });
  });
  it("a follow-up about price keeps the pin; a new place replaces it; removing drops it", async () => {
    expect((await ask("make it cheaper max 50k", pin)).criteria).toMatchObject({ priceMax: 50000, circle: { label: "Sarit Centre" } });
    expect((await ask("in Kilimani", pin)).criteria.circle).toBeUndefined();
    expect((await ask("remove the distance", pin)).criteria.circle).toBeUndefined();
    expect((await ask("start over, 1 bedroom", pin)).criteria.circle).toBeUndefined();
  });
  it("without a pin 'closer' is just a word", async () => { expect((await ask("something closer")).criteria.circle).toBeUndefined(); });
});

describe("a place the map does not know", () => {
  it("says so and keeps what it had", async () => {
    const none = await resolveNear({ place: "Nowhere Plaza", radiusKm: 2 }, undefined, geocode);
    expect(none?.circle).toBeUndefined(); expect(none?.note).toMatch(/could not find/);
    const r = await applyMapAsk(null, { bedroomsMin: 2 }, { circle: { lat: -1.3, lng: 36.8, radiusM: 2000, label: "X" } }, { near: { place: "Nowhere Plaza" } }, geocode);
    expect(r.notes[0]).toMatch(/Nowhere Plaza/); expect(r.criteria.circle).toMatchObject({ label: "X" });
  });
  it("distances stay between 500 m and 50 km", async () => {
    expect((await resolveNear({ place: "UON", radiusKm: 0.1 }, undefined, geocode))?.circle?.radiusM).toBe(500);
    expect((await resolveNear({ place: "UON", radiusKm: 900 }, undefined, geocode))?.circle?.radiusM).toBe(50_000);
  });
});

beforeEach(() => forgetAreas());

describe("what the AI sends back", () => {
  it("keeps only well-formed near and places", () => {
    expect(askFrom({ near: { place: " Sarit Centre ", radiusKm: "3", change: "bogus" }, places: ["Kikuyu", "", 5, "Gigiri"] })).toEqual({ near: { place: "Sarit Centre", radiusKm: 3 }, places: ["Kikuyu", "Gigiri"] });
    expect(askFrom({ near: { change: "smaller" } })).toEqual({ near: { change: "smaller" } });
    expect(askFrom(null)).toEqual({});
  });
  it("several places become area filters when they are estates with listings", async () => {
    const db = { collection: () => ({ aggregate: () => ({ toArray: async () => [
      { _id: { c: "kiambu", a: "kikuyu" }, name: "Kikuyu", county: "Kiambu", code: 22 },
      { _id: { c: "nairobi", a: "gigiri" }, name: "Gigiri", county: "Nairobi", code: 47 },
    ] }) }) } as unknown as Db;
    const r = await resolvePlaces(db, ["Kikuyu", "Gigiri"]);
    expect(r.areaSlugs.sort()).toEqual(["gigiri", "kikuyu"]); expect(r.countyCodes).toEqual([]);
    const m = await applyMapAsk(db, { q: "Kikuyu", listingType: "rent" }, undefined, { places: ["Kikuyu", "Gigiri"] });
    expect(m.criteria).toMatchObject({ listingType: "rent", areaSlugs: expect.arrayContaining(["kikuyu", "gigiri"]) }); expect(m.criteria.q).toBeUndefined();
  });
});

describe("several places in plain words (no AI)", () => {
  const db = { collection: () => ({ aggregate: () => ({ toArray: async () => ["Kileleshwa", "Kilimani", "Westlands", "Lavington"].map((n) => ({ _id: { c: "nairobi", a: n.toLowerCase() }, name: n, county: "Nairobi", code: 47 })) }) }) } as unknown as Db;
  const go = (text: string, current?: object) => basicSearch(db, { text, current: current as never }, status, geocode).then((r) => (r.ok ? r.criteria : ({} as never)));
  it("'A or B' and 'A and B' keep both", async () => {
    expect((await go("Kileleshwa or kilimani")).areaSlugs?.sort()).toEqual(["kileleshwa", "kilimani"]);
    expect((await go("3 bedroom apartment in Kilimani, Lavington and Westlands under 90k")).areaSlugs?.sort()).toEqual(["kilimani", "lavington", "westlands"]);
  });
  it("'or kilimani' on a follow-up adds to the place already chosen", async () => {
    const c = await go("Or kilimani", { q: "Kileleshwa", areaSlugs: ["kileleshwa"], bedroomsMin: 3 });
    expect(c.areaSlugs?.sort()).toEqual(["kileleshwa", "kilimani"]); expect(c.bedroomsMin).toBe(3);
  });
  it("'2 bed and 3 bath' is not two places", async () => { expect((await go("2 bed and 3 bath")).areaSlugs).toBeUndefined(); });
});
