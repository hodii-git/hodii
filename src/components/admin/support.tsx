import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LifeBuoy, Search } from "lucide-react";
import { toast } from "sonner";
import { adminSupportInbox, adminSupportReply, adminSupportStatus, adminSupportThread } from "@/lib/admin.functions";
import { LoaderBlock } from "@/components/loader";
import { Bubbles, Composer } from "@/components/support/thread";
import { timeAgo } from "@/lib/format";

type Status = "open" | "resolved" | "all";
const errMsg = (e: unknown) => (e instanceof Error && !/^[[{]/.test(e.message) ? e.message : "Something went wrong. Please try again.");

/** The support inbox: people who wrote to Hodii, unread first. Open one to read it, reply and mark it resolved. */
export function Support() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("open");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const inbox = useQuery({ queryKey: ["admin", "support", "inbox", status, term], queryFn: () => adminSupportInbox({ data: { status, q: term, offset: 0 } }), refetchInterval: 20_000, refetchOnWindowFocus: true, placeholderData: (p) => p });
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-foreground/60 bg-foreground/10" : "border-border"}`;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border p-4"><p className="text-xs text-muted-foreground">Waiting for a reply</p><p className="text-2xl font-extrabold">{inbox.data?.awaiting ?? "–"}</p></div>
        <div className="rounded-2xl border border-border p-4"><p className="text-xs text-muted-foreground">Open conversations</p><p className="text-2xl font-extrabold">{inbox.data?.open ?? "–"}</p></div>
        <div className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">Replies reach the person in their notifications and on their Support page. A resolved chat reopens when they write again.</div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <aside className={`min-w-0 space-y-3 ${sel ? "hidden lg:block" : ""}`} aria-label="Conversations">
          <label className="relative block"><span className="sr-only">Search by name or email</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" maxLength={80} className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm" /></label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {(["open", "resolved", "all"] as const).map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={chip(status === s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}
          </div>
          {inbox.isPending ? <LoaderBlock className="py-8" /> : inbox.isError ? <p role="alert" className="text-sm text-destructive">Could not load conversations.</p> : !inbox.data.rows.length ? (
            <div className="empty-card"><p className="text-sm font-semibold text-muted-foreground">{term ? "No one matches that search." : status === "open" ? "No open conversations. Nice." : "Nothing here."}</p></div>
          ) : (
            <ul className="space-y-2">
              {inbox.data.rows.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setSel(c.id)} aria-current={sel === c.id ? "true" : undefined} className={`w-full rounded-2xl border p-3 text-left transition hover:bg-foreground/5 ${sel === c.id ? "border-foreground/60 bg-foreground/5" : "border-border"}`}>
                    <div className="flex items-center gap-2"><p className="min-w-0 flex-1 truncate font-bold">{c.name || c.email}</p>{c.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground" aria-label={`${c.unread} unread`}>{c.unread}</span>}</div>
                    <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                    <p className="mt-1 line-clamp-2 text-sm">{c.lastFrom === "staff" ? "You: " : ""}{c.preview}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">{timeAgo(c.at)}{c.status === "resolved" && <span className="admin-badge" data-tone="ok">Resolved</span>}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <section className={`min-w-0 ${sel ? "" : "hidden lg:block"}`} aria-label="Conversation">
          {sel ? <Thread key={sel} id={sel} onBack={() => setSel(null)} onChanged={() => { void qc.invalidateQueries({ queryKey: ["admin", "support"] }); void qc.invalidateQueries({ queryKey: ["admin", "pending"] }); }} /> : (
            <div className="grid min-h-[20rem] place-items-center rounded-2xl border border-dashed border-border p-8 text-center"><div><LifeBuoy className="mx-auto size-8 text-muted-foreground" aria-hidden /><p className="mt-2 font-semibold">Pick a conversation</p><p className="text-sm text-muted-foreground">Unread ones are at the top.</p></div></div>
          )}
        </section>
      </div>
    </div>
  );
}

function Thread({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const qc = useQueryClient();
  const key = ["admin", "support", "thread", id];
  const t = useQuery({ queryKey: key, queryFn: () => adminSupportThread({ data: { id } }), refetchInterval: 15_000 });
  const reply = useMutation({
    mutationFn: (body: string) => adminSupportReply({ data: { id, body } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); onChanged(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const setStatus = useMutation({
    mutationFn: (status: "open" | "resolved") => adminSupportStatus({ data: { id, status } }),
    onSuccess: (_r, status) => { toast.success(status === "resolved" ? "Marked as resolved" : "Reopened"); void qc.invalidateQueries({ queryKey: key }); onChanged(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  // Opening a conversation reads it, so the inbox and the badge are refreshed.
  useEffect(() => { if (t.dataUpdatedAt) onChanged(); }, [t.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (t.isPending) return <LoaderBlock className="py-10" />;
  if (t.isError) return <div className="space-y-2"><button type="button" onClick={onBack} className="text-sm font-semibold lg:hidden">← Back</button><p role="alert" className="text-sm text-destructive">{errMsg(t.error)}</p></div>;
  const d = t.data;
  return (
    <div className="flex h-[min(40rem,calc(100dvh-12rem))] min-h-[24rem] flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="grid size-8 place-items-center rounded-full border border-border lg:hidden"><ArrowLeft className="size-4" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{d.name || d.email}</p>
          <p className="truncate text-xs text-muted-foreground"><a className="underline" href={`mailto:${d.email}`}>{d.email}</a> · {d.who.accountType === "agency" ? "Agency account" : "Personal account"}{d.who.joined ? ` · joined ${new Date(d.who.joined).toLocaleDateString("en-KE", { month: "short", year: "numeric" })}` : ""}</p>
          {d.who.agencies.length > 0 && <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">{d.who.agencies.map((a) => <a key={a.slug} href={`/agency/${a.slug}`} target="_blank" rel="noreferrer" className="font-semibold underline">{a.name} <span className="font-normal text-muted-foreground">({a.role})</span></a>)}</p>}
        </div>
        {d.status === "resolved"
          ? <button type="button" className="admin-btn" disabled={setStatus.isPending} onClick={() => setStatus.mutate("open")}>Reopen</button>
          : <button type="button" className="admin-btn" data-tone="primary" disabled={setStatus.isPending} onClick={() => setStatus.mutate("resolved")}>Mark resolved</button>}
      </header>
      <Bubbles messages={d.messages} mine="staff" theirLabel={d.name || "User"} showStaffName />
      <Composer onSend={(b) => reply.mutateAsync(b)} sending={reply.isPending} placeholder={`Reply to ${d.name || "this person"}`} label="Your reply" />
    </div>
  );
}
