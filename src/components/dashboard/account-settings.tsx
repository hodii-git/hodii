import { ThemeToggle } from "@/components/theme-toggle";
import { CARD } from "@/components/dashboard/user-shell";
import { Loader } from "@/components/loader";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { changeEmail, changePassword, getSecurityStatus, regenerateRecoveryCodes } from "@/lib/signup.functions";
import { RecoveryCodes } from "@/components/recovery-codes";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { PasswordField } from "@/components/password-field";
import { deleteMyAccount, exportMyData, updateMyUsername } from "@/lib/account.functions";
import { LIMITS, passwordError, usernameSchema, type FormErrors, fieldError } from "@/lib/community-rules";

export function AccountSettings({ username, email, onSignOut }: { username: string; email: string; onSignOut: (everywhere?: boolean) => Promise<void> }) {
  const qc = useQueryClient();
  const [name, setName] = useState(username);
  const [errors, setErrors] = useState<FormErrors>({});
  useEffect(() => setName(username), [username]);
  const save = useMutation({
    mutationFn: () => updateMyUsername({ data: { username: name.trim() } }),
    onSuccess: (r) => {
      if (!r.ok) return setErrors({ username: r.error });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["auth", "me"] });
      toast.success("Username saved");
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err = fieldError(usernameSchema, name);
    setErrors({ username: err });
    if (!err) save.mutate();
  };
  return (
    <div className="columns-1 gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid [&>.contents>*]:mb-4 [&>.contents>*]:break-inside-avoid">
      <div className="contents">
        <form onSubmit={submit} noValidate className={CARD}>
          <h2 className="text-xl font-extrabold">Username</h2>
          <div className="mt-5 grid gap-4">
            <div>
              <div className="flex justify-between"><label htmlFor="pf-u" className="auth-label">Username</label><span className="text-xs text-muted-foreground">{name.length}/{LIMITS.usernameMax}</span></div>
              <input id="pf-u" className="auth-input" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.username} />
              {errors.username && <p role="alert" className="auth-error">{errors.username}</p>}
            </div>
            <Button type="submit" disabled={save.isPending || name.trim() === username} className="h-12 rounded-full font-bold">{save.isPending && <Loader size="xs" />}Save</Button>
          </div>
        </form>
        <ChangePassword email={email} />
        <ChangeEmail email={email} />
        <RecoverySettings />
        <DownloadData />
      </div>
      <section className={CARD}>
        <h2 className="text-xl font-extrabold">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose dark or light. This is saved on this device.</p>
        <ThemeToggle className="mt-3 max-w-xs" />
      </section>
      <section className={CARD}>
        <h2 className="flex items-center gap-2 text-xl font-extrabold"><ShieldCheck className="h-5 w-5" /> Account & sessions</h2>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as <strong className="text-foreground">{email}</strong>. You stay signed in on this device until you sign out, or after {LIMITS.sessionIdleDays} days without a visit.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" className="rounded-full" onClick={() => onSignOut()}><LogOut className="h-4 w-4" /> Sign out</Button>
          <Button variant="outline" className="rounded-full" onClick={() => onSignOut(true)}>Sign out on all devices</Button>
        </div>
        <DeleteAccount onDone={() => onSignOut()} />
      </section>
    </div>
  );
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = { current: current ? null : "Enter your current password", next: passwordError(next, [(email.split("@")[0] ?? "")]) ?? (next === current ? "New password must be different" : null), confirm: confirm === next ? null : "Passwords don't match" };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    setBusy(true);
    const res = await changePassword({ data: { current, next } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setBusy(false);
    if (!res.ok) return setErrors({ form: res.error });
    setCurrent(""); setNext(""); setConfirm("");
    toast.success("Password changed");
  };
  return (
    <form onSubmit={submit} noValidate className={CARD}>
      <h2 className="text-xl font-extrabold">Change password</h2>
      <div className="mt-5 grid gap-4">
        <PasswordField label="Current password" value={current} onChange={setCurrent} error={errors.current} autoComplete="current-password" />
        <PasswordField label="New password" value={next} onChange={setNext} error={errors.next} autoComplete="new-password" showStrength context={[(email.split("@")[0] ?? "")]} maxLength={LIMITS.passwordMax} />
        <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} error={errors.confirm} autoComplete="new-password" />
        {errors.form && <p role="alert" className="auth-banner">{errors.form}</p>}
        <Button type="submit" disabled={busy} className="h-12 rounded-full font-bold">{busy && <Loader size="xs" />}Update password</Button>
      </div>
    </form>
  );
}

