import type { Db, Document, Filter } from "mongodb";
import { z } from "zod";
import { escapeRegex } from "./admin-paging";
import { ensureCollectionIndexes } from "./mongodb/ensure";
import { SUPPORT_LIMITS } from "./mongodb/limits";
import { notify } from "./notifications.server";

// Server-only: the support line. One conversation per signed-in person (its _id is the person's id), a direct chat with Hodii staff.
// The person only ever reads their own conversation. Staff (admins, or helpers given the "support" section) read and answer all of them.

const convs = (db: Db) => db.collection("supportConversations");
const msgs = (db: Db) => db.collection("supportMessages");
const ensure = (db: Db) => ensureCollectionIndexes(db, ["supportConversations", "supportMessages"]);

export class SupportError extends Error {}
const fail = (m: string): never => { throw new SupportError(m); };

export const sendInput = z.object({ body: z.string().trim().min(1, "Write a message first").max(SUPPORT_LIMITS.bodyMax, `Keep it under ${SUPPORT_LIMITS.bodyMax} characters`) });
export const staffSendInput = sendInput.extend({ id: z.string().min(1).max(64) });
export const inboxInput = z.object({
  status: z.enum(["open", "resolved", "all"]).default("open"),
  q: z.string().trim().max(80).default(""),
  offset: z.number().int().min(0).max(5000).default(0),
});
export const statusInput = z.object({ id: z.string().min(1).max(64), status: z.enum(["open", "resolved"]) });
export const threadIdInput = z.object({ id: z.string().min(1).max(64) });

export type SupportMessage = { id: string; from: "user" | "staff"; body: string; at: string; staffName?: string | null };
const preview = (body: string) => body.replace(/\s+/g, " ").slice(0, 200);
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : "");

/** Rate limits and the "wait for an answer" cap. Throws a message the person can read. */
async function checkUserSending(db: Db, userId: string, body: string) {
  const now = Date.now();
  const [lastMinute, lastHour, tail] = await Promise.all([
    msgs(db).countDocuments({ conversationId: userId, author: "user", createdAt: { $gte: new Date(now - 60_000) } }),
    msgs(db).countDocuments({ conversationId: userId, author: "user", createdAt: { $gte: new Date(now - 3_600_000) } }),
    msgs(db).find({ conversationId: userId }).sort({ createdAt: -1 }).limit(SUPPORT_LIMITS.unansweredMax).toArray(),
  ]);
  if (lastMinute >= SUPPORT_LIMITS.perMinute) fail("You are sending messages very quickly. Please wait a moment.");
  if (lastHour >= SUPPORT_LIMITS.perHour) fail("You have sent a lot of messages this hour. Please try again later.");
  const last = tail[0];
  if (last && last["author"] === "user" && last["body"] === body && now - (last["createdAt"] as Date).getTime() < 120_000) fail("You already sent that message.");
  if (tail.length >= SUPPORT_LIMITS.unansweredMax && tail.every((m) => m["author"] === "user")) fail("Your earlier messages are waiting for an answer. We will reply here as soon as we can.");
}

/* ───────── The person's side ───────── */

export async function userSend(db: Db, me: { id: string; username: string; email: string }, input: z.infer<typeof sendInput>) {
  await ensure(db);
  await checkUserSending(db, me.id, input.body);
  const now = new Date();
  await msgs(db).insertOne({ _id: crypto.randomUUID() as never, schemaVersion: 1, conversationId: me.id, author: "user", staffId: null, staffName: null, body: input.body, createdAt: now, readAt: null });
  const name = (me.username || "").slice(0, 80);
  // Writing again reopens a resolved conversation, and puts it at the top of the staff inbox.
  await convs(db).updateOne({ _id: me.id as never }, {
    $set: { userName: name, userNameLower: name.toLowerCase(), userEmail: me.email.slice(0, 254), userEmailLower: me.email.toLowerCase().slice(0, 254), status: "open", lastMessageAt: now, lastMessageFrom: "user", lastPreview: preview(input.body), awaiting: true, resolvedAt: null, resolvedBy: null, updatedAt: now },
    $inc: { staffUnread: 1 },
    $setOnInsert: { schemaVersion: 1, userId: me.id, userUnread: 0, createdAt: now },
  }, { upsert: true });
  return { ok: true as const };
}

export async function userThread(db: Db, userId: string) {
  await ensure(db);
  const [conv, docs] = await Promise.all([
    convs(db).findOne({ _id: userId as never }),
    msgs(db).find({ conversationId: userId }).sort({ createdAt: -1 }).limit(SUPPORT_LIMITS.historyMax).toArray(),
  ]);
  if (conv && Number(conv["userUnread"]) > 0) {
    const at = new Date();
    await Promise.all([
      msgs(db).updateMany({ conversationId: userId, author: "staff", readAt: null }, { $set: { readAt: at } }),
      convs(db).updateOne({ _id: userId as never }, { $set: { userUnread: 0 } }),
    ]);
  }
  const messages: SupportMessage[] = docs.reverse().map((d) => ({ id: String(d["_id"]), from: d["author"] === "staff" ? "staff" : "user", body: String(d["body"]), at: iso(d["createdAt"]) }));
  return { messages, status: (conv?.["status"] === "resolved" ? "resolved" : "open") as "open" | "resolved" };
}

export async function userUnread(db: Db, userId: string) {
  const c = await convs(db).findOne({ _id: userId as never }, { projection: { userUnread: 1 } });
  return Number(c?.["userUnread"] ?? 0);
}

/* ───────── Staff side ───────── */

export type StaffRef = { id: string; username: string };

