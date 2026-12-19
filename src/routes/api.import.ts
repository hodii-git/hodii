import { createFileRoute } from "@tanstack/react-router";

/**
 * Receives what the phone scraper collected. POST JSON with  Authorization: Bearer <HODII_IMPORT_TOKEN>:
 *   { "kind": "agencies", "records": [ <scraper/out/agencies/*.json>, … ] }
 *   { "kind": "listings", "folder": "<agency slug>", "records": [ <scraper/out/listings/<slug>/*.json>, … ] }
 * Up to 25 records per request. Answers { results: [{ key, status: created|updated|duplicate|skipped, reason? }] }.
 * Sending the same records again is harmless. Without HODII_IMPORT_TOKEN set on the server the endpoint stays closed.
 */
const MAX = 25;
export const Route = createFileRoute("/api/import")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["HODII_IMPORT_TOKEN"]?.trim();
        const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
        const ok = !!secret && secret.length >= 16 && given.length === secret.length && [...given].reduce((d, ch, i) => d | (ch.charCodeAt(0) ^ secret.charCodeAt(i)), 0) === 0;
        if (!ok) return new Response("Unauthorized", { status: 401 });
        let body: { kind?: string; folder?: string; records?: unknown[] };
        try { body = await request.json(); } catch { return Response.json({ error: "Send JSON" }, { status: 400 }); }
        if (body.kind === "dedupe") {
          const { withDb } = await import("@/lib/community.server");
          const { dedupeProperties } = await import("@/lib/import/dedupe-run.server");
          const r = await withDb((db) => dedupeProperties(db, { apply: (body as { apply?: boolean }).apply === true, probable: (body as { probable?: boolean }).probable === true }));
          return Response.json({ ...r, report: r.report.slice(0, 50) });
        }
        const records = Array.isArray(body.records) ? body.records : [];
        if (!records.length || records.length > MAX) return Response.json({ error: `Send 1 to ${MAX} records` }, { status: 400 });
        const { withDb } = await import("@/lib/community.server");
        const ing = await import("@/lib/import/ingest.server");
        if (body.kind === "agencies") return Response.json({ results: await withDb((db) => ing.ingestAgencies(db, records as never)) });
        if (body.kind === "listings" && typeof body.folder === "string" && /^[a-z0-9][a-z0-9-]{0,120}$/i.test(body.folder)) return Response.json({ results: await withDb((db) => ing.ingestListings(db, body.folder!, records as never)) });
        return Response.json({ error: "kind must be agencies or listings (listings need a folder)" }, { status: 400 });
      },
    },
  },
});
