import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { confirmAvailability } from "@/lib/dashboard.functions";
import { btnPrimary, errorText } from "@/components/dashboard/ui";
import { freshness } from "@/lib/freshness";

/** Shown only to people who belong to the listing's agency: one tap to tell visitors the listing is still available today. */
export function OwnerConfirm({ propertyId, agencySlug, confirmedAt }: { propertyId: string; agencySlug: string | null | undefined; confirmedAt: string | null }) {
  const { user } = useAuth();
  const router = useRouter();
  const mine = !!agencySlug && !!user?.agencies.some((a) => a.slug === agencySlug);
  const confirm = useMutation({
    mutationFn: () => confirmAvailability({ data: { slug: agencySlug as string, id: propertyId } }),
    onSuccess: () => { toast.success("Confirmed. Visitors now see today’s date."); void router.invalidate(); },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!mine) return null;
  const f = freshness(confirmedAt);
  const today = f.tier !== "unknown" && f.days === 0;
  return (
    <div role="note" className="flex flex-col gap-3 rounded-3xl bg-card/85 p-4 shadow-sm backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
      <p className="flex min-w-0 items-start gap-2 text-sm"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /><span><b>You manage this listing.</b> {f.tier === "unknown" ? "It has not been confirmed yet." : f.label + "."} Visitors trust listings that were confirmed recently.</span></p>
      <button type="button" className={btnPrimary} disabled={confirm.isPending || today} onClick={() => confirm.mutate()}>{today ? "Confirmed today" : confirm.isPending ? "Confirming…" : "Confirm still available"}</button>
    </div>
  );
}
