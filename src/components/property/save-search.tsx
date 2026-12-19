import { useToolHint } from "@/components/tool-hint";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellPlus, Check } from "lucide-react";
import { toast } from "sonner";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { useAuth } from "@/hooks/use-auth";
import { createSavedSearch } from "@/lib/notifications.functions";
import { COUNTY_LIST } from "@/lib/mongodb/kenya";
import { listingTypeLabel } from "@/lib/format";
import type { SearchParams } from "@/lib/listing-search";

export const FREQUENCY_LABEL = { instant: "As soon as it appears", daily: "Once a day", weekly: "Once a week", off: "Paused" } as const;

/** Only the filters, not the sorting or page, are kept in a saved search. */
export function criteriaOf(p: Partial<SearchParams>) {
  const { sort: _s, page: _p, pageSize: _z, ...rest } = p;
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0))) as Omit<SearchParams, "sort" | "page" | "pageSize">;
}

/** A short name for a search, such as "Apartments for rent in Nairobi". */
export function nameSearch(p: Partial<SearchParams>) {
  const county = p.countyCodes?.length === 1 ? COUNTY_LIST.find((c) => c.code === p.countyCodes![0])?.name : undefined;
  const type = p.listingType ? listingTypeLabel(p.listingType).toLowerCase() : "";
  const what = p.propertyTypes?.length === 1 ? p.propertyTypes[0]!.replace(/_/g, " ") : p.category ?? "properties";
  return `${what[0]!.toUpperCase()}${what.slice(1)}${type ? ` ${type}` : ""}${county ? ` in ${county}` : ""}${p.q ? ` “${p.q}”` : ""}`.slice(0, 60);
}

export function SaveSearchButton({ params }: { params: Partial<SearchParams> }) {
  const hint = useToolHint("Get alerts for this search");
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [frequency, setFrequency] = useState<keyof typeof FREQUENCY_LABEL>("instant");
  const save = useMutation({
    mutationFn: () => createSavedSearch({ data: { name: name.trim() || nameSearch(params), criteria: criteriaOf(params), frequency } }),
    onSuccess: (r) => {
      if (!r.ok) return void toast.error(r.error);
      toast.success("Search saved. We will tell you in your notifications.");
      qc.invalidateQueries({ queryKey: ["saved"] });
      setOpen(false);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const anchor = useRef<HTMLSpanElement>(null);
  const toggle = () => { hint.hide(); if (!open) setName(nameSearch(params)); setOpen((o) => !o); };
  return (
    <>
      <span ref={anchor} className="inline-flex">{hint.bubble}<button type="button" data-tour="save-search" aria-label="Save search" aria-expanded={open} aria-haspopup="dialog" onClick={toggle} {...hint.handlers} className="tool-btn"><BellPlus className="h-4 w-4" aria-hidden /><span className="sr-only">Save search</span></button></span>
      <FloatingPanel anchor={anchor} open={open} onClose={() => setOpen(false)} minWidth={user ? 320 : 340} className={user ? "!rounded-3xl !p-4" : "sq-pop !p-6"}>
        {!user ? (
          <div className="grid gap-4">
            <div className="flex items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-foreground/10"><BellPlus className="size-6" aria-hidden /></span><h3 className="text-lg font-extrabold leading-tight">Save this search</h3></div>
            <p className="text-[0.95rem] leading-relaxed text-muted-foreground">Sign in to save this search and get told when new properties match it.</p>
            <Link to="/auth" search={{ redirect: "/" }} onClick={() => setOpen(false)} className="cta flex h-12 items-center justify-center rounded-2xl text-base font-bold">Sign in</Link>
          </div>
        ) : (
          <form className="grid gap-3 overflow-y-auto" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div><label htmlFor="ss-name" className="text-xs font-bold text-muted-foreground">Name</label><input id="ss-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="auth-input mt-1 h-10" /></div>
            <div role="radiogroup" aria-label="How often to tell me"><span className="text-xs font-bold text-muted-foreground">Tell me</span>
              <div className="mt-1 grid gap-1.5">
                {(["instant", "daily", "weekly"] as const).map((f) => <button key={f} type="button" role="radio" aria-checked={frequency === f} onClick={() => setFrequency(f)} className={`flex h-10 items-center justify-between rounded-xl border px-3 text-sm ${frequency === f ? "border-foreground/30 bg-foreground/10 font-bold" : "border-foreground/10 text-muted-foreground"}`}>{FREQUENCY_LABEL[f]}{frequency === f && <Check className="size-4" aria-hidden />}</button>)}
              </div></div>
            <button disabled={save.isPending} className="h-10 rounded-full bg-primary font-bold text-primary-foreground">Save this search</button>
          </form>
        )}
      </FloatingPanel>
    </>
  );
}
