import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

const auth = () => import("./auth.server");
const push = () => import("./push.server");

const subscription = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }) });
const prefs = z.object({ messages: z.boolean().optional(), matches: z.boolean().optional(), account: z.boolean().optional() });

/** What this device needs to subscribe, and what the person has saved. Safe to call when push is not set up: it says so. */
export const getPushState = createServerFn({ method: "GET" }).handler(async () => {
  const p = await push();
  if (!p.pushEnabled()) return { enabled: false as const };
  const { authDb, requireUser } = await auth();
  const me = await requireUser();
  return authDb(async (db) => ({ enabled: true as const, publicKey: p.pushPublicKey(), prefs: await p.getPrefs(db, me.id), devices: await p.myDevices(db, me.id), groups: Object.entries(p.PUSH_GROUPS).map(([key, g]) => ({ key, label: g.label, text: g.text })) }));
});

export const subscribePush = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ subscription }).parse(d))
  .handler(async ({ data }) => {
    const p = await push();
    if (!p.pushEnabled()) throw new Error("Notifications are not switched on for Hodii yet.");
    const { authDb, requireUser } = await auth();
    const me = await requireUser();
    const ua = getRequestHeader("user-agent") ?? "";
    return authDb(async (db) => ({ id: await p.saveSubscription(db, me.id, data.subscription, ua) }));
  });

export const unsubscribePush = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ endpoint: z.string().max(1000).optional(), deviceId: z.string().max(100).optional() }).parse(d))
  .handler(async ({ data }) => {
    const p = await push();
    const { authDb, requireUser } = await auth();
    const me = await requireUser();
    return authDb(async (db) => { if (data.endpoint) await p.removeSubscription(db, me.id, data.endpoint); if (data.deviceId) await p.removeDeviceById(db, me.id, data.deviceId); return { ok: true }; });
  });

export const savePushPrefs = createServerFn({ method: "POST" })
  .inputValidator((d) => prefs.parse(d))
  .handler(async ({ data }) => {
    const p = await push();
    const { authDb, requireUser } = await auth();
    const me = await requireUser();
    const clean: Partial<Record<"messages" | "matches" | "account", boolean>> = {};
    for (const k of ["messages", "matches", "account"] as const) if (data[k] !== undefined) clean[k] = data[k];
    return authDb((db) => p.setPrefs(db, me.id, clean));
  });

export const sendTestPush = createServerFn({ method: "POST" }).handler(async () => {
  const p = await push();
  const { authDb, requireUser } = await auth();
  const me = await requireUser();
  return authDb((db) => p.pushTest(db, me.id));
});
