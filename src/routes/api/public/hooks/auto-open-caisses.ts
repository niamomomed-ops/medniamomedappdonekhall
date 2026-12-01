import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/auto-open-caisses")({
  server: {
    handlers: {
      POST: async ({ request }) => {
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
          const { sweepAutoOpenCaisses } = await import("@/lib/caisses.functions");
          const opened = await sweepAutoOpenCaisses(supabaseAdmin);
          // Rattrapage : si une caisse est ouverte aujourd'hui (même ouverte ailleurs), lancer la sauvegarde du jour (limitée à 1/jour).
          const { count } = await supabaseAdmin.from("caisses").select("id", { count: "exact", head: true }).eq("status", "open").gte("opened_at", new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString());
          if ((count ?? 0) > 0) {
            const { runBackup } = await import("@/lib/backup-runner.server");
            await runBackup(supabaseAdmin as any, { trigger: "caisse_open" }).catch(() => {});
          }
          return Response.json({ ok: true, opened: opened.length });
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