export async function staffInbox(db: Db, f: z.infer<typeof inboxInput>) {
  await ensure(db);
  const filter: Filter<Document> = {};
  if (f.status !== "all") filter["status"] = f.status;
  const q = f.q.toLowerCase();
  if (q) { const rx = new RegExp(escapeRegex(q)); filter["$or"] = [{ userNameLower: rx }, { userEmailLower: rx }]; }
  const [rows, total, open, awaiting] = await Promise.all([
    convs(db).find(filter).sort({ awaiting: -1, lastMessageAt: -1 }).skip(f.offset).limit(SUPPORT_LIMITS.inboxPage).toArray(),
    convs(db).countDocuments(filter),
    convs(db).countDocuments({ status: "open" }),
    convs(db).countDocuments({ awaiting: true }),
  ]);
  return {
    total, open, awaiting, nextOffset: f.offset + rows.length < total ? f.offset + rows.length : null,
    rows: rows.map((c) => ({
      id: String(c["_id"]), name: String(c["userName"] ?? ""), email: String(c["userEmail"] ?? ""), status: c["status"] === "resolved" ? "resolved" as const : "open" as const,
      preview: String(c["lastPreview"] ?? ""), lastFrom: c["lastMessageFrom"] === "staff" ? "staff" as const : "user" as const, at: iso(c["lastMessageAt"]), unread: Number(c["staffUnread"] ?? 0),
    })),
  };
}

/** Who the person is: account type and the agencies they belong to, so staff can see who they are helping. */
async function whoIs(db: Db, userId: string) {
  const [u, members] = await Promise.all([
    db.collection("users").findOne({ _id: userId as never }, { projection: { accountType: 1, createdAt: 1 } }),
    db.collection("agencyMembers").find({ userId, status: "active" }, { projection: { agencyId: 1, role: 1 } }).limit(10).toArray(),
  ]);
  const agencies = members.length ? await db.collection("agencies").find({ _id: { $in: members.map((m) => m["agencyId"]) as never } }, { projection: { name: 1, slug: 1 } }).toArray() : [];
  const byId = new Map(agencies.map((a) => [String(a._id), a]));
  return {
    accountType: u?.["accountType"] === "agency" ? "agency" as const : "user" as const,
    joined: iso(u?.["createdAt"]),
    agencies: members.flatMap((m) => { const a = byId.get(String(m["agencyId"])); return a ? [{ name: String(a["name"]), slug: String(a["slug"]), role: String(m["role"]) }] : []; }),
  };
}

export async function staffThread(db: Db, id: string) {
  await ensure(db);
  const conv = await convs(db).findOne({ _id: id as never });
  if (!conv) return fail("That conversation no longer exists");
  const docs = await msgs(db).find({ conversationId: id }).sort({ createdAt: -1 }).limit(SUPPORT_LIMITS.historyMax).toArray();
  if (Number(conv["staffUnread"]) > 0) {
    await Promise.all([
      msgs(db).updateMany({ conversationId: id, author: "user", readAt: null }, { $set: { readAt: new Date() } }),
      convs(db).updateOne({ _id: id as never }, { $set: { staffUnread: 0 } }),
    ]);
  }
  return {
    id, name: String(conv["userName"] ?? ""), email: String(conv["userEmail"] ?? ""), status: conv["status"] === "resolved" ? "resolved" as const : "open" as const,
    who: await whoIs(db, id),
    messages: docs.reverse().map((d): SupportMessage => ({ id: String(d["_id"]), from: d["author"] === "staff" ? "staff" : "user", body: String(d["body"]), at: iso(d["createdAt"]), staffName: typeof d["staffName"] === "string" ? d["staffName"] : null })),
  };
}

export async function staffReply(db: Db, staff: StaffRef, input: z.infer<typeof staffSendInput>) {
  await ensure(db);
  const conv = await convs(db).findOne({ _id: input.id as never }, { projection: { _id: 1 } });
  if (!conv) return fail("That conversation no longer exists");
  const hour = await msgs(db).countDocuments({ staffId: staff.id, createdAt: { $gte: new Date(Date.now() - 3_600_000) } });
  if (hour >= SUPPORT_LIMITS.perHour * 4) fail("You have sent a lot of replies this hour. Take a short break.");
  const now = new Date();
  await msgs(db).insertOne({ _id: crypto.randomUUID() as never, schemaVersion: 1, conversationId: input.id, author: "staff", staffId: staff.id, staffName: staff.username.slice(0, 80), body: input.body, createdAt: now, readAt: null });
  await convs(db).updateOne({ _id: input.id as never }, { $set: { lastMessageAt: now, lastMessageFrom: "staff", lastPreview: preview(input.body), awaiting: false, staffUnread: 0, updatedAt: now }, $inc: { userUnread: 1 } });
  // The person hears about it in their bell, and on their phone if they switched push on. Never breaks the reply.
  await notify(db, [input.id], { kind: "support", title: "Hodii Support replied", body: input.body.slice(0, 200), link: "/support" });
  return { ok: true as const };
}

export async function staffSetStatus(db: Db, staff: StaffRef, input: z.infer<typeof statusInput>) {
  const now = new Date();
  const resolved = input.status === "resolved";
  const r = await convs(db).updateOne({ _id: input.id as never }, { $set: { status: input.status, resolvedAt: resolved ? now : null, resolvedBy: resolved ? staff.username.slice(0, 80) : null, ...(resolved ? { awaiting: false } : {}), updatedAt: now } });
  if (!r.matchedCount) return fail("That conversation no longer exists");
  return { ok: true as const };
}

/** Conversations whose last word is the person's, for the admin badge. */
export const awaitingCount = (db: Db) => convs(db).countDocuments({ awaiting: true });
