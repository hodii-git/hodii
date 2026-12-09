import { createFileRoute } from "@tanstack/react-router";
import { UserShell } from "@/components/dashboard/user-shell";
import { SupportChat } from "@/components/support/support-chat";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Support — Hodii" }, { name: "robots", content: "noindex" }] }),
  component: SupportPage,
});

function SupportPage() {
  return (
    <UserShell title="Support" sub="A direct line to the Hodii team.">
      <SupportChat />
    </UserShell>
  );
}
