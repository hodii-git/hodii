import { ConfirmDelete, ConfirmDialog } from "@/components/confirm-delete";
import { Loader } from "@/components/loader";
import type { getMyNeighbourhoodState } from "@/lib/neighbourhoods.functions";
import { VoiceButton } from "@/components/property/voice-button";
import { LoaderBlock } from "@/components/loader";
import { useEffect, useMemo, useRef, useState } from "react";
import { CornerUpLeft, Flag, Search, Send, Trash2 } from "lucide-react";
import { MessageGestures } from "@/components/neighbourhood/message-gestures";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Stars, StarPicker } from "@/components/agency/stars";
import { Pick } from "@/components/ui/pick";
import { errorText } from "@/components/dashboard/ui";
import { ASPECTS, NB_LIMITS, fixRatings, RELATIONS, viewReviews, type ReviewSort, type Ratings, type Summary } from "@/lib/neighbourhood";
import { searchNeighbourhoods, deleteNeighbourhoodReview, myStateQuery, neighbourhoodQuery, postToNeighbourhood, postsQuery, removeNeighbourhoodPost, reportNeighbourhoodItem, saveNeighbourhoodReview } from "@/lib/neighbourhoods.functions";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
export const Avatar = ({ name, hue }: { name: string; hue: number }) => <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: `hsl(${hue} 45% 40%)` }}>{name.slice(0, 1).toUpperCase()}</span>;

/** One bar per aspect with its average, so people can see where an area is strong or weak. */
export function RatingBars({ s }: { s: Summary }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {ASPECTS.map((a) => { const r = s.aspects[a.key]; return (
        <li key={a.key} className="flex items-center gap-3 text-sm">
          <span className="w-32 shrink-0 font-semibold">{a.label}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden><span className="block h-full rounded-full bg-primary" style={{ width: `${r ? (r.avg / 5) * 100 : 0}%` }} /></span>
          <span className="w-[4.5rem] shrink-0 whitespace-nowrap text-right tabular-nums text-muted-foreground">{r ? `${r.avg.toFixed(1)} (${r.n})` : "No ratings"}</span>
        </li>
      ); })}
    </ul>
  );
}

/** "Report" for someone else's review or message. Asks first, because three reports hide it. */
export function ReportButton({ kind, id, signedIn }: { kind: "review" | "post"; id: string; signedIn: boolean }) {
  const [sent, setSent] = useState(false);
  const m = useMutation({ mutationFn: () => reportNeighbourhoodItem({ data: { kind, id } }), onSuccess: () => { setSent(true); toast.success("Thanks. Our team will look at it."); }, onError: (e) => toast.error(errorText(e)) });
  if (!signedIn) return null;
  return <button type="button" disabled={sent || m.isPending} onClick={() => { if (window.confirm("Report this as abusive, a scam or against our rules?")) m.mutate(); }} className="text-muted-foreground hover:underline disabled:no-underline">{sent ? "Reported" : "Report"}</button>;
}

export function SignInNote({ path, action }: { path: string; action: string }) {
  return <p className="rounded-2xl border border-dashed border-border p-4 text-sm"><Link to="/auth" search={{ redirect: path }} className="font-bold text-primary underline">Sign in</Link> to {action}.</p>;
}

export function ReviewForm({ areaKey, path }: { areaKey: string; path: string }) {
  const { data: me, isPending } = useQuery(myStateQuery(areaKey));
  if (isPending) return <LoaderBlock className="py-10" />;
  if (!me) return <SignInNote path={path} action="rate this neighbourhood" />;
  return <ReviewEditor areaKey={areaKey} me={me} />;
}

