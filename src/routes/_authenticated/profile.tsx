import { ConfirmDelete } from "@/components/confirm-delete";
import { UserShell, CARD } from "@/components/dashboard/user-shell";
import { UploadingOverlay } from "@/components/dashboard/upload-ui";
import { absUrl } from "@/lib/site";
import { Loader } from "@/components/loader";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Heart, LogOut, MessageSquare, Reply, Search, ShieldCheck, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { changeEmail, changePassword, getSecurityStatus, regenerateRecoveryCodes } from "@/lib/signup.functions";
import { RecoveryCodes } from "@/components/recovery-codes";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { PasswordField } from "@/components/password-field";
import { UserAvatar } from "@/components/account-button";
import { useAuth } from "@/hooks/use-auth";
import { AiAllowanceCard } from "@/components/property/ai-allowance";
import { uploadAvatar } from "@/components/dashboard/upload";
import { deleteMyAccount, exportMyData, setMyAvatar, getMyAccount, updateMyUsername } from "@/lib/account.functions";
import { deleteComment, getMyComments } from "@/lib/comments.functions";
import { LIMITS, passwordError, usernameSchema, type FormErrors, fieldError } from "@/lib/community-rules";

const accountQuery = queryOptions({ queryKey: ["me", "account"], queryFn: () => getMyAccount() });

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { property: "og:url", content: absUrl("/profile") },
      { title: "Your account — Hodii" },
      { name: "description", content: "Your Hodii account, password and sign-in." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: absUrl("/profile") }],
  }),
  component: ProfilePage,
});

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

function ProfilePage() {
  const { signOut } = useAuth();
  const account = useQuery(accountQuery);
  if (account.isError) return <main className="mx-auto max-w-3xl flex-1 px-4 pt-32 pb-24 text-center"><h1 className="text-4xl">We couldn't load your account</h1><p className="mt-3 text-muted-foreground">Please try again in a moment.</p><Button className="mt-6 rounded-full" onClick={() => account.refetch()}>Try again</Button></main>;
  if (!account.data) return <main className="grid flex-1 place-items-center pt-28 pb-24"><Loader size="lg" label="Loading" /></main>;
  const a = account.data;
  const stats = [
    { icon: Heart, label: "Saved properties", value: a.stats.saved, to: "/saved" as const },
    { icon: Search, label: "Saved searches", value: a.stats.searches, to: "/saved" as const },
    { icon: MessageSquare, label: "Enquiries sent", value: a.stats.enquiries, to: "/dashboard" as const },
  ];
  return (
    <UserShell title="Profile" sub="Your details, activity and sign-in.">
      <section className={`${CARD} flex flex-col gap-5 sm:flex-row sm:items-center`}>
        <AvatarEditor name={a.username} src={a.avatarUrl} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl font-extrabold">{a.username}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{a.email} · Member since {fmtDate(a.memberSince)}</p>
        </div>
      </section>

      <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {([
          [Heart, "Saved properties", a.stats.saved, "bg-violet-500/15 text-violet-400", "/saved"],
          [Search, "Saved searches", a.stats.searches, "bg-sky-500/15 text-sky-600", "/saved"],
          [MessageSquare, "Enquiries sent", a.stats.enquiries, "bg-violet-500/15 text-violet-600", "/dashboard"],
          [MessageSquare, "Comments", a.comments.comments, "bg-amber-500/15 text-amber-600", null],
          [Reply, "Replies to you", a.comments.replies, "bg-emerald-500/15 text-emerald-600", null],
          [ThumbsUp, "Likes received", a.comments.likesReceived, "bg-indigo-500/15 text-indigo-600", null],
        ] as const).map(([Icon, label, n, tone, to]) => {
          const body = (<><span className={`grid size-9 place-items-center rounded-xl ${tone}`}><Icon className="size-[18px]" aria-hidden /></span><dd className="mt-3 text-2xl font-extrabold">{n}</dd><dt className="text-xs font-semibold text-muted-foreground">{label}</dt></>);
          return to ? <Link key={label} to={to} className="rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:-translate-y-0.5">{body}</Link> : <div key={label} className="rounded-2xl border border-border bg-card p-4 shadow-sm">{body}</div>;
        })}
      </dl>

      <div className="mt-4 columns-1 gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
          <AiAllowanceCard />
          {a.agencies.length > 0 && (
            <section className={CARD}>
              <h2 className="flex items-center gap-2 text-lg font-extrabold"><Building2 className="h-5 w-5" /> Your agencies</h2>
              <ul className="mt-3 grid gap-2">
                {a.agencies.map((g) => (
                  <li key={g.id}><Link to="/dashboard/agency/$slug" params={{ slug: g.slug }} className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-accent"><span className="font-semibold">{g.name}</span><span className="text-xs capitalize text-muted-foreground">{g.role}</span></Link></li>
                ))}
              </ul>
            </section>
          )}
          <MyComments />
              </div>
    </UserShell>
  );
}

function MyComments() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["me", "comments"], queryFn: () => getMyComments() });
  const del = useMutation({
    mutationFn: (commentId: string) => deleteComment({ data: { commentId } }),
    onSuccess: () => { toast.success("Comment deleted"); qc.invalidateQueries({ queryKey: ["me"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <section className={CARD} aria-labelledby="my-comments">
      <h2 id="my-comments" className="text-xl font-extrabold">Your comments</h2>
      {list.isPending && <div className="mt-4"><Loader size="sm" label="Loading" /></div>}
      {list.data && list.data.length === 0 && <div className="empty-card mt-4 !border-0 !shadow-none"><p className="text-sm font-semibold text-muted-foreground">You haven't commented on a listing yet. Ask a question on any property page and it will show up here.</p></div>}
      {list.data && list.data.length > 0 && (
        <ul className="mt-4 grid gap-3">
          {list.data.map((c) => (
            <li key={c.id} className="comment-card !border-0 !shadow-none">
              <p className="text-xs text-muted-foreground">{c.isReply ? "Reply on" : "Comment on"} {c.property ? <Link to="/property/$slug" params={{ slug: c.property.slug }} hash="comments" className="font-semibold underline">{c.property.title}</Link> : "a listing that is no longer online"} · {fmtDate(c.at)}</p>
              <p className="mt-2 whitespace-pre-wrap break-words">{c.text}</p>
              <ConfirmDelete title="Delete this comment?" body="It will be removed from the discussion. This can't be undone." onConfirm={() => del.mutate(c.id)}><button type="button" className="comment-action mt-2 text-xs font-semibold hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /> Delete</button></ConfirmDelete>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AvatarEditor({ name, src }: { name: string; src: string | null }) {
  const { refresh } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const done = () => { void refresh(); };
  const pick = async (f: File) => {
    setBusy(true);
    try { await setMyAvatar({ data: { url: (await uploadAvatar(f)).url } }); toast.success("Profile picture updated"); done(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not upload that photo"); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const remove = async () => { setBusy(true); try { await setMyAvatar({ data: { url: null } }); done(); } finally { setBusy(false); } };
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="relative inline-block overflow-hidden rounded-full"><UserAvatar name={name} hue={200} size="lg" src={src} />{busy && <UploadingOverlay rounded="rounded-full" />}</span>
      <input ref={input} type="file" accept="image/*,.heic,.heif,.avif,.jfif" hidden aria-label="Choose a profile picture" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
      <div className="flex gap-3 text-xs font-bold">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="underline">{busy ? "Uploading…" : src ? "Change photo" : "Add photo"}</button>
        {src && !busy && <button type="button" onClick={remove} className="underline opacity-80">Remove</button>}
      </div>
    </div>
  );
}
