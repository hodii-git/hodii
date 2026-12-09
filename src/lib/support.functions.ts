import { createServerFn } from "@tanstack/react-start";

const auth = () => import("./auth.server");
const sup = () => import("./support.server");

/** The support line is for signed-in people and every call is about the caller's own conversation: no id is ever accepted from the page. */
async function asMe<T>(fn: (db: import("mongodb").Db, me: import("./auth.server").SessionUser, s: Awaited<ReturnType<typeof sup>>) => Promise<T>) {
  const { authDb, requireUser } = await auth();
  const me = await requireUser();
  const s = await sup();
  try { return await authDb((db) => fn(db, me, s)); } catch (e) { if (e instanceof s.SupportError) throw new Error(e.message); throw e; }
}

export const getMySupport = createServerFn({ method: "GET" }).handler(() => asMe((db, me, s) => s.userThread(db, me.id)));

export const sendSupportMessage = createServerFn({ method: "POST" })
  .inputValidator(async (d) => (await sup()).sendInput.parse(d))
  .handler(({ data }) => asMe((db, me, s) => s.userSend(db, me, data)));

/** Just the unread number for the sidebar badge. */
export const getSupportUnread = createServerFn({ method: "GET" }).handler(() => asMe(async (db, me, s) => ({ unread: await s.userUnread(db, me.id) })));
