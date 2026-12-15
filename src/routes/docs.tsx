import { createFileRoute } from "@tanstack/react-router";
import { DocsPage } from "@/components/docs/docs-page";
import { absUrl } from "@/lib/site";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: "Documentation | Hodii" },
      { name: "description", content: "How Hodii works: search, listings, Basic, Silver and Gold visibility, payments, verification, safety and the technology behind it." },
      { property: "og:title", content: "Hodii documentation" },
      { property: "og:url", content: absUrl("/docs") },
    ],
    links: [{ rel: "canonical", href: absUrl("/docs") }],
  }),
  component: DocsPage,
});
