import { createFileRoute } from "@tanstack/react-router";

const TZ = "Africa/Casablanca";
const JOB = "backup-tick";

function nowInTz(tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wd = get("weekday");
  const dowMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    dow: dowMap[wd] ?? 0,
  };
}

// Tick appelé par pg_cron toutes les 5 minutes.
export const Route = createFileRoute("/api/public/hooks/backup-tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let logger: null | ((status: string, message: string) => Promise<void>) = null;

        const secret = request.headers.get("x-backup-secret");
        const expected = process.env.BACKUP_CRON_SECRET;
        if (!expected) {
          return Response.json(
            { ok: false, error: "BACKUP_CRON_SECRET non configuré" },
            { status: 500 },
          );
        }
        if (!secret || secret !== expected) {
          return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });
        }

        try {
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
          const sb = supabaseAdmin as any;
          const { runBackup } = await import("@/lib/backup-runner.server");

          logger = async (status: string, message: string) => {
            try {
              await sb.from("addon_schedule_logs").insert({
                job_name: JOB,
                status,
                message: message.slice(0, 2000),
              });
            } catch {
              /* logging optional */
            }
          };

          await logger("triggered", "Webhook called");

          const { data: settings, error: settingsError } = await sb
            .from("backup_settings")
            .select("*")
            .eq("id", "singleton")
            .maybeSingle();

          if (settingsError) {
            await logger("error", `backup_settings: ${settingsError.message}`);
            return Response.json(
              { ok: false, error: `backup_settings: ${settingsError.message}` },
              { status: 500 },
            );
          }

          if (!settings) {
            await logger("skipped", "no backup_settings row");
            return Response.json({ ok: true, triggered: [], reason: "no-settings" });
          }

          const local = nowInTz(TZ);
          const localMinutes = local.hour * 60 + local.minute;
          const [dailyH, dailyM] = String(settings.daily_time ?? "23:00")
            .slice(0, 5)
            .split(":")
            .map((x: string) => Number(x));
          const dailyMinutes = dailyH * 60 + dailyM;
          // Rattrapage : on ne dépend plus d'une fenêtre stricte de 5 min.
          // Dès que l'heure cible est passée dans la journée locale et qu'aucune
          // sauvegarde n'a encore eu lieu aujourd'hui, on déclenche.
          const dueToday = localMinutes >= dailyMinutes;

          const triggered: string[] = [];
          const details: string[] = [
            `local ${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}`,
            `daily target ${String(dailyH).padStart(2, "0")}:${String(dailyM).padStart(2, "0")}`,
            `due=${dueToday}`,
          ];


          async function alreadyRanToday(trigger: string): Promise<boolean> {
            // "aujourd'hui" en heure Casablanca
            const startLocal = new Date(
              Date.UTC(local.year, local.month - 1, local.day) - 1 * 3600 * 1000,
            ).toISOString();
            const { data } = await sb
              .from("backup_runs")
              .select("id")
              .eq("trigger", trigger)
              .gte("started_at", startLocal)
              .limit(1);
            return Array.isArray(data) && data.length > 0;
          }

          if (settings.daily_enabled && dueToday) {
            if (await alreadyRanToday("daily")) {
              details.push("daily: already ran today");
            } else {
              const r = await runBackup(sb, { trigger: "daily" });
              triggered.push(`daily:${r.status}`);
              details.push(`daily fired -> ${r.status}`);
            }
          }
          if (
            settings.weekly_enabled &&
            dueToday &&
            local.dow === Number(settings.weekly_dow ?? 0)
          ) {
            if (await alreadyRanToday("weekly")) {
              details.push("weekly: already ran today");
            } else {
              const r = await runBackup(sb, { trigger: "weekly" });
              triggered.push(`weekly:${r.status}`);
              details.push(`weekly fired -> ${r.status}`);
            }
          }
          if (
            settings.monthly_enabled &&
            dueToday &&
            local.day === Number(settings.monthly_day ?? 1)
          ) {
            if (await alreadyRanToday("monthly")) {
              details.push("monthly: already ran today");
            } else {
              const r = await runBackup(sb, { trigger: "monthly" });
              triggered.push(`monthly:${r.status}`);
              details.push(`monthly fired -> ${r.status}`);
            }
          }

          await logger(
            triggered.length ? "success" : "skipped",
            details.join(" ; "),
          );

          return Response.json({ ok: true, local, triggered, details });
        } catch (e) {
          const msg = (e as Error).message;
          if (logger) await logger("error", msg);
          return Response.json({ ok: false, error: msg }, { status: 500 });
        }
      },
    },
  },
});
