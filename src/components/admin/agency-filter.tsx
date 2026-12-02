import * as Popover from "@radix-ui/react-popover";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Building2, Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { adminSearchAgencies } from "@/lib/admin.functions";

export type AgencyPick = { id: string; name: string } | null;

/** The agency filter fields to merge into a list's query: nothing at all while no agency is picked. */
export const agencyParam = (a: AgencyPick): { agencyId?: string } => (a ? { agencyId: a.id } : {});

/**
 * Filter an admin list by one agency. Click it and start typing: matching agencies appear as you type (name or address),
 * arrow keys and Enter pick one, and the first row clears the filter. Works the same on every admin list.
 */
export function AgencyFilter({ value, onChange }: { value: AgencyPick; onChange: (a: AgencyPick) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => setTyped(text.trim()), 200); return () => clearTimeout(t); }, [text]);
  const found = useQuery({ queryKey: ["admin", "agency-search", typed], queryFn: () => adminSearchAgencies({ data: { q: typed } }), enabled: open, staleTime: 30_000, placeholderData: keepPreviousData });
  const rows = found.data ?? [];
  useEffect(() => setActive(0), [typed, open]);
  const pick = (a: AgencyPick) => { onChange(a); setOpen(false); setText(""); };
  // Row 0 is "All agencies", the agencies follow.
  const total = rows.length + 1;
  const onKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % total); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + total) % total); }
    else if (e.key === "Enter") { e.preventDefault(); const r = active === 0 ? null : rows[active - 1]; pick(r ? { id: r.id, name: r.name } : null); }
  };
  return (
    <div className="inline-flex max-w-full items-center gap-1">
      <Popover.Root modal open={open} onOpenChange={(o) => { setOpen(o); if (!o) setText(""); }}>
        <Popover.Trigger className="admin-select" aria-label="Filter by agency">
          <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="admin-select-prefix">Agency</span>
          <span className="admin-select-value">{value ? value.name : "All agencies"}</span>
          <ChevronDown className="admin-select-chevron" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={8} collisionPadding={12} className="admin-menu" style={{ width: "min(22rem, calc(100vw - 1.5rem))" }}
            onOpenAutoFocus={(e) => { e.preventDefault(); input.current?.focus(); }}>
            <label className="admin-search mb-2">
              <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeys} placeholder="Type an agency name" aria-label="Type an agency name" role="combobox" aria-expanded aria-controls="agency-options" autoComplete="off" />
            </label>
            <div role="listbox" id="agency-options" aria-label="Agencies" className="max-h-72 overflow-y-auto">
              <button type="button" role="option" aria-selected={!value} className="admin-menu-item" data-active={active === 0 || undefined} onMouseEnter={() => setActive(0)} onClick={() => pick(null)}>
                <span className="min-w-0 truncate font-semibold">All agencies</span>{!value && <Check className="admin-menu-check" />}
              </button>
              {rows.map((a, i) => (
                <button key={a.id} type="button" role="option" aria-selected={value?.id === a.id} className="admin-menu-item" data-active={active === i + 1 || undefined} onMouseEnter={() => setActive(i + 1)} onClick={() => pick({ id: a.id, name: a.name })}>
                  <span className="min-w-0">
                    <span className="block truncate">{a.name}</span>
                    <span className="block truncate text-xs font-medium text-muted-foreground">{[a.kind.replace(/_/g, " "), a.area].filter(Boolean).join(" · ")}</span>
                  </span>
                  {value?.id === a.id && <Check className="admin-menu-check" />}
                </button>
              ))}
              {found.isFetching && rows.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">Searching…</p>}
              {!found.isFetching && typed && rows.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No agency matches “{typed}”.</p>}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {value && <button type="button" aria-label="Show all agencies" onClick={() => onChange(null)} className="admin-btn !h-11 !w-11 !p-0"><X className="mx-auto h-4 w-4" /></button>}
    </div>
  );
}
