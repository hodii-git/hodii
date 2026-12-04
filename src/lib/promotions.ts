/** Rules for paid visibility. Pure, so the money-adjacent logic is tested without a database. */

/**
 * Two paid levels, however they were bought. A single-listing boost and a package slot both put a listing at Silver or Gold, and
 * ranking, the card and the badge look only at the level. Old listings with no level recorded read as before: a boost is Silver, a package is Gold.
 */
export type Level = "silver" | "gold";
export const LEVELS = ["silver", "gold"] as const;
export type Promotion = { boostUntil?: Date | null | undefined; premiumUntil?: Date | null | undefined; boostLevel?: Level | null | undefined; premiumLevel?: Level | null | undefined };
export type Tier = "none" | Level;
const WEIGHT: Record<Tier, number> = { none: 0, silver: 1, gold: 2 };
export const higherTier = (a: Tier, b: Tier): Tier => (WEIGHT[a] >= WEIGHT[b] ? a : b);
export const isLevel = (x: unknown): x is Level => x === "silver" || x === "gold";

const live = (d: Date | null | undefined, now: number) => d instanceof Date && d.getTime() > now;

/** What a listing is right now: the higher of whatever is running. */
export function tierNow(p: Promotion | null | undefined, now = Date.now()): Tier {
  let t: Tier = "none";
  if (live(p?.boostUntil, now)) t = higherTier(t, isLevel(p?.boostLevel) ? p!.boostLevel! : "silver");
  if (live(p?.premiumUntil, now)) t = higherTier(t, isLevel(p?.premiumLevel) ? p!.premiumLevel! : "gold");
  return t;
}

/** Whole days left on a run, rounded down. */
const daysLeft = (until: Date, now: number) => Math.max(0, Math.floor((until.getTime() - now) / 86_400_000));

/**
 * What a paid boost does to a listing's boost run. Same level: it adds to the end of the current run. Gold bought while Silver is running:
 * Gold starts now and the Silver days still left are credited as Gold days at the price ratio, so nothing paid for is lost.
 * Silver bought while Gold is running: it only adds to the Gold run (the listing never drops a level it already paid for).
 */
export function applyBoost(cur: { until?: Date | null | undefined; level?: Level | null | undefined }, bought: Level, days: number, goldMultiplier: number, now = new Date()): { until: Date; level: Level } {
  const running = cur.until instanceof Date && cur.until.getTime() > now.getTime();
  const level: Level = running && isLevel(cur.level) ? cur.level : running ? "silver" : bought;
  const add = (from: Date, n: number) => new Date(from.getTime() + n * 86_400_000);
  if (!running) return { until: add(now, days), level: bought };
  if (level === bought) return { until: add(cur.until!, days), level };
  if (level === "silver" && bought === "gold") {
    const credit = Math.floor(daysLeft(cur.until!, now.getTime()) / Math.max(1, goldMultiplier));
    return { until: add(now, days + credit), level: "gold" };
  }
  return { until: add(cur.until!, days), level: "gold" }; // Gold running, Silver bought
}

/** The stored summary: tier now, and the latest end date of anything still running (so a plain `until > now` check keeps working). */
export function summarise(p: Promotion, now = Date.now()): { tier: Tier; until: Date | null } {
  const ends = [p.boostUntil, p.premiumUntil].filter((d): d is Date => d instanceof Date && d.getTime() > now);
  return { tier: tierNow(p, now), until: ends.length ? new Date(Math.max(...ends.map((d) => d.getTime()))) : null };
}

/* ---------- Premium packages ---------- */

export type PackagePrice = { priceKes: number; slots: number; days: number; extraSlots: number; level: Level };

/** Base price covers the standard number of slots; each slot above that costs extra. A Gold package costs the Silver price times the Gold multiplier. Never trust the browser: this runs on the server. */
export function packagePrice(slots: number, v: { priceKes: number; slots: number; days: number; extraSlotKes: number; maxSlots: number; goldMultiplier?: number }, level: Level = "silver"): PackagePrice | null {
  if (!Number.isInteger(slots) || slots < 1 || slots > v.maxSlots) return null;
  const extraSlots = Math.max(0, slots - v.slots);
  const silver = v.priceKes + extraSlots * v.extraSlotKes;
  const priceKes = level === "gold" ? Math.round((silver * Math.max(1, v.goldMultiplier ?? 2)) / 10) * 10 : silver;
  return { priceKes, slots, days: v.days, extraSlots, level };
}

export type PackageState = "active" | "expired";
export const packageState = (endsAt: Date, now = Date.now()): PackageState => (endsAt.getTime() > now ? "active" : "expired");
export const slotsFree = (slots: number, attached: number) => Math.max(0, slots - attached);

