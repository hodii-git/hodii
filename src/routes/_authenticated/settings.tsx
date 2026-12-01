import { createFileRoute } from "@tanstack/react-router";
import { UserShell } from "@/components/dashboard/user-shell";
import { AccountSettings } from "@/components/dashboard/account-settings";
import { useAuth } from "@/hooks/use-auth";
import { absUrl } from "@/lib/site";
import { Loader } from "@/components/loader";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { property: "og:url", content: absUrl("/settings") },
      { title: "Settings — Hodii" },
      { name: "description", content: "Your username, password, email, recovery codes and sessions." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: absUrl("/settings") }],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user, signOut } = useAuth();
  return (
    <UserShell title="Settings" sub="Your username, password, email, recovery codes and sessions.">
      {user ? <AccountSettings username={user.username} email={user.email} onSignOut={signOut} /> : <div className="grid place-items-center py-16"><Loader size="lg" label="Loading" /></div>}
    </UserShell>
  );
}
