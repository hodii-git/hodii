/** How many days before a listing runs out we warn about it. The notification and the listings page both use this, so they always agree. */
export const EXPIRY_NOTICE_DAYS = 14;

export type ExpiryState = { kind: "soon" | "expired"; at: Date; days: number };

/** "soon" for a live listing that goes offline within the notice window, "expired" once it has. Anything else needs no notice. */
export function expiryState(status: string, expiresAt: string | Date | null | undefined, now = new Date()): ExpiryState | null {
  if (!expiresAt) return null;
  const at = new Date(expiresAt);
  const ms = at.getTime() - now.getTime();
  if (status === "expired" || (status === "published" && ms <= 0)) return { kind: "expired", at, days: 0 };
  if (status === "published" && ms < EXPIRY_NOTICE_DAYS * 86_400_000) return { kind: "soon", at, days: Math.max(1, Math.ceil(ms / 86_400_000)) };
  return null;
}
