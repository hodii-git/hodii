import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));
vi.mock("@/lib/mongodb/ensure", () => ({ ensureCollectionIndexes: async () => undefined }));
vi.mock("@/lib/notifications.server", () => ({ notify: vi.fn(async () => undefined) }));

import { SupportError, inboxInput, sendInput, staffSendInput, userSend } from "@/lib/support.server";
import { staffHasSection } from "@/lib/access";
import { SUPPORT_LIMITS } from "@/lib/mongodb/limits";

describe("support inputs", () => {
  it("trims, and refuses empty or oversized messages", () => {
    expect(sendInput.parse({ body: "  hello  " }).body).toBe("hello");
    expect(sendInput.safeParse({ body: "   " }).success).toBe(false);
    expect(sendInput.safeParse({ body: "x".repeat(SUPPORT_LIMITS.bodyMax + 1) }).success).toBe(false);
    expect(staffSendInput.safeParse({ body: "hi" }).success).toBe(false);
    expect(staffSendInput.safeParse({ id: "u1", body: "hi" }).success).toBe(true);
  });
  it("inbox defaults to open conversations", () => {
    expect(inboxInput.parse({})).toMatchObject({ status: "open", q: "", offset: 0 });
  });
});

describe("site helper access", () => {
  it("admins always have it; editors only when the section is ticked or no limit is set", () => {
    expect(staffHasSection({ role: "admin" }, "support")).toBe(true);
    expect(staffHasSection({ role: "editor", sections: ["support"] }, "support")).toBe(true);
    expect(staffHasSection({ role: "editor", sections: ["support"] }, "moderation")).toBe(false);
    expect(staffHasSection({ role: "editor", sections: ["overview"] }, "support")).toBe(false);
    expect(staffHasSection({ role: "editor", sections: null }, "support")).toBe(true);
  });
});

function fakeDb(recent: { author: string; body: string; createdAt: Date }[]) {
  const inserted: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const db = { collection: (name: string) => ({
    countDocuments: async (q: { createdAt?: { $gte: Date } }) => recent.filter((m) => m.author === "user" && (!q.createdAt || m.createdAt >= q.createdAt.$gte)).length,
    find: () => ({ sort: () => ({ limit: (n: number) => ({ toArray: async () => [...recent].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, n) }) }) }),
    insertOne: async (d: Record<string, unknown>) => { if (name === "supportMessages") inserted.push(d); },
    updateOne: async (_q: unknown, u: Record<string, unknown>) => { updates.push(u); },
  }) } as never;
  return { db, inserted, updates };
}
const me = { id: "u1", username: "Wanjiru", email: "w@example.com" };

describe("a person writing to support", () => {
  it("stores the message, opens the conversation and marks it awaiting an answer", async () => {
    const { db, inserted, updates } = fakeDb([]);
    await userSend(db, me, { body: "Please help" });
    expect(inserted[0]).toMatchObject({ conversationId: "u1", author: "user", body: "Please help" });
    expect(updates[0]).toMatchObject({ $set: { status: "open", awaiting: true, lastMessageFrom: "user" }, $inc: { staffUnread: 1 } });
  });
  it("refuses an identical message sent twice in a row", async () => {
    const { db } = fakeDb([{ author: "user", body: "Please help", createdAt: new Date() }]);
    await expect(userSend(db, me, { body: "Please help" })).rejects.toBeInstanceOf(SupportError);
  });
  it("refuses a burst of messages", async () => {
    const now = Date.now();
    const burst = Array.from({ length: SUPPORT_LIMITS.perMinute }, (_, i) => ({ author: "user", body: `m${i}`, createdAt: new Date(now - i * 1000) }));
    await expect(userSend(fakeDb(burst).db, me, { body: "another" })).rejects.toThrow(/quickly/);
  });
  it("stops piling on when earlier messages are still unanswered", async () => {
    const old = Date.now() - 2 * 3_600_000;
    const pile = Array.from({ length: SUPPORT_LIMITS.unansweredMax }, (_, i) => ({ author: "user", body: `m${i}`, createdAt: new Date(old - i * 1000) }));
    await expect(userSend(fakeDb(pile).db, me, { body: "again" })).rejects.toThrow(/waiting for an answer/);
  });
});
