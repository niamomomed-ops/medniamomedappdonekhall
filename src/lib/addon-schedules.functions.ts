import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AddonKey } from "@/lib/addons.functions";

export type AddonScheduleKind =
  | "monthly_first"
  | "weekly_monday"
  | "specific"
  | "interval";

export type AddonIntervalUnit = "minutes" | "hours" | "days" | "weeks";

export type AddonSchedule = {
  addon_key: AddonKey;
  kind: AddonScheduleKind;
  scheduled_at: string | null;
  interval_value: number | null;
  interval_unit: AddonIntervalUnit | null;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
};

async function assertAdmin(sb: any, userId: string) {
  const { data, error } = await sb
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Accès réservé aux administrateurs");
}

export const listAddonSchedules = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AddonSchedule[]> => {
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("addon_schedules")
      .select(
        "addon_key, kind, scheduled_at, interval_value, interval_unit, last_run_at, created_at, updated_at",
      );
    if (error) {
      if ((error as any).code === "42P01") return [];
      throw new Error(error.message);
    }
    return (data ?? []) as AddonSchedule[];
  });

const UpsertInput = z.object({
  addon_key: z.string().min(1),
  kind: z.enum(["monthly_first", "weekly_monday", "specific", "interval"]),
  scheduled_at: z.string().nullable(),
  interval_value: z.number().int().positive().nullable().optional(),
  interval_unit: z.enum(["minutes", "hours", "days", "weeks"]).nullable().optional(),
});

export const upsertAddonSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => UpsertInput.parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    if (data.kind === "specific" && !data.scheduled_at) {
      throw new Error("Date/heure requise pour une planification spécifique");
    }
    if (data.kind === "specific" && data.scheduled_at) {
      if (new Date(data.scheduled_at).getTime() <= Date.now()) {
        throw new Error("La date planifiée doit être dans le futur");
      }
    }
    if (data.kind === "interval") {
      if (!data.interval_value || !data.interval_unit) {
        throw new Error("Valeur et unité d'intervalle requises");
      }
    }
    const payload = {
      addon_key: data.addon_key,
      kind: data.kind,
      scheduled_at: data.kind === "specific" ? data.scheduled_at : null,
      interval_value: data.kind === "interval" ? data.interval_value ?? null : null,
      interval_unit: data.kind === "interval" ? data.interval_unit ?? null : null,
      last_run_at: null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb
      .from("addon_schedules")
      .upsert(payload, { onConflict: "addon_key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteAddonSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ addon_key: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { error } = await sb
      .from("addon_schedules")
      .delete()
      .eq("addon_key", data.addon_key);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AddonScheduleLog = {
  id: string;
  job_name: string;
  triggered_at: string;
  status: string;
  message: string | null;
};

export const listAddonScheduleLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AddonScheduleLog[]> => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { data, error } = await sb
      .from("addon_schedule_logs")
      .select("id, job_name, triggered_at, status, message")
      .order("triggered_at", { ascending: false })
      .limit(50);
    if (error) {
      if ((error as any).code === "42P01") return [];
      throw new Error(error.message);
    }
    return (data ?? []) as AddonScheduleLog[];
  });

export const clearAddonScheduleLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { error } = await sb
      .from("addon_schedule_logs")
      .delete()
      .not("id", "is", null);
    if (error) {
      if ((error as any).code === "42P01") return { ok: true };
      throw new Error(error.message);
    }
    return { ok: true };
  });