function DeleteAccount({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [phrase, setPhrase] = useState("");
  const del = useMutation({ mutationFn: () => deleteMyAccount({ data: { password: pw, confirm: phrase } }), onSuccess: () => { toast.success("Your account was deleted"); onDone(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <>
      <Button variant="ghost" className="mt-4 h-11 rounded-full border border-destructive/40 bg-destructive/10 px-5 font-semibold text-destructive hover:bg-destructive/20 hover:text-destructive" onClick={() => setOpen(true)}><Trash2 className="h-4 w-4" /> Delete account</Button>
      <AlertDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setPw(""); setPhrase(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>Your sign-in, saved properties and saved searches are removed, your notifications and comments are deleted, and your feedback is made anonymous. Enquiries you sent stay with the agencies, no longer linked to you. If you are the only owner of an agency, hand it over first. This can't be undone. Download your data first if you want a copy.</AlertDialogDescription>
          </AlertDialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (phrase.trim() === "DELETE" && pw && !del.isPending) del.mutate(); }}>
            <label className="block text-sm font-semibold" htmlFor="del-pw">Your password</label>
            <input id="del-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" />
            <label className="block text-sm font-semibold" htmlFor="del-ph">Type DELETE to confirm</label>
            <input id="del-ph" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" />
            <AlertDialogFooter>
              <AlertDialogCancel type="button">Keep account</AlertDialogCancel>
              <button type="submit" data-tone="solid-danger" disabled={del.isPending || !pw || phrase.trim() !== "DELETE"} className="inline-flex h-10 items-center justify-center rounded-full bg-destructive px-5 text-sm font-bold text-destructive-foreground disabled:opacity-50">{del.isPending ? "Deleting…" : "Delete forever"}</button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ChangeEmail({ email }: { email: string }) {
  const qc = useQueryClient();
  const [next, setNext] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    const res = await changeEmail({ data: { email: next.trim(), password: pw } }).catch((x: Error) => ({ ok: false as const, error: x.message }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    setNext(""); setPw(""); qc.invalidateQueries({ queryKey: ["me"] }); qc.invalidateQueries({ queryKey: ["auth", "me"] });
    toast.success("Email changed. Use it the next time you sign in.");
  };
  return (
    <form onSubmit={submit} className={CARD}>
      <h2 className="text-xl font-extrabold">Change email</h2>
      <p className="mt-1 text-sm text-muted-foreground">You sign in with <strong className="text-foreground">{email}</strong>.</p>
      <div className="mt-5 grid gap-4">
        <div><label htmlFor="ce-e" className="auth-label">New email</label><input id="ce-e" type="email" autoComplete="email" required className="auth-input" value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <PasswordField label="Your password" value={pw} onChange={setPw} autoComplete="current-password" />
        {error && <p role="alert" className="auth-error">{error}</p>}
        <Button type="submit" disabled={busy || !next || !pw} className="h-12 rounded-full font-bold">{busy && <Loader size="xs" />}Change email</Button>
      </div>
    </form>
  );
}

function RecoverySettings() {
  const { data, refetch } = useQuery({ queryKey: ["security-status"], queryFn: () => getSecurityStatus() });
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    const res = await regenerateRecoveryCodes({ data: { password: pw } }).catch((x: Error) => ({ ok: false as const, error: x.message }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    setCodes(res.codes); setPw("");
  };
  return (
    <section className={CARD}>
      <h2 className="text-xl font-extrabold">Recovery codes</h2>
      <p className="mt-1 text-sm text-muted-foreground">Codes are how you get back in if you forget your password. {data ? `You have ${data.codesLeft} of ${data.codesTotal} left.` : ""}{data && data.codesLeft <= 2 ? " Make a new set soon." : ""}</p>
      {codes ? <div className="mt-5"><RecoveryCodes codes={codes} doneLabel="Done" onDone={() => { setCodes(null); setOpen(false); refetch(); }} /></div>
        : open ? (
          <form onSubmit={make} className="mt-5 grid gap-4">
            <p className="text-sm">A new set replaces your old codes, which stop working.</p>
            <PasswordField label="Your password" value={pw} onChange={setPw} autoComplete="current-password" />
            {error && <p role="alert" className="auth-error">{error}</p>}
            <Button type="submit" disabled={busy || !pw} className="h-12 rounded-full font-bold">{busy && <Loader size="xs" />}Make new codes</Button>
          </form>
        ) : <Button variant="outline" className="mt-5 rounded-full" onClick={() => setOpen(true)}>Make new recovery codes</Button>}
    </section>
  );
}

function DownloadData() {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    const res = await exportMyData({ data: { password: pw } }).catch((x: Error) => ({ ok: false as const, error: x.message }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    const url = URL.createObjectURL(new Blob([res.json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = `hodii-my-data-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url); setPw("");
    toast.success("Your data was downloaded");
  };
  return (
    <form onSubmit={go} className={CARD}>
      <h2 className="text-xl font-extrabold">Download your data</h2>
      <p className="mt-1 text-sm text-muted-foreground">A file with your account details, saved homes and searches, enquiries and replies, reviews and comments.</p>
      <div className="mt-5 grid gap-4">
        <PasswordField label="Your password" value={pw} onChange={setPw} autoComplete="current-password" />
        {error && <p role="alert" className="auth-error">{error}</p>}
        <Button type="submit" disabled={busy || !pw} className="h-12 rounded-full font-bold">{busy && <Loader size="xs" />}Download my data</Button>
      </div>
    </form>
  );
}

