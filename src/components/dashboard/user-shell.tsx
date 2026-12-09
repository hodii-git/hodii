import { PageTitle } from "@/components/dashboard/ui";
import type { ComponentType, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Building2, Heart, Inbox, LifeBuoy, MessageSquareText, Plus, Settings as SettingsIcon, UserRound } from "lucide-react";
import { UserAvatar } from "@/components/account-button";
import { useAuth } from "@/hooks/use-auth";
import { useUnread } from "@/components/notification-bell";
import { useSupportUnread } from "@/components/support/use-support-unread";
import { DashFrame } from "@/components/dashboard/dash-frame";
import { DashHeader } from "@/components/dashboard/dash-header";
import { AttentionCard, type Attention } from "@/components/dashboard/attention";

const L = Link as unknown as ComponentType<Record<string, unknown>>;

/** The personal account area: Profile first, then Enquiries, Saved and Notifications. */
export function UserShell({ title, sub, children, aside, attention = [] }: { title: string; sub?: string; children: ReactNode; aside?: ReactNode; attention?: Attention[] }) {
  const { user } = useAuth();
  const unread = useUnread();
  const supportUnread = useSupportUnread();
  const name = user?.username ?? "You";
  const items: Attention[] = [...attention];
  if (unread > 0) items.push({ id: "unread", level: "info", title: `${unread} unread notification${unread === 1 ? "" : "s"}`, text: "New matches, replies and price drops are waiting.", to: "/notifications", cta: "Open" });
  if (supportUnread > 0) items.push({ id: "support", level: "info", title: `Hodii Support replied`, text: "You have a new message from the Hodii team.", to: "/support", cta: "Read" });
  if (user && !user.avatarUrl) items.push({ id: "photo", level: "info", title: "Add a profile photo", text: "Agents reply faster to people they can put a face to.", to: "/profile", cta: "Open profile" });
  return (
    <DashFrame
      label="Account sections"
      homeTo={{ to: "/dashboard" }}
      bar={<DashHeader framed />}
      brand={<L to="/dashboard" aria-label="Dashboard home" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 transition hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><UserAvatar name={name} src={user?.avatarUrl} size="md" /><div className="min-w-0"><p className="truncate font-extrabold">{name}</p><p className="text-xs text-muted-foreground">Your account</p></div></L>}
      groups={[{ items: [
        { key: "profile", to: "/profile", label: "Profile", icon: UserRound },
        { key: "enq", to: "/dashboard", label: "Enquiries", icon: Inbox, exact: true },
        { key: "saved", to: "/saved", label: "Saved", icon: Heart },
        { key: "notes", to: "/notifications", label: "Notifications", icon: Bell, badge: unread },
        { key: "support", to: "/support", label: "Support", icon: LifeBuoy, badge: supportUnread },
        { key: "feedback", to: "/feedback", label: "Feedback", icon: MessageSquareText },
        { key: "settings", to: "/settings", label: "Settings", icon: SettingsIcon },
        ...(user && user.agencies.length > 0 ? [{ key: "agencies", label: "Agencies", icon: Building2, sub: user.agencies.map((g) => ({ key: g.id, label: g.name, to: "/dashboard/agency/$slug", params: { slug: g.slug } })) }] : []),
        // A button of its own right under the Agencies list, not one of the agencies inside it.
        { key: "new-agency", to: "/dashboard/agency/new", label: "New agency", icon: Plus, pill: true },
      ] }]}
      extra={aside}
    >
      <PageTitle title={title} sub={sub} />
      <div><AttentionCard items={items} overview={title === "Profile"} /></div>
      <div className="mt-6">{children}</div>
    </DashFrame>
  );
}

export const CARD = "rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6";
