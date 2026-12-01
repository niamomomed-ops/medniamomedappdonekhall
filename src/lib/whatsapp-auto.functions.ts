import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type FinaliseWhatsappStatus = {
  status: "success" | "error";
  triggered_at: string;
  message: string | null;
} | null;

export const getFinaliseWhatsappStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ commande_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<FinaliseWhatsappStatus> => {
    void context;
    const { finaliseJobName } = await import("@/lib/whatsapp-auto.server");
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const sb = supabaseAdmin as any;
      const { data: rows, error } = await sb
        .from("addon_schedule_logs")
        .select("status, triggered_at, message")
        .eq("job_name", finaliseJobName(data.commande_id))
        .order("triggered_at", { ascending: false })
        .limit(1);
      if (error) return null;
      const row = (rows ?? [])[0];
      if (!row) return null;
      return {
        status: row.status === "success" ? "success" : "error",
        triggered_at: row.triggered_at,
        message: row.message ?? null,
      };
    } catch {
      return null;
    }
  });

export const testFinaliseWhatsappWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ test_phone: z.string().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    if (!(await isAdminUser(sb, context.userId)))
      throw new Error("Accès réservé aux administrateurs");
    const { getFinaliseWebhookConfig, postToWebhook } = await import(
      "@/lib/whatsapp-auto.server"
    );
    const { enabled, webhookUrl } = await getFinaliseWebhookConfig(sb);
    if (!enabled) throw new Error("L'addon est désactivé");
    if (!webhookUrl) throw new Error("Aucune URL de webhook enregistrée");
    // Charge de test identique (mêmes champs) à un vrai évènement
    // « commande finalisée », pour pouvoir mapper Make.com → Green API.
    const { pickupMessage } = await import("@/lib/whatsapp-pickup");
    const { data: me } = await sb
      .from("personnel")
      .select("telephone, whatsapp")
      .eq("user_id", context.userId)
      .maybeSingle();
    const testPhone = (
      String(data.test_phone ?? "").replace(/[^\d]/g, "") ||
      String((me as any)?.whatsapp || (me as any)?.telephone || "").replace(
        /[^\d]/g,
        "",
      )
    ).trim();
    const { ok, detail } = await postToWebhook(webhookUrl, {
      event: "commande_finalisee",
      test: true,
      commande_id: "00000000-0000-0000-0000-000000000000",
      numero_commande: "TEST-0001",
      client_nom: "Client Test",
      phone: testPhone,
      type: "lunettes",
      message: pickupMessage("Client Test", "lunettes", "pickup"),
    });
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await (supabaseAdmin as any).from("addon_schedule_logs").insert({
        job_name: "whatsapp-finalise:test",
        status: ok ? "success" : "error",
        message: String(detail).slice(0, 2000),
      });
    } catch {
      /* ignore */
    }
    if (!ok) throw new Error(detail);
    return { ok: true, detail };
  });
