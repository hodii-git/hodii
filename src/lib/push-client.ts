import { useCallback, useEffect, useState } from "react";

/** What this device can do right now. "needs-install" is iPhone/iPad in Safari: push only works from the Home Screen app. */
export type PushSupport = "checking" | "unsupported" | "needs-install" | "blocked" | "ready" | "on";

export const isIos = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

/** VAPID keys are base64url; the browser wants bytes. */
export function keyBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const capable = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export function usePush(publicKey: string | undefined, onSubscribed: (s: PushSubscriptionJSON) => Promise<unknown>) {
  const [state, setState] = useState<PushSupport>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!capable()) { setState(isIos() && !isStandalone() ? "needs-install" : "unsupported"); return; }
    if (Notification.permission === "denied") { setState("blocked"); return; }
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "ready");
    } catch { setState("ready"); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  // The browser may swap the subscription; the service worker tells us, and we save the new one.
  useEffect(() => {
    if (!capable()) return;
    const h = (e: MessageEvent) => { if (e.data?.type === "push-resubscribe") void refresh(); };
    navigator.serviceWorker.addEventListener("message", h);
    return () => navigator.serviceWorker.removeEventListener("message", h);
  }, [refresh]);

  /** Must be called from a tap or click: browsers (and iOS especially) refuse to ask otherwise. */
  const enable = useCallback(async () => {
    if (!publicKey) return;
    setBusy(true); setError("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "blocked" : "ready"); return; }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource }));
      await onSubscribed(sub.toJSON());
      setState("on");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not switch notifications on. Please try again."); await refresh(); }
    finally { setBusy(false); }
  }, [publicKey, onSubscribed, refresh]);

  /** Returns this device's endpoint so the caller can remove it from the server. */
  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      await sub?.unsubscribe();
      setState("ready");
      return endpoint;
    } finally { setBusy(false); }
  }, []);

  return { state, busy, error, enable, disable, refresh };
}
