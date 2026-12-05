import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { meQuery } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  ssr: "data-only", // the sign-in check runs on the server too, so a signed-out visitor is redirected before any HTML is sent (no flicker); the page itself still draws in the browser
  beforeLoad: async ({ location, context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/auth", search: { redirect: location.pathname } });
  },
  component: () => <Outlet />,
});
