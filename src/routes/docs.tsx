import { createFileRoute } from "@tanstack/react-router";
import { Markdown } from "@/components/docs/markdown";
import doc from "../../docs/PORTFOLIO.md?raw";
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
  component: Docs,
});

function Docs() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-24 pt-32 lg:pt-44">
      <article className="text-[1.02rem]"><Markdown source={doc} /></article>
    </main>
  );
}