/** Why a listing cannot join a package right now, or null when it can. */
export function cannotJoin(l: { status: string; inPackage: boolean }, pkg: { endsAt: Date; slots: number; attached: number }, now = Date.now()): string | null {
  if (pkg.endsAt.getTime() <= now) return "This package has ended. Renew it first.";
  if (l.inPackage) return "This listing is already in a package.";
  // Live listings, and ones waiting to go live (a draft, a frozen or an expired listing goes live when it joins).
  if (!["published", "pending_review", "draft", "frozen", "expired"].includes(l.status)) return "Only live listings, drafts, frozen and expired listings can join a package.";
  if (pkg.attached >= pkg.slots) return "This package is full. Remove a listing or buy another package.";
  return null;
}

/** The end date of a package that starts now. */
export const packageEnds = (days: number, from = new Date()) => new Date(from.getTime() + days * 86_400_000);

/* ---------- Expiry notices ---------- */

export type Ending = { until: Date };
/** Splits things that end into "soon" (within `noticeDays`, still running) and "ended" (ended in the last `graceDays`, so the notice is sent once, not forever). */
export function classifyEnding(until: Date, noticeDays: number, now = Date.now(), graceDays = 3): "soon" | "ended" | "other" {
  const t = until.getTime();
  if (t > now && t - now <= noticeDays * 86_400_000) return "soon";
  if (t <= now && now - t <= graceDays * 86_400_000) return "ended";
  return "other";
}

/* ---------- Search mix ---------- */

/**
 * Orders results so paid listings are lifted but never take over a page.
 * `items` arrive best first. Within every page of `pageSize`, at most `maxPaidPct`% may be paid; paid listings that do not fit
 * wait for the next page, and unpaid ones fill the gap, so nothing is dropped and relevance order is kept inside each group.
 */
export function mixPaid<T extends { paid: boolean }>(items: readonly T[], pageSize: number, maxPaidPct: number): T[] {
  const maxPaid = Math.max(0, Math.floor((pageSize * maxPaidPct) / 100));
  const paid = items.filter((i) => i.paid), free = items.filter((i) => !i.paid);
  const out: T[] = [];
  let pi = 0, fi = 0;
  const original = new Map(items.map((it, idx) => [it, idx] as const));
  while (pi < paid.length || fi < free.length) {
    const page: T[] = [];
    let paidOnPage = 0;
    while (page.length < pageSize && (pi < paid.length || fi < free.length)) {
      const nextPaid = paid[pi], nextFree = free[fi];
      const canPaid = nextPaid !== undefined && paidOnPage < maxPaid;
      if (canPaid && (nextFree === undefined || original.get(nextPaid)! < original.get(nextFree)!)) { page.push(nextPaid); pi++; paidOnPage++; }
      else if (nextFree !== undefined) { page.push(nextFree); fi++; }
      else if (canPaid) { page.push(nextPaid!); pi++; paidOnPage++; }
      else if (nextPaid !== undefined) { page.push(nextPaid); pi++; paidOnPage++; } // only paid ones are left: the cap cannot leave a page empty
    }
    out.push(...page);
  }
  return out;
}

/* ---------- Where a listing's level comes from ---------- */

export type RankInfo = {
  level: Tier;
  /** What is giving the listing its level right now. A free boost from staff is a boost with `free: true`. */
  source: "none" | "boost" | "package" | "both";
  boost: { level: Level; until: string; free: boolean; paymentId: string | null } | null;
  package: { id: string; level: Level; until: string; paymentId: string | null; meta?: PackageMeta | undefined } | null;
};
/** Facts about the package a listing sits in, filled in from the package record. */
export type PackageMeta = { slots: number; used: number; startsAt: string; endsAt: string; source: "purchase" | "handover"; days: number };
type PromotionDoc = Promotion & { boostPaymentId?: string | null | undefined; packageId?: string | null | undefined; packagePaymentId?: string | null | undefined };

export function rankInfo(p: PromotionDoc | null | undefined, now = Date.now()): RankInfo {
  const boosting = live(p?.boostUntil, now);
  const packaged = live(p?.premiumUntil, now) && !!p?.packageId;
  const legacyPackage = live(p?.premiumUntil, now) && !p?.packageId;
  const boost = boosting ? { level: isLevel(p?.boostLevel) ? p!.boostLevel! : ("silver" as Level), until: (p!.boostUntil as Date).toISOString(), free: !p?.boostPaymentId, paymentId: p?.boostPaymentId ?? null } : null;
  const pkg = packaged || legacyPackage ? { id: p?.packageId ?? "", level: isLevel(p?.premiumLevel) ? p!.premiumLevel! : ("gold" as Level), until: (p!.premiumUntil as Date).toISOString(), paymentId: p?.packagePaymentId ?? null } : null;
  return { level: tierNow(p, now), source: boost && pkg ? "both" : boost ? "boost" : pkg ? "package" : "none", boost, package: pkg };
}
