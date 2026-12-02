import { Loader } from "@/components/loader";
import { Mail } from "lucide-react";
import { BLUE_GRADIENT_H, PhoneGlyph, SendMark, WhatsAppGlyph } from "@/components/property/dock-icons";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { getAgencyContact, sendAgencyEnquiry } from "@/lib/properties.functions";
import { ENQUIRY_LIMITS } from "@/lib/mongodb/limits";

const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const waLink = (num: string, name: string) => `https://wa.me/${num.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${name}, I found you on Hodii and would like to ask about your properties.`)}`;

type Shown = { phone: string; whatsapp: string; email: string };
type Via = "phone" | "whatsapp" | "email";

/** Call, WhatsApp and email buttons (details fetched on click, as on a listing) and an enquiry form that goes to the agency itself. */
export function AgencyContactPanel({ slug, name }: { slug: string; name: string }) {
  const { user } = useAuth();
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState<Via | null>(null);

  const reveal = async (via: Via) => {
    if (shown) {
      if (via === "whatsapp") { if (shown.whatsapp) window.open(waLink(shown.whatsapp, name), "_blank", "noopener,noreferrer"); else toast.message(`${name} has not listed a WhatsApp number yet. Send an enquiry below and they will reply.`); }
      return;
    }
    setBusy(via);
    try {
      const r = await getAgencyContact({ data: { slug } });
      if (!r.ok) { toast.error(r.error); return; }
      setShown({ phone: r.phone, whatsapp: r.whatsapp, email: r.email });
      if (via === "whatsapp") {
        if (r.whatsapp) window.open(waLink(r.whatsapp, name), "_blank", "noopener,noreferrer");
        else toast.message(`${name} has not listed a WhatsApp number yet. Send an enquiry below and they will reply.`);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load the contact details"); }
    finally { setBusy(null); }
  };

  const btn = "flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60";
  return (
    <section id="contact" aria-label={`Contact ${name}`} className="grid scroll-mt-28 items-start gap-4 md:grid-cols-2">
      <div className="rounded-3xl bg-card p-5 shadow-[var(--lift-shadow)] md:order-1 order-2">
        <EnquiryForm slug={slug} name={name} defaultName={user?.username ?? ""} defaultEmail={user?.email ?? ""} />
      </div>
      <div className="space-y-4 rounded-3xl bg-card p-5 shadow-[var(--lift-shadow)] md:order-2 order-1">
        <h2 className="text-xl font-extrabold">Contact {name}</h2>
        <div className="grid gap-2">
          {shown && !shown.phone
            ? <p className={`${btn} border border-dashed border-input text-muted-foreground`}>No phone listed</p>
            : shown?.phone
            ? <a href={`tel:${shown.phone}`} className={`${btn} border border-input bg-background`}><PhoneGlyph className="size-6 shrink-0" />{shown.phone}</a>
            : <button type="button" onClick={() => reveal("phone")} disabled={busy !== null} className={`${btn} border border-input bg-background`}>{busy === "phone" ? <Loader size="xs" label="Loading" /> : <><PhoneGlyph className="size-6 shrink-0" />Call</>}</button>}
          <button type="button" onClick={() => reveal("whatsapp")} disabled={busy !== null} className={`${btn} border border-input bg-background`}>{busy === "whatsapp" ? <Loader size="xs" label="Loading" /> : <><WhatsAppGlyph className="size-7 shrink-0" />WhatsApp</>}</button>
          {shown
            ? (shown.email ? <a href={`mailto:${shown.email}`} className={`${btn} border border-input bg-background`}><Mail className="size-5 shrink-0" aria-hidden /><span className="truncate">{shown.email}</span></a> : <p className={`${btn} border border-dashed border-input text-muted-foreground`}>No email listed</p>)
            : <button type="button" onClick={() => reveal("email")} disabled={busy !== null} className={`${btn} border border-input bg-background`}>{busy === "email" ? <Loader size="xs" label="Loading" /> : <><Mail className="size-5 shrink-0" aria-hidden />Email</>}</button>}
        </div>
        <p className="text-xs text-muted-foreground">Looking for one property? Open it and use its own contact box, so the agent knows which one you mean.</p>
      </div>
    </section>
  );
}

function EnquiryForm({ slug, name, defaultName, defaultEmail }: { slug: string; name: string; defaultName: string; defaultEmail: string }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (sent) return <div role="status" className="rounded-2xl bg-muted p-4 text-sm"><p className="font-bold">Enquiry sent</p><p className="mt-1 text-muted-foreground">{name} will get back to you using the details you gave.</p></div>;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    setBusy(true); setErr(null);
    try {
      const r = await sendAgencyEnquiry({ data: { slug, name: v("name"), email: v("email"), phone: v("phone") || null, message: v("message"), consent: f.get("consent") === "on" ? true : (false as never), website: v("website") } });
      if (r.ok) setSent(true); else setErr(r.error);
    } catch (e) {
      setErr(e instanceof Error && !/^\[|^\{/.test(e.message) ? e.message : "Please check your details: a name, a valid email and a message of at least 10 characters, and tick the box to agree.");
    } finally { setBusy(false); }
  };

  return (
    <form id="agency-enquiry-form" onSubmit={submit} className="space-y-3" aria-label={`Send ${name} an enquiry`}>
      <h3 className="text-base font-extrabold">Send an enquiry</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="aq-name" className="sr-only">Your name</label><input id="aq-name" name="name" required minLength={ENQUIRY_LIMITS.nameMin} maxLength={ENQUIRY_LIMITS.nameMax} defaultValue={defaultName} placeholder="Your name" autoComplete="name" className={field} /></div>
        <div><label htmlFor="aq-email" className="sr-only">Email</label><input id="aq-email" name="email" type="email" required defaultValue={defaultEmail} placeholder="Email" autoComplete="email" className={field} /></div>
      </div>
      <div><label htmlFor="aq-phone" className="sr-only">Phone (optional)</label><input id="aq-phone" name="phone" type="tel" placeholder="Phone, e.g. 0712 345 678 (optional)" autoComplete="tel" className={field} /></div>
      <div><label htmlFor="aq-msg" className="sr-only">Message</label><textarea id="aq-msg" name="message" required minLength={ENQUIRY_LIMITS.messageMin} maxLength={ENQUIRY_LIMITS.messageMax} rows={4} placeholder={`Hello ${name}, I would like to ask about...`} className={field} /></div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4" /><span>I agree that Hodii shares these details with {name} so they can reply.</span></label>
      {err && <p role="alert" className="text-sm font-semibold text-destructive">{err}</p>}
      <button disabled={busy} style={{ background: BLUE_GRADIENT_H }} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold text-white shadow-[0_8px_22px_-8px_rgb(10_171_252/0.7)] transition active:scale-[0.99] disabled:opacity-60">{busy ? <Loader size="xs" label="Sending" /> : <><SendMark className="size-5" />Send enquiry</>}</button>
    </form>
  );
}
