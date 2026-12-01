import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/auto-close-caisses")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // SECURITY: require a shared secret (same pattern as run-scheduled-backup)
        // to prevent unauthenticated callers from triggering admin sweeps.
        const secret = request.headers.get("x-cron-secret");
        const expected =
          process.env.CAISSES_CRON_SECRET || process.env.BACKUP_CRON_SECRET;
        if (!expected) {
          return Response.json(
            { ok: false, error: "CAISSES_CRON_SECRET non configuré" },
            { status: 500 },
          );
        }
        if (!secret || secret !== expected) {
          return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });
        }
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { sweepAutoCloseCaisses } = await import("@/lib/caisses.functions");
          const closed = await sweepAutoCloseCaisses(supabaseAdmin);
          return Response.json({ ok: true, closed: closed.length });
        } catch (e) {
          return Response.json(
            { ok: false, error: (e as Error).message },
            { status: 500 },
          );
        }
      },
    },
  },
});