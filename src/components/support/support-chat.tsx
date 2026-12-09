import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy } from "lucide-react";
import { toast } from "sonner";
import { LoaderBlock } from "@/components/loader";
import { errorText } from "@/components/dashboard/ui";
import { Bubbles, Composer } from "@/components/support/thread";
import { supportUnreadKey } from "@/components/support/use-support-unread";
import { getMySupport, sendSupportMessage } from "@/lib/support.functions";

const threadKey = ["support", "thread"] as const;

/** The person's direct line to Hodii. The same view serves the personal account area and every agency dashboard. */
export function SupportChat() {
  const qc = useQueryClient();
  const { data, isPending, isError, error, dataUpdatedAt } = useQuery({ queryKey: threadKey, queryFn: () => getMySupport(), refetchInterval: 15_000, refetchOnWindowFocus: true });
  const send = useMutation({
    mutationFn: (body: string) => sendSupportMessage({ data: { body } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: threadKey }); },
    onError: (e) => toast.error(errorText(e, "Could not send your message.")),
  });
  // Loading the conversation marks Hodii's replies as read on the server, so the sidebar badge is refreshed to clear.
  useEffect(() => { if (dataUpdatedAt) void qc.invalidateQueries({ queryKey: supportUnreadKey }); }, [dataUpdatedAt, qc]);
  if (isPending) return <LoaderBlock className="py-10" />;
  if (isError) return <p role="alert" className="text-sm text-destructive">{errorText(error, "Could not load the conversation.")}</p>;
  return (
    <section aria-label="Support chat" className="flex h-[min(34rem,calc(100dvh-14rem))] min-h-[22rem] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><LifeBuoy className="size-4" /></span>
        <div className="min-w-0"><h2 className="font-extrabold leading-tight">Hodii Support</h2><p className="text-xs text-muted-foreground">{data.status === "resolved" && data.messages.length ? "Marked as resolved. Write again to reopen it." : "A direct line to the Hodii team"}</p></div>
      </header>
      <Bubbles messages={data.messages} mine="user" theirLabel="Hodii Support" empty={
        <div className="grid h-full place-items-center px-4 text-center">
          <div className="max-w-sm"><LifeBuoy className="mx-auto size-8 text-muted-foreground" aria-hidden /><p className="mt-3 font-bold">Talk to Hodii directly</p><p className="mt-1 text-sm text-muted-foreground">Ask a question, report a problem or tell us what you need. Your message goes straight to the Hodii team, and we usually reply within a few hours. The answer appears here and in your notifications.</p></div>
        </div>
      } />
      <Composer onSend={(b) => send.mutateAsync(b)} sending={send.isPending} placeholder="Write to Hodii Support" />
    </section>
  );
}
