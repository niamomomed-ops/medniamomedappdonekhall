import { createFileRoute } from "@tanstack/react-router";

const TZ = "Africa/Casablanca";
const JOB = "apply-addon-schedules";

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

export const Route = createFileRoute("/api/public/hooks/apply-addon-schedules")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let logger: null | ((status: string, message: string) => Promise<void>) = null;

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
          const sb = supabaseAdmin as any;

          logger = async (status: string, message: string) => {
            try {
              await sb.from("addon_schedule_logs").insert({
                job_name: JOB,
                status,
                message: message.slice(0, 2000),
              });
            } catch {
              /* logging table optional */
            }
          };

          await logger("triggered", "Webhook called");

          const { data: rows, error } = await sb
            .from("addon_schedules")
            .select(
              "addon_key, kind, scheduled_at, interval_value, interval_unit, last_run_at",
            );
          if (error) throw new Error(error.message);

          const now = new Date();
          const local = nowInTz(TZ);
          const applied: string[] = [];
          const details: string[] = [];

          if (!rows || rows.length === 0) {
            await logger("skipped", "No addon schedules configured");
            return Response.json({ ok: true, applied, tz: TZ, local });
          }

          for (const r of rows as any[]) {
            let shouldEnable = false;
            let removeAfter = false;
            let reason = "";

            if (r.kind === "specific" && r.scheduled_at) {
              if (new Date(r.scheduled_at).getTime() <= now.getTime()) {
                shouldEnable = true;
                removeAfter = true;
                reason = `specific due (${r.scheduled_at})`;
              } else {
                reason = `specific pending (${r.scheduled_at})`;
              }
            } else if (r.kind === "monthly_first") {
              // Chaque 1er du mois à minuit heure Casablanca
              if (local.day === 1 && local.hour === 0) {
                shouldEnable = true;
                reason = "monthly_first match (00h Casablanca)";
              } else {
                reason = `monthly_first waiting (day=${local.day} hour=${local.hour})`;
              }
            } else if (r.kind === "weekly_monday") {
              if (local.dow === 1 && local.hour === 0) {
                shouldEnable = true;
                reason = "weekly_monday match (00h Casablanca)";
              } else {
                reason = `weekly_monday waiting (dow=${local.dow} hour=${local.hour})`;
              }
            } else if (r.kind === "interval" && r.interval_value && r.interval_unit) {
              const unitMs: Record<string, number> = {
                minutes: 60_000,
                hours: 3_600_000,
                days: 86_400_000,
                weeks: 604_800_000,
              };
              const stepMs = unitMs[r.interval_unit] * Number(r.interval_value);
              const last = r.last_run_at ? new Date(r.last_run_at).getTime() : 0;
              const elapsed = now.getTime() - last;
              if (!last || elapsed >= stepMs) {
                shouldEnable = true;
                reason = `interval due (every ${r.interval_value} ${r.interval_unit})`;
              } else {
                reason = `interval waiting (${Math.round((stepMs - elapsed) / 1000)}s left)`;
              }
            }

            details.push(`${r.addon_key}: ${reason}`);

            if (shouldEnable) {
              const { error: upErr } = await sb
                .from("addons_settings")
                .upsert(
                  {
                    addon_key: r.addon_key,
                    enabled: true,
                    updated_at: new Date().toISOString(),
                  },
                  { onConflict: "addon_key" },
                );
              if (upErr) {
                await logger("error", `${r.addon_key}: ${upErr.message}`);
                continue;
              }
              applied.push(r.addon_key);
              if (removeAfter) {
                await sb.from("addon_schedules").delete().eq("addon_key", r.addon_key);
              } else {
                await sb
                  .from("addon_schedules")
                  .update({ last_run_at: new Date().toISOString() })
                  .eq("addon_key", r.addon_key);
              }
            }
          }

          await logger(
            applied.length ? "success" : "skipped",
            `local=${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")} ${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")} | applied=[${applied.join(",")}] | ${details.join(" ; ")}`,
          );

          return Response.json({ ok: true, applied, tz: TZ, local, details });
        } catch (e) {
          const msg = (e as Error).message;
          if (logger) await logger("error", msg);
          return Response.json({ ok: false, error: msg }, { status: 500 });
        }
      },
    },
  },
});
