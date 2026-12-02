import { createFileRoute } from "@tanstack/react-router";

/**
 * Sends "ends soon" and "ended" notices for boosts and Premium packages. Call it once an hour from any scheduler
 * (cron-job.org, GitHub Actions, the host's cron) with the header  Authorization: Bearer <CRON_SECRET>.
 * Agencies also get their own notices when they open their dashboard, so a missed run only delays other people's notices.
 */
export const Route = createFileRoute("/api/cron/promotions")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env["CRON_SECRET"]?.trim();
        const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
        const ok = !!secret && given.length === secret.length && [...given].reduce((d, ch, i) => d | (ch.charCodeAt(0) ^ secret.charCodeAt(i)), 0) === 0;
        if (!ok) return new Response("Unauthorized", { status: 401 });
        const { withDb } = await import("@/lib/community.server");
        const { sweepPromotions } = await import("@/lib/packages.server");
        const r = await withDb((db) => sweepPromotions(db));
        // Agencies the scraper just imported get the admin as owner until the real agency claims them. A failure here must not hide the promotions result.
        const { assignAdminOwner } = await import("@/lib/agency-owner.server");
        const owners = await withDb((db) => assignAdminOwner(db)).then((o) => ({ assigned: o.assigned }), (e: unknown) => ({ error: e instanceof Error ? e.message : "failed" }));
        return Response.json({ ...r, importOwners: owners });
      },
    },
  },
});
