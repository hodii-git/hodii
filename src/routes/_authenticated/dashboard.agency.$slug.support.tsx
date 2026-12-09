import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/dashboard/ui";
import { SupportChat } from "@/components/support/support-chat";

export const Route = createFileRoute("/_authenticated/dashboard/agency/$slug/support")({
  head: () => ({ meta: [{ title: "Support | Hodii" }, { name: "robots", content: "noindex" }] }),
  component: AgencySupport,
});

function AgencySupport() {
  return (
    <div className="min-w-0">
      <PageHeader title="Support" sub="A direct line to the Hodii team." />
      <SupportChat />
    </div>
  );
}
