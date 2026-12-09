import { useQuery } from "@tanstack/react-query";
import { getSupportUnread } from "@/lib/support.functions";
import { useAuth } from "@/hooks/use-auth";

export const supportUnreadKey = ["support", "unread"] as const;

/** How many replies from Hodii Support the signed-in person has not read yet, for the Support sidebar badge. Checked every half minute. */
export function useSupportUnread() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: supportUnreadKey, queryFn: () => getSupportUnread(), enabled: !!user, refetchInterval: 30_000, refetchOnWindowFocus: true, staleTime: 15_000 });
  return user ? q.data?.unread ?? 0 : 0;
}
