import type { Db } from "mongodb";
import * as webpush from "web-push";
import type { NotificationKind } from "./notifications.server";

// Server-only: Web Push to phones, tablets and computers (Android, iPhone and iPad home-screen apps, Windows, Mac, Linux).
// Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (see .env.example). With no keys the feature is simply off and nothing breaks.

/** What a person can switch on or off. Every notification kind belongs to exactly one group. */
export const PUSH_GROUPS = {
  messages: { label: "Messages and enquiries", text: "Replies from agents and comments on your listings.", kinds: ["enquiry", "comment_reply", "comment_on_listing", "comment_like", "agency_review", "support"] },
  matches: { label: "New matches and price drops", text: "Homes that match your saved searches, and price drops on saved homes.", kinds: ["saved_search", "price_drop"] },
  account: { label: "Your listings and team", text: "Decisions on listings and agencies, expiry reminders, promotions and team invitations.", kinds: ["listing_decision", "agency_decision", "listing_expiry", "promotion", "invitation"] },
} as const;
export type PushGroup = keyof typeof PUSH_GROUPS;
export const PUSH_GROUP_KEYS = Object.keys(PUSH_GROUPS) as PushGroup[];
export const groupOf = (kind: NotificationKind): PushGroup => (PUSH_GROUP_KEYS.find((g) => (PUSH_GROUPS[g].kinds as readonly string[]).includes(kind)) ?? "account");

export type PushPrefs = Record<PushGroup, boolean>;
export const DEFAULT_PREFS: PushPrefs = { messages: true, matches: true, account: true };

const subs = (db: Db) => db.collection("pushSubscriptions");
const prefsCol = (db: Db) => db.collection("pushPrefs");

export const pushPublicKey = () => (process.env["VAPID_PUBLIC_KEY"] ?? "").trim();
export const pushEnabled = () => !!pushPublicKey() && !!(process.env["VAPID_PRIVATE_KEY"] ?? "").trim();

let ready = false;
function init() {
  if (ready) return true;
  if (!pushEnabled()) return false;
  webpush.setVapidDetails(process.env["VAPID_SUBJECT"]?.trim() || "mailto:info@hodii.co.ke", pushPublicKey(), (process.env["VAPID_PRIVATE_KEY"] ?? "").trim());
  ready = true;
  return true;
}

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
const idOf = async (endpoint: string) => {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
/** A friendly device name for the settings list, taken from the browser's own description. */
export function deviceName(ua: string): string {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Device";
  const app = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${os} · ${app}`;
}

export async function saveSubscription(db: Db, userId: string, sub: Subscription, ua: string) {
  const _id = await idOf(sub.endpoint);
  const now = new Date();
  // The same device may have belonged to someone else who signed out: the endpoint now belongs to whoever subscribed last.
  await subs(db).updateOne({ _id: _id as never }, { $set: { userId, endpoint: sub.endpoint, keys: sub.keys, device: deviceName(ua), updatedAt: now }, $setOnInsert: { createdAt: now, failures: 0 } }, { upsert: true });
  await subs(db).createIndex({ userId: 1 }).catch(() => undefined);
  return _id;
}
export async function removeSubscription(db: Db, userId: string, endpoint: string) {
  await subs(db).deleteOne({ _id: (await idOf(endpoint)) as never, userId });
}
export async function myDevices(db: Db, userId: string) {
  const rows = await subs(db).find({ userId }).sort({ createdAt: -1 }).limit(20).toArray();
  return rows.map((r) => ({ id: String(r["_id"]), endpoint: String(r["endpoint"]), device: String(r["device"] ?? "Device"), since: r["createdAt"] instanceof Date ? r["createdAt"].toISOString() : "" }));
}
export async function removeDeviceById(db: Db, userId: string, id: string) { await subs(db).deleteOne({ _id: id as never, userId }); }

export async function getPrefs(db: Db, userId: string): Promise<PushPrefs> {
  const row = await prefsCol(db).findOne({ _id: userId as never });
  return { ...DEFAULT_PREFS, ...(row?.["prefs"] as Partial<PushPrefs> | undefined) };
}
export async function setPrefs(db: Db, userId: string, prefs: Partial<PushPrefs>) {
  const next = { ...(await getPrefs(db, userId)), ...prefs };
  await prefsCol(db).updateOne({ _id: userId as never }, { $set: { prefs: next, updatedAt: new Date() } }, { upsert: true });
  return next;
}

export type PushMessage = { title: string; body?: string; url?: string; tag?: string; unread?: number };
/** The exact text the service worker receives. Kept short because lock screens cut long text. */
export const payloadOf = (m: PushMessage) => JSON.stringify({ title: m.title.slice(0, 80), body: (m.body ?? "").slice(0, 140), url: m.url && m.url.startsWith("/") ? m.url : "/notifications", tag: m.tag ?? undefined, unread: m.unread ?? undefined });

/**
 * Sends to every device of the given people (respecting each person's switches). Never throws: a failed push must not undo the action that caused it.
 * Devices the push service reports as gone (404 or 410) are removed so they are not tried again.
 */
export async function pushTo(db: Db, userIds: string[], kind: NotificationKind, m: PushMessage) {
  try {
    if (!init()) return;
    const group = groupOf(kind);
    for (const userId of [...new Set(userIds)].filter(Boolean)) {
      if (!(await getPrefs(db, userId))[group]) continue;
      const rows = await subs(db).find({ userId }).limit(20).toArray();
      const unread = await db.collection("notifications").countDocuments({ userId, readAt: null }).catch(() => undefined);
      await Promise.all(rows.map(async (r) => {
        try {
          await webpush.sendNotification({ endpoint: String(r["endpoint"]), keys: r["keys"] as Subscription["keys"] }, payloadOf({ ...m, ...(unread !== undefined ? { unread } : {}) }), { TTL: 60 * 60 * 24 * 3, urgency: kind === "enquiry" ? "high" : "normal", topic: m.tag ? m.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined : undefined });
          await subs(db).updateOne({ _id: r["_id"] }, { $set: { lastOkAt: new Date(), failures: 0 } });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await subs(db).deleteOne({ _id: r["_id"] });
          else await subs(db).updateOne({ _id: r["_id"] }, { $inc: { failures: 1 } });
        }
      }));
    }
  } catch (e) { console.error("pushTo", e); }
}

/** A test message to the person's own devices, so they can see it works (ignores the group switches). */
export async function pushTest(db: Db, userId: string) {
  if (!init()) return { sent: 0, enabled: false };
  const rows = await subs(db).find({ userId }).limit(20).toArray();
  let sent = 0;
  await Promise.all(rows.map(async (r) => {
    try { await webpush.sendNotification({ endpoint: String(r["endpoint"]), keys: r["keys"] as Subscription["keys"] }, payloadOf({ title: "Notifications are on", body: "You will hear from Hodii here: replies, new matches and price drops.", url: "/notifications", tag: "hodii-test" }), { TTL: 60 }); sent++; }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await subs(db).deleteOne({ _id: r["_id"] }); }
  }));
  return { sent, enabled: true };
}
