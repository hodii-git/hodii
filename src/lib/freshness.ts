/**
 * How recently a listing's availability was confirmed, in words a visitor understands.
 * Pure, so the rules are tested without a screen.
 *
 * fresh:   confirmed in the last 7 days
 * recent:  8 to 30 days ago
 * stale:   more than 30 days ago (only the date is shown, in a muted style)
 * unknown: never confirmed, nothing is shown
 */
export type FreshnessTier = "fresh" | "recent" | "stale" | "unknown";
export type Freshness = { tier: FreshnessTier; days: number | null; label: string; short: string };

export const FRESH_DAYS = 7;
export const STALE_DAYS = 30;
/** A listing owner is reminded after this many days without a confirmation. */
export const REMIND_DAYS = 14;

const DAY = 86_400_000;
const dateText = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }).format(d);

export function freshness(confirmedAt: Date | string | null | undefined, now: number = Date.now()): Freshness {
  const at = confirmedAt ? new Date(confirmedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return { tier: "unknown", days: null, label: "", short: "" };
  const days = Math.max(0, Math.floor((now - at.getTime()) / DAY));
  if (days > STALE_DAYS) return { tier: "stale", days, label: `Last confirmed ${dateText(at)}`, short: dateText(at) };
  const tier: FreshnessTier = days <= FRESH_DAYS ? "fresh" : "recent";
  if (days === 0) return { tier, days, label: "Confirmed available today", short: "Confirmed today" };
  if (days === 1) return { tier, days, label: "Confirmed available yesterday", short: "Confirmed yesterday" };
  return { tier, days, label: `Confirmed available ${days} days ago`, short: `Confirmed ${days}d ago` };
}

/** True when a live listing has gone REMIND_DAYS or more without a confirmation. A listing never confirmed counts too. */
export function needsConfirmation(confirmedAt: Date | string | null | undefined, now: number = Date.now(), days = REMIND_DAYS): boolean {
  const f = freshness(confirmedAt, now);
  return f.days === null || f.days >= days;
}
