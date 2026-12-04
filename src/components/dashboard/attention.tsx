import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from "lucide-react";

const L = Link as unknown as ComponentType<Record<string, unknown>>;

export type Level = "urgent" | "warn" | "info" | "good";
export type Attention = { id: string; level: Level; title: string; text?: ReactNode; to?: string; params?: Record<string, string>; search?: Record<string, string>; cta?: string };

/* Each level has one colour; the items inside are a see-through tint of that same colour, never white. The icon tile and the button use the exact same fill. */
const LOOK: Record<Level, { box: string; row: string; icon: ComponentType<{ className?: string }>; ic: string; btn: string; rank: number }> = {
  urgent: { box: "border-red-500/35 bg-red-500/10 text-foreground", row: "border-red-500/25 bg-red-500/10", icon: AlertOctagon, ic: "bg-red-600 text-white", btn: "bg-red-600 text-white hover:bg-red-700", rank: 0 },
  warn: { box: "border-amber-500/35 bg-amber-500/10 text-foreground", row: "border-amber-500/25 bg-amber-500/10", icon: AlertTriangle, ic: "bg-amber-500 text-amber-950", btn: "bg-amber-500 text-amber-950 hover:bg-amber-400", rank: 1 },
  info: { box: "border-sky-500/35 bg-sky-500/10 text-foreground", row: "border-sky-500/25 bg-sky-500/10", icon: Info, ic: "bg-sky-600 text-white", btn: "bg-sky-600 text-white hover:bg-sky-700", rank: 2 },
  good: { box: "border-emerald-500/35 bg-emerald-500/10 text-foreground", row: "border-emerald-500/25 bg-emerald-500/10", icon: CheckCircle2, ic: "bg-emerald-600 text-white", btn: "bg-emerald-600 text-white hover:bg-emerald-700", rank: 3 },
};

const Ctx = createContext<Attention[]>([]);
/** A dashboard hands its list down once; each page shows it right under its own title with <AttentionSlot />. */
export function AttentionProvider({ items, children }: { items: Attention[]; children: ReactNode }) {
  return <Ctx.Provider value={items}>{children}</Ctx.Provider>;
}
/** Shows the card under a page title. When nothing is waiting it stays hidden, except on the overview where it says all clear. */
export function AttentionSlot({ overview = false }: { overview?: boolean }) {
  const items = useContext(Ctx);
  return <AttentionCard items={items} overview={overview} />;
}

export function AttentionCard({ items, overview = false }: { items: Attention[]; overview?: boolean }) {
  if (!items.length && !overview) return null;
  const list = (items.length ? [...items].sort((a, b) => LOOK[a.level].rank - LOOK[b.level].rank) : [{ id: "ok", level: "good" as Level, title: "You are all caught up", text: "Nothing needs your attention right now." }]).slice(0, 4);
  const top = list[0]!.level;
  return (
    <section aria-label="Needs your attention" data-tour="attention" className={`mb-6 rounded-3xl border p-4 md:p-5 ${LOOK[top].box}`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold opacity-80">{top === "good" ? "All clear" : "Needs your attention"}{top !== "good" && list.length > 1 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-foreground/15 px-1.5 text-[11px] font-bold">{list.length}</span>}</h2>
      <ul className="space-y-2.5">
        {list.map((a) => {
          const k = LOOK[a.level]; const I = k.icon;
          return (
            // Icon on the left, words beside it, the button under the words on a phone (lined up with them, not with the icon) and on the right on a wide screen.
            <li key={a.id} className={`grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-3 rounded-2xl border px-4 py-3.5 sm:grid-cols-[auto_1fr_auto] sm:items-center ${k.row}`}>
              <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full sm:mt-0 ${k.ic}`}><I className="size-[18px]" /></span>
              <div className="min-w-0"><p className="text-[15px] font-bold leading-snug">{a.title}</p>{a.text && <p className="mt-1 text-sm leading-snug opacity-75">{a.text}</p>}</div>
              {a.to && a.cta && <L to={a.to} {...(a.params ? { params: a.params } : {})} {...(a.search ? { search: a.search } : {})} className={`col-start-2 inline-flex h-9 w-fit items-center rounded-full px-5 text-sm font-bold transition sm:col-start-3 sm:justify-self-end ${k.btn}`}>{a.cta}</L>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
