import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Share, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getPushState, savePushPrefs, sendTestPush, subscribePush, unsubscribePush } from "@/lib/push.functions";
import { isIos, usePush } from "@/lib/push-client";

const KEY = ["push-state"];

/** Switch for notifications on this phone or computer, plus what to be told about. Lives on the notifications page. */
export function NotificationSettings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => getPushState() });
  const data = q.data && q.data.enabled ? q.data : null;
  const push = usePush(data?.publicKey, async (s) => {
    if (!s.endpoint || !s.keys?.['p256dh'] || !s.keys?.['auth']) throw new Error("This browser did not give a usable subscription.");
    await subscribePush({ data: { subscription: { endpoint: s.endpoint, keys: { p256dh: s.keys['p256dh'], auth: s.keys['auth'] } } } });
    await qc.invalidateQueries({ queryKey: KEY });
  });

  if (q.isPending || (q.data && !q.data.enabled)) return null; // not set up on the server: show nothing rather than a broken switch
  if (!data) return null;

  const turnOff = async () => { const endpoint = await push.disable(); if (endpoint) await unsubscribePush({ data: { endpoint } }); await qc.invalidateQueries({ queryKey: KEY }); };
  const setPref = async (key: string, on: boolean) => { await savePushPrefs({ data: { [key]: on } }); await qc.invalidateQueries({ queryKey: KEY }); };
  const test = async () => { const r = await sendTestPush(); r.sent ? toast.success("Sent. It should arrive in a moment.") : toast.error("No device received it. Switch notifications on first."); };

  return (
    <section className="mb-4 rounded-2xl border border-border bg-card p-4 shadow-sm" aria-labelledby="push-h">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted"><BellRing className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="push-h" className="text-base font-extrabold">Alerts on this device</h2>
          {push.state === "needs-install" && (
            <p className="mt-1 text-sm text-muted-foreground">On iPhone and iPad, alerts work from the Hodii app. Tap <Share className="mx-0.5 inline h-4 w-4" aria-label="Share" /> in Safari, choose <b>Add to Home Screen</b>, then open Hodii from your Home Screen and come back here.</p>
          )}
          {push.state === "unsupported" && <p className="mt-1 text-sm text-muted-foreground">This browser cannot show alerts. Try Chrome, Edge, Firefox or Safari{isIos() ? "" : " on a recent version"}.</p>}
          {push.state === "blocked" && <p className="mt-1 text-sm text-muted-foreground">Alerts are blocked for Hodii. Open your browser or phone settings for this site, set Notifications to Allow, then reload this page.</p>}
          {(push.state === "ready" || push.state === "checking") && <p className="mt-1 text-sm text-muted-foreground">Hear about replies, new matches and price drops even when Hodii is closed.</p>}
          {push.state === "on" && <p className="mt-1 text-sm text-muted-foreground">Alerts are on for this device.</p>}
          {push.error && <p role="alert" className="mt-1 text-sm text-destructive">{push.error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {push.state === "ready" && <button type="button" disabled={push.busy} onClick={() => void push.enable()} className="cta rounded-full px-4 py-2 text-sm font-bold">{push.busy ? "Switching on…" : "Turn on alerts"}</button>}
            {push.state === "on" && <>
              <button type="button" onClick={() => void test()} className="rounded-full border border-border px-4 py-2 text-sm font-bold">Send a test</button>
              <button type="button" disabled={push.busy} onClick={() => void turnOff()} className="rounded-full border border-border px-4 py-2 text-sm font-bold text-muted-foreground">Turn off on this device</button>
            </>}
          </div>
        </div>
      </div>

      {push.state === "on" && (
        <ul className="mt-4 grid gap-1 border-t border-border pt-3">
          {data.groups.map((g) => (
            <li key={g.key}>
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl p-2 hover:bg-muted/50">
                <span><span className="block text-sm font-bold">{g.label}</span><span className="block text-xs text-muted-foreground">{g.text}</span></span>
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#fd267a]" checked={!!(data.prefs as Record<string, boolean>)[g.key]} onChange={(e) => void setPref(g.key, e.target.checked)} />
              </label>
            </li>
          ))}
        </ul>
      )}

      {data.devices.length > 0 && (
        <div className="mt-3 border-t border-border pt-3">
          <h3 className="mb-1 text-xs font-bold text-muted-foreground">Devices with alerts</h3>
          <ul className="grid gap-1">
            {data.devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl p-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="truncate">{d.device}</span></span>
                <button type="button" aria-label={`Remove ${d.device}`} onClick={async () => { await unsubscribePush({ data: { deviceId: d.id } }); await qc.invalidateQueries({ queryKey: KEY }); void push.refresh(); }} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
