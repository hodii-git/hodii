import { createFileRoute, notFound } from "@tanstack/react-router";
import { AnalyticsKitPage } from "@/components/analytics/kit-page";

/** A private preview of the analytics chart kit with sample data. It exists only in development and is never served on the live site. */
export const Route = createFileRoute("/dev/analytics-kit")({
  beforeLoad: () => { if (!import.meta.env.DEV) throw notFound(); },
  head: () => ({ meta: [{ title: "Analytics kit" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: AnalyticsKitPage,
});
