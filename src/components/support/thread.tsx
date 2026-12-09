import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Loader } from "@/components/loader";
import { btnPrimary, areaCls } from "@/components/dashboard/ui";
import { timeAgo } from "@/lib/format";
import { SUPPORT_LIMITS } from "@/lib/mongodb/limits";
import type { SupportMessage } from "@/lib/support.server";

/** Messages as chat bubbles: the viewer's own on the right in the brand colour, the other side's on the left. Sticks to the newest message. */
export function Bubbles({ messages, mine, theirLabel, showStaffName = false, empty }: { messages: SupportMessage[]; mine: "user" | "staff"; theirLabel: string; showStaffName?: boolean; empty?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.id;
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [last]);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4" role="log" aria-live="polite" aria-label="Conversation">
      {!messages.length ? empty : (
        <ul className="space-y-2">
          {messages.map((m) => {
            const own = m.from === mine;
            return (
              <li key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${own ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`mt-1 text-[11px] ${own ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{own ? (showStaffName && m.staffName ? m.staffName : "You") : theirLabel} · {timeAgo(m.at)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Enter sends, Shift+Enter starts a new line. The box is disabled while a message is on its way, so it cannot be sent twice. */
export function Composer({ onSend, sending, placeholder, label = "Your message", disabled = false }: { onSend: (body: string) => Promise<unknown>; sending: boolean; placeholder: string; label?: string; disabled?: boolean }) {
  const [text, setText] = useState("");
  const max = SUPPORT_LIMITS.bodyMax;
  const body = text.trim();
  const submit = async () => {
    if (!body || sending || disabled) return;
    try { await onSend(body); setText(""); } catch { /* the caller shows the error and the text stays */ }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="border-t border-border p-3">
      <div className="flex items-end gap-2">
        <label htmlFor="support-composer" className="sr-only">{label}</label>
        <textarea id="support-composer" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} rows={2} maxLength={max} disabled={sending || disabled} className={`${areaCls} max-h-40 min-h-[2.75rem] resize-none`} placeholder={placeholder} enterKeyHint="send" />
        <button type="submit" disabled={sending || disabled || !body} className={`${btnPrimary} px-5`}>{sending ? <Loader size="xs" label="Sending" /> : "Send"}</button>
      </div>
      <p className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>Enter to send · Shift+Enter for a new line</span><span className={text.length > max * 0.9 ? "font-bold text-destructive" : ""}>{text.length > max * 0.5 ? `${text.length}/${max}` : ""}</span></p>
    </form>
  );
}