/** Holds every hook of the form. It is only drawn once the signed-in state is known, so the number of hooks never changes between renders (changing it crashed the page with "This page didn't load"). */
function ReviewEditor({ areaKey, me }: { areaKey: string; me: NonNullable<Awaited<ReturnType<typeof getMyNeighbourhoodState>>> }) {
  const qc = useQueryClient();
  const [ratings, setRatings] = useState<Ratings | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [relation, setRelation] = useState<string | null>(null);
  const r = ratings ?? (me.review?.ratings ? fixRatings(me.review.ratings) : {}), t = text ?? me.review?.text ?? "", rel = relation ?? me.review?.relation ?? "live";
  const done = () => { void qc.invalidateQueries({ queryKey: ["neighbourhood", areaKey] }); void qc.invalidateQueries({ queryKey: ["neighbourhoods"] }); };
  const save = useMutation({ mutationFn: () => saveNeighbourhoodReview({ data: { areaKey, ratings: r as never, text: t, relation: rel as never } }), onSuccess: () => { toast.success("Thanks, your review is saved"); done(); }, onError: (e) => toast.error(errorText(e)) });
  const del = useMutation({ mutationFn: () => deleteNeighbourhoodReview({ data: { key: areaKey } }), onSuccess: () => { toast.success("Review removed"); setRatings({}); setText(""); done(); }, onError: (e) => toast.error(errorText(e)) });
  const any = Object.values(r).some(Boolean);
  return (
    <form className="grid gap-4 rounded-3xl bg-card p-6 shadow-[var(--lift-shadow)]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <h3 className="text-lg font-extrabold">{me.review ? "Your review" : "Rate this neighbourhood"}</h3>
      <p className="text-sm text-muted-foreground">Rate what you know. You can skip anything you are not sure about.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ASPECTS.map((a) => (
          <div key={a.key}><p id={`r-${a.key}`} className="text-sm font-bold">{a.label}</p><p className="text-xs text-muted-foreground">{a.hint}</p>
            <StarPicker id={`r-${a.key}`} value={r[a.key] ?? 0} onChange={(n) => setRatings({ ...r, [a.key]: n })} /></div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <div><p className="mb-1 text-sm font-bold">Your connection</p><Pick label="Your connection" value={rel} onChange={(v) => setRelation(v)} options={RELATIONS.map((x) => ({ value: x.key, label: x.label }))} /></div>
        <div><label htmlFor="nb-text" className="mb-1 block text-sm font-bold">What is it like? <span className="font-normal text-muted-foreground">(optional)</span></label>
          <textarea id="nb-text" rows={3} maxLength={NB_LIMITS.reviewMax} value={t} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm" /></div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50" disabled={!any || save.isPending}>{save.isPending ? <Loader size="xs" label="Saving" /> : me.review ? "Update review" : "Post review"}</button>
        {me.review && <ConfirmDelete title="Delete your review?" body="Your ratings and words about this area are removed for good." confirmLabel="Delete review" onConfirm={() => del.mutate()}><button type="button" className="h-11 rounded-xl border border-input px-5 text-sm font-bold" disabled={del.isPending}>Delete my review</button></ConfirmDelete>}
      </div>
    </form>
  );
}

export function Reviews({ areaKey }: { areaKey: string }) {
  const { data } = useQuery(neighbourhoodQuery(areaKey));
  const { data: me } = useQuery(myStateQuery(areaKey));
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [relation, setRelation] = useState("");
  const [aspect, setAspect] = useState("");
  const [q, setQ] = useState("");
  if (!data) return null;
  if (!data.reviews.length) return <div className="empty-card"><p className="text-sm font-semibold text-muted-foreground">No reviews yet. Be the first to share what it is like.</p></div>;
  const shown = viewReviews(data.reviews, { sort, relation: relation || undefined, q, aspect: (aspect || undefined) as never });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter reviews">
        <div className="relative min-w-40 flex-1"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reviews" aria-label="Search reviews" className="h-10 w-full rounded-full border border-input bg-background pl-4 pr-12 text-sm" /><VoiceButton onText={setQ} /></div>
        <Pick label="Sort" value={sort} onChange={(v) => setSort(v as ReviewSort)} options={[{ value: "newest", label: "Newest" }, { value: "highest", label: "Highest rated" }, { value: "lowest", label: "Lowest rated" }]} />
        <Pick label="Connection" clearLabel="Everyone" value={relation} onChange={setRelation} options={RELATIONS.map((x) => ({ value: x.key, label: x.label }))} />
        <Pick label="About" clearLabel="Anything" value={aspect} onChange={setAspect} options={ASPECTS.map((a) => ({ value: a.key, label: a.label }))} />
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">{shown.length} of {data.reviews.length} {data.reviews.length === 1 ? "review" : "reviews"}</p>
      {shown.length === 0 ? <div className="empty-card"><p className="text-sm font-semibold text-muted-foreground">No reviews match. Clear a filter.</p></div> : (
        <ul className="grid gap-3">
          {shown.map((r) => {
            const vals = Object.values(fixRatings(r.ratings)).filter((x): x is number => typeof x === "number"), avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
            return (
              <li key={r.id} className="rounded-2xl bg-card p-4 shadow-[var(--lift-shadow)]">
                <div className="flex flex-wrap items-center gap-2"><Avatar name={r.author.username} hue={r.author.hue} /><span className="font-bold">{r.author.username}</span><span className="text-xs text-muted-foreground">{RELATIONS.find((x) => x.key === r.relation)?.label} · {when(r.at)}</span><span className="ml-auto inline-flex items-center gap-1"><Stars value={avg} size={14} /><span className="text-sm font-bold">{avg.toFixed(1)}</span></span></div>
                {r.text && <p className="mt-2 whitespace-pre-line break-words text-sm">{r.text}</p>}
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">{ASPECTS.filter((a) => fixRatings(r.ratings)[a.key]).map((a) => <span key={a.key}>{a.label} {fixRatings(r.ratings)[a.key]}/5</span>)}{me?.review?.id !== r.id && <span className="ml-auto text-xs font-bold"><ReportButton kind="review" id={r.id} signedIn={!!me} /></span>}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Post = { id: string; parentId: string | null; at: string; deleted: boolean; text: string; author: { username: string; hue: number } };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Nairobi" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
const dayLabel = (iso: string) => {
  const k = dayKey(iso), today = dayKey(new Date().toISOString()), y = dayKey(new Date(Date.now() - 864e5).toISOString());
  return k === today ? "Today" : k === y ? "Yesterday" : new Date(iso).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
};

/** The neighbourhood chat room: messages run oldest to newest in a scrolling window, yours on the right, with the box to type in fixed underneath. */
export function Chat({ areaKey, path, name }: { areaKey: string; path: string; name: string }) {
  const qc = useQueryClient();
  const { data: raw = [], isPending } = useQuery({ ...postsQuery(areaKey), refetchInterval: 6_000 });
  const { data: me } = useQuery(myStateQuery(areaKey));
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["neighbourhood", areaKey, "posts"] }); void qc.invalidateQueries({ queryKey: ["neighbourhood", areaKey, "me"] }); };
  const send = useMutation({ mutationFn: () => postToNeighbourhood({ data: { key: areaKey, text, parentId: replyTo } }), onSuccess: () => { setText(""); setReplyTo(null); stick.current = true; refresh(); }, onError: (e) => toast.error(errorText(e)) });
  const del = useMutation({ mutationFn: (id: string) => removeNeighbourhoodPost({ data: { id } }), onSuccess: refresh, onError: (e) => toast.error(errorText(e)) });
  const posts = useMemo(() => [...raw].sort((x: Post, y: Post) => x.at.localeCompare(y.at)), [raw]);
  const byId = useMemo(() => new Map(posts.map((p: Post) => [p.id, p])), [posts]);
  const mine = new Set(me?.postIds ?? []);
  // Keep the newest message in view, unless the reader has scrolled up to read older ones.
  useEffect(() => { const el = list.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [posts.length]);
  const replyTo_ = (id: string) => { setReplyTo(id); window.setTimeout(() => document.getElementById("nb-chat")?.focus(), 30); };
  const [ask, setAsk] = useState<{ kind: "delete" | "report"; id: string } | null>(null);
  const report = useMutation({ mutationFn: (id: string) => reportNeighbourhoodItem({ data: { kind: "post", id } }), onSuccess: () => toast.success("Thanks. Our team will look at it."), onError: (e) => toast.error(errorText(e)) });
  const parent = replyTo ? byId.get(replyTo) : null;
  const submit = () => { if (text.trim() && !send.isPending) send.mutate(); };
  return (
    <section className="overflow-hidden rounded-3xl bg-card shadow-[var(--lift-shadow)]" aria-label={`${name} chat room`}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0"><h2 className="truncate text-base font-extrabold"># {name}</h2><p className="truncate text-xs text-muted-foreground">Ask residents about water, security, schools and where to eat. Be kind, and keep private details private.</p></div>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground"><span className="size-2 rounded-full bg-emerald-500" aria-hidden />Live</span>
      </header>
      <div ref={list} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="flex h-[min(62vh,34rem)] flex-col gap-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-5" role="log" aria-live="polite">
        {isPending ? <LoaderBlock className="py-10" /> : posts.length === 0 ? <p className="m-auto max-w-xs text-center text-sm font-semibold text-muted-foreground">No messages yet. Say hello to your neighbours in {name}.</p> : posts.map((p: Post, i: number) => {
          const prev = posts[i - 1] as Post | undefined, next = posts[i + 1] as Post | undefined;
          const newDay = !prev || dayKey(prev.at) !== dayKey(p.at);
          const own = mine.has(p.id);
          const first = newDay || prev?.author.username !== p.author.username || prev?.deleted;
          const last = !next || dayKey(next.at) !== dayKey(p.at) || next.author.username !== p.author.username;
          const quoted = p.parentId ? byId.get(p.parentId) : null;
          return (
            <div key={p.id} className="contents">
              {newDay && <p className="my-3 self-center rounded-full bg-muted px-3 py-1 text-[0.7rem] font-semibold text-muted-foreground">{dayLabel(p.at)}</p>}
              <div className={`group flex items-end gap-2 ${own ? "flex-row-reverse" : ""} ${first ? "mt-2" : ""}`}>
                {!own && (last ? <Avatar name={p.author.username} hue={p.author.hue} /> : <span className="size-8 shrink-0" aria-hidden />)}
                <div className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${own ? "items-end" : "items-start"}`}>
                  {first && !own && !p.deleted && <span className="mb-0.5 ml-1 text-xs font-bold text-muted-foreground">{p.author.username}</span>}
                  {p.deleted ? <p className="rounded-2xl border border-dashed border-border px-3 py-1.5 text-xs italic text-muted-foreground">This message was removed.</p> : (
                    <MessageGestures own={own} onSwipeReply={me ? () => replyTo_(p.id) : undefined} items={[...(me ? [{ key: "reply", label: "Reply", icon: CornerUpLeft, run: () => replyTo_(p.id) }] : []), ...(own ? [{ key: "delete", label: "Delete message", icon: Trash2, danger: true, run: () => setAsk({ kind: "delete", id: p.id }) }] : me ? [{ key: "report", label: "Report message", icon: Flag, danger: true, run: () => setAsk({ kind: "report", id: p.id }) }] : [])]}>
                    <div className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${own ? "rounded-br-md bg-[var(--brand-gradient)] text-white" : "rounded-bl-md bg-muted text-foreground"}`} style={own ? { background: "var(--brand-gradient)" } : undefined}>
                      {quoted && !quoted.deleted && <p className={`mb-1.5 line-clamp-2 rounded-lg border-l-2 px-2 py-1 text-xs ${own ? "border-white/70 bg-white/15" : "border-primary/60 bg-background/60 text-muted-foreground"}`}><span className="font-bold">{quoted.author.username}</span> {quoted.text}</p>}
                      <p className="whitespace-pre-line break-words">{p.text}</p>
                      <span className={`mt-0.5 block text-right text-[0.65rem] ${own ? "text-white/75" : "text-muted-foreground"}`}>{clock(p.at)}</span>
                    </div>
                    </MessageGestures>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t border-border p-3 sm:p-4">
        {me ? (
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {parent && <p className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-1.5 text-xs text-muted-foreground"><span className="line-clamp-1">Replying to <b>{parent.author.username}</b>: {parent.text}</span><button type="button" className="shrink-0 font-bold text-primary" onClick={() => setReplyTo(null)}>Cancel</button></p>}
            <div className="flex items-end gap-2">
              <label htmlFor="nb-chat" className="sr-only">Your message</label>
              <textarea id="nb-chat" rows={1} maxLength={NB_LIMITS.postMax} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} placeholder={`Message #${name}`} className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-input bg-background px-4 py-2.5 text-sm" />
              <button type="submit" disabled={!text.trim() || send.isPending} aria-label="Send message" className="grid size-11 shrink-0 place-items-center rounded-full text-white disabled:opacity-40" style={{ background: "var(--brand-gradient)" }}><Send className="size-[18px]" aria-hidden /></button>
            </div>
            {text.length > NB_LIMITS.postMax * 0.8 && <span className="text-right text-xs text-muted-foreground">{text.length}/{NB_LIMITS.postMax}</span>}
          </form>
        ) : <SignInNote path={path} action="join the chat" />}
      </div>
      <ConfirmDialog open={!!ask} onOpenChange={(o) => { if (!o) setAsk(null); }} title={ask?.kind === "report" ? "Report this message?" : "Delete this message?"} body={ask?.kind === "report" ? "Tell our team it is abusive, a scam or against our rules." : "It is removed from the chat for everyone."} confirmLabel={ask?.kind === "report" ? "Report" : "Delete"} cancelLabel={ask?.kind === "report" ? "Cancel" : "Keep it"}
        onConfirm={() => { if (!ask) return; if (ask.kind === "delete") del.mutate(ask.id); else report.mutate(ask.id); setAsk(null); }} />
    </section>
  );
}

/** A photo banner that moves to the next listing photo of the area every 15 seconds. */
export function AreaBanner({ images }: { images: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % images.length), 15_000);
    return () => clearInterval(t);
  }, [images.length]);
  return (
    <div className="relative h-44 overflow-hidden bg-muted sm:h-64" style={images.length ? undefined : { background: "var(--brand-gradient)" }}>
      {images.map((u, n) => <img key={u} src={u} alt="" loading={n === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={n === 0 ? "high" : "auto"} aria-hidden={n !== i} className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${n === i ? "opacity-100" : "opacity-0"}`} />)}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/50 to-transparent" />
      {images.length > 1 && <div aria-hidden className="absolute bottom-3 right-4 flex gap-1.5">{images.map((u, n) => <span key={u} className={`h-1.5 rounded-full bg-white transition-all ${n === i ? "w-5 opacity-100" : "w-1.5 opacity-50"}`} />)}</div>}
    </div>
  );
}

/** Scrollable list of neighbourhoods with its own search, so people can hop between areas without leaving the chat. */
export function AreaList({ current }: { current: string }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const { data, isPending } = useQuery({ queryKey: ["nb-side", term], queryFn: () => searchNeighbourhoods({ data: { ...(term ? { q: term } : {}), sort: "listings", page: 1 } as never }), placeholderData: (p) => p });
  return (
    <aside aria-label="Neighbourhoods" className="flex h-80 flex-col overflow-hidden rounded-3xl bg-card shadow-[var(--lift-shadow)] lg:absolute lg:inset-0 lg:h-auto">
      <div className="border-b border-border/60 p-3">
        <div className="input-glass flex items-center gap-2 rounded-full px-4"><Search className="size-4 shrink-0" aria-hidden /><input data-bare type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search neighbourhoods" placeholder="Search neighbourhoods" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground" /></div>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {isPending ? <li className="p-4"><LoaderBlock className="py-6" /></li> : !data?.items.length ? <li className="p-4 text-sm text-muted-foreground">No neighbourhoods match.</li> : data.items.map((n) => (
          <li key={n.key}>
            <Link to="/neighbourhoods/$county/$area" params={{ county: n.countySlug, area: n.areaSlug }} aria-current={n.key === current ? "page" : undefined} className={`flex items-center gap-3 rounded-2xl p-2.5 transition ${n.key === current ? "bg-foreground/10" : "hover:bg-foreground/[0.06]"}`}>
              <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl font-extrabold text-white" style={{ background: "var(--brand-gradient)" }}>{n.name[0]}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{n.name}</span><span className="block truncate text-xs text-muted-foreground">{n.county}</span></span>
              <span className="shrink-0 text-xs font-bold tabular-nums">{n.summary.overall ? `★ ${n.summary.overall.toFixed(1)}` : <span className="font-normal text-muted-foreground">New</span>}</span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
