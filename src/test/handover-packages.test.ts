import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { handoverSlots, limitsExempt } from "@/lib/basic-limit";
import { attachListings, detachListing } from "@/lib/packages.server";
import { cannotJoin, packageEnds, rankInfo, tierNow } from "@/lib/promotions";
import type { Member } from "@/lib/dashboard.server";

const DAY = 86_400_000;

describe("limits for imported agencies and new owners", () => {
  it("an imported agency the admin owns has no limit", () => {
    expect(limitsExempt({ imported: true })).toMatchObject({ exempt: true, reason: "imported" });
    expect(limitsExempt({ imported: false })).toMatchObject({ exempt: false });
  });
  it("after a handover the new owner has no limit for the welcome period, then the normal rules", () => {
    const now = Date.now();
    const h = { graceUntil: new Date(now + 90 * DAY) };
    expect(limitsExempt({ imported: true, handover: h }, now)).toMatchObject({ exempt: true, reason: "welcome" });
    expect(limitsExempt({ imported: true, handover: h }, now + 91 * DAY)).toMatchObject({ exempt: false });
  });
  it("15% Silver and 10% Gold of all listings, rounded", () => {
    expect(handoverSlots(20, 15, 10)).toEqual({ silver: 3, gold: 2 });
    expect(handoverSlots(100, 15, 10)).toEqual({ silver: 15, gold: 10 });
    expect(handoverSlots(33, 15, 10)).toEqual({ silver: 5, gold: 3 });
    expect(handoverSlots(0, 15, 10)).toEqual({ silver: 0, gold: 0 });
  });
});

/** A small in-memory stand-in for the calls the package code makes. */
function fakeDb() {
  const data: Record<string, Record<string, any>[]> = { premiumPackages: [], properties: [] };
  const get = (o: any, path: string) => path.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
  const set = (o: any, path: string, v: unknown) => { const ks = path.split("."); let x = o; for (const k of ks.slice(0, -1)) x = x[k] ??= {}; x[ks.at(-1)!] = v; };
  const match = (d: any, q: Record<string, any>) => Object.entries(q).every(([k, v]) => {
    if (k === "$expr") return d.listingIds.length < d.slots;
    const val = get(d, k);
    if (v && typeof v === "object" && "$in" in v) return v.$in.includes(val);
    if (Array.isArray(val)) return val.includes(v);
    return val === v;
  });
  const collection = (name: string) => ({
    findOne: async (q: any) => data[name]!.find((d) => match(d, q)) ?? null,
    find: (q: any) => ({ toArray: async () => data[name]!.filter((d) => match(d, q)), sort: () => ({ limit: () => ({ toArray: async () => data[name]!.filter((d) => match(d, q)) }) }) }),
    updateOne: async (q: any, u: any) => {
      const d = data[name]!.find((x) => match(x, q)); if (!d) return { modifiedCount: 0 };
      for (const [k, v] of Object.entries(u.$set ?? {})) set(d, k, v);
      for (const [k, v] of Object.entries(u.$addToSet ?? {})) { d[k] ??= []; if (!d[k].includes(v)) d[k].push(v); }
      for (const [k, v] of Object.entries(u.$pull ?? {})) d[k] = d[k].filter((x: unknown) => x !== v);
      return { modifiedCount: 1 };
    },
  });
  return { db: { collection } as unknown as Db, data };
}

describe("a package from start to expiry", () => {
  const owner = { userId: "u1", agencyId: "a1", role: "owner", permissions: [] } as unknown as Member;
  const mkListing = (i: number) => ({ _id: `l${i}`, agencyId: "a1", status: "published", title: `Home ${i}`, promotion: {} });
  const setup = (silver: number, gold: number) => {
    const { db, data } = fakeDb();
    for (let i = 1; i <= 20; i++) data["properties"]!.push(mkListing(i));
    const now = new Date();
    const mk = (id: string, level: string, slots: number) => data["premiumPackages"]!.push({ _id: id, agencyId: "a1", slots, days: 90, level, source: "handover", startsAt: now, endsAt: packageEnds(90, now), listingIds: [] });
    mk("pk-silver", "silver", silver); mk("pk-gold", "gold", gold);
    return { db, data, now };
  };

  it("fills the free packages, lets the agency fill the rest and swap later, and everything drops to Basic at the end", async () => {
    const { db, data, now } = setup(3, 2);
    // Start: the best listings go in (3 Silver, 2 Gold).
    expect((await attachListings(db, { agencyId: "a1" }, "pk-gold", ["l1", "l2"]) as any).added).toEqual(["l1", "l2"]);
    expect((await attachListings(db, { agencyId: "a1" }, "pk-silver", ["l3", "l4"]) as any).added).toEqual(["l3", "l4"]);
    const byId = (id: string) => data["properties"]!.find((p) => p["_id"] === id)!;
    expect(rankInfo(byId("l1")["promotion"]).level).toBe("gold");
    expect(rankInfo(byId("l3")["promotion"])).toMatchObject({ level: "silver", source: "package", package: { id: "pk-silver" } });

    // Later: the agency uses the slot that was left open. The package is then full.
    expect((await attachListings(db, { agencyId: "a1" }, "pk-silver", ["l5"]) as any).added).toEqual(["l5"]);
    const full = await attachListings(db, { agencyId: "a1" }, "pk-silver", ["l6"]) as any;
    expect(full.added).toEqual([]); expect(full.skipped[0].reason).toMatch(/full/i);
    // A listing can sit in only one package at a time.
    expect(((await attachListings(db, { agencyId: "a1" }, "pk-gold", ["l3"]) as any).skipped[0].reason)).toMatch(/already in a package/i);

    // Swap: take one out, put another in, same slot.
    expect(await detachListing(db, owner, "pk-silver", "l4")).toEqual({ ok: true });
    expect(tierNow(byId("l4")["promotion"])).toBe("none");
    expect((await attachListings(db, { agencyId: "a1" }, "pk-silver", ["l6"]) as any).added).toEqual(["l6"]);

    // Through the term: still Silver or Gold on day 89, Basic the moment the 90 days are up.
    for (const id of ["l1", "l2", "l3", "l5", "l6"]) {
      const p = byId(id)["promotion"];
      expect(tierNow(p, now.getTime() + 89 * DAY)).not.toBe("none");
      expect(tierNow(p, now.getTime() + 91 * DAY)).toBe("none");
      expect(rankInfo(p, now.getTime() + 91 * DAY)).toMatchObject({ level: "none", source: "none", package: null });
    }
    expect(tierNow(byId("l1")["promotion"], now.getTime() + 50 * DAY)).toBe("gold");
    expect(tierNow(byId("l3")["promotion"], now.getTime() + 50 * DAY)).toBe("silver");
    // After the end nothing new can be added to the old package.
    expect(cannotJoin({ status: "published", inPackage: false }, { endsAt: packageEnds(90, now), slots: 3, attached: 1 }, now.getTime() + 91 * DAY)).toMatch(/ended/i);
  });

  it("a listing in a package and also boosted shows both and takes the higher level", () => {
    const now = Date.now();
    const info = rankInfo({ boostUntil: new Date(now + 5 * DAY), boostLevel: "gold", boostPaymentId: null, premiumUntil: new Date(now + 40 * DAY), premiumLevel: "silver", packageId: "pk-1", packagePaymentId: "pay-9" }, now);
    expect(info).toMatchObject({ level: "gold", source: "both", boost: { level: "gold", free: true }, package: { id: "pk-1", level: "silver", paymentId: "pay-9" } });
  });
});
