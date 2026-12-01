// Envoi automatique WhatsApp (via webhook Make.com) quand une commande
// passe au statut « Finalisée ». Server-only.
//
// Aucune nouvelle table : la configuration vit dans addons_settings.config
// et les tentatives sont tracées dans addon_schedule_logs
// (job_name = "whatsapp-finalise:<commande_id>").

import { pickupMessage } from "@/lib/whatsapp-pickup";

export const WHATSAPP_FINALISE_ADDON = "whatsapp_finalise_auto";

export function finaliseJobName(commandeId: string) {
  return `whatsapp-finalise:${commandeId}`;
}

/**
 * Les journaux sont écrits avec le client admin : la table addon_schedule_logs
 * n'autorise pas l'insertion par les utilisateurs (RLS), comme pour les autres
 * tâches planifiées.
 */
export async function logAttempt(
  _sb: any,
  commandeId: string,
  status: "success" | "error" | "skipped",
  message: string,
) {
  try {
    const sb = await dbClient(_sb);
    await sb.from("addon_schedule_logs").insert({
      job_name: finaliseJobName(commandeId),
      status,
      message: String(message).slice(0, 2000),
    });
  } catch {
    /* table absente : on ignore */
  }
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/**
 * Client de lecture/écriture : on privilégie le client admin quand la clé
 * service_role est disponible, sinon on retombe sur le client authentifié
 * appelant (base externe sans clé service_role).
 */
async function dbClient(sb?: any) {
  try {
    const a = await admin();
    // Force l'initialisation du proxy : lève si la clé est absente.
    void a.from;
    return a;
  } catch {
    if (!sb) throw new Error("Aucun accès base de données");
    return sb;
  }
}

async function alreadySent(_sb: any, commandeId: string): Promise<boolean> {
  try {
    const sb = await dbClient(_sb);
    const { data } = await sb
      .from("addon_schedule_logs")
      .select("id")
      .eq("job_name", finaliseJobName(commandeId))
      .eq("status", "success")
      .limit(1);
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function getFinaliseWebhookConfig(
  _sb?: any,
): Promise<{ enabled: boolean; webhookUrl: string }> {
  try {
    const sb = await dbClient(_sb);
    const { data } = await sb
      .from("addons_settings")
      .select("enabled, config")
      .eq("addon_key", WHATSAPP_FINALISE_ADDON)
      .maybeSingle();
    const cfg = ((data as any)?.config ?? {}) as Record<string, unknown>;
    return {
      enabled: !!(data as any)?.enabled,
      webhookUrl: String(cfg["webhook_url"] ?? "").trim(),
    };
  } catch {
    return { enabled: false, webhookUrl: "" };
  }
}

export async function postToWebhook(
  webhookUrl: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; detail: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = (await res.text().catch(() => "")).slice(0, 300);
    return {
      ok: res.ok,
      detail: res.ok ? text || "OK" : `HTTP ${res.status} ${text}`,
    };
  } catch (e) {
    return { ok: false, detail: (e as Error).message || "Échec réseau" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envoi best-effort. Ne lève jamais : la finalisation ne doit pas échouer
 * à cause du webhook.
 */
export async function sendFinaliseWhatsapp(
  sb: any,
  commandeId: string,
): Promise<{ sent: boolean; reason?: string }> {
  try {
    const { enabled, webhookUrl } = await getFinaliseWebhookConfig(sb);
    if (!enabled) return { sent: false, reason: "addon désactivé" };
    if (!webhookUrl) {
      await logAttempt(sb, commandeId, "skipped", "Webhook non configuré");
      return { sent: false, reason: "webhook non configuré" };
    }
    if (await alreadySent(sb, commandeId))
      return { sent: false, reason: "déjà envoyé" };

    const { data: cmd, error } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, type, clients:client_id (nom_complet, telephone, whatsapp)",
      )
      .eq("id", commandeId)
      .maybeSingle();
    if (error || !cmd) {
      await logAttempt(sb, commandeId, "error", "Commande introuvable");
      return { sent: false, reason: "commande introuvable" };
    }

    const client = (cmd as any).clients ?? {};
    const rawPhone = String(client.whatsapp || client.telephone || "").trim();
    const phone = rawPhone.replace(/[^\d]/g, "");
    const numero = (cmd as any).numero_commande ?? commandeId;
    if (!phone) {
      await logAttempt(
        sb,
        commandeId,
        "error",
        `${numero} — aucun numéro WhatsApp pour le client`,
      );
      return { sent: false, reason: "pas de numéro" };
    }

    const message = pickupMessage(client.nom_complet, (cmd as any).type, "pickup");
    const { ok, detail } = await postToWebhook(webhookUrl, {
      event: "commande_finalisee",
      commande_id: commandeId,
      numero_commande: numero,
      client_nom: client.nom_complet ?? null,
      phone,
      type: (cmd as any).type ?? null,
      message,
    });

    await logAttempt(
      sb,
      commandeId,
      ok ? "success" : "error",
      `${numero} → ${phone} : ${detail}`,
    );
    return ok ? { sent: true } : { sent: false, reason: detail };
  } catch (e) {
    await logAttempt(sb, commandeId, "error", (e as Error).message);
    return { sent: false, reason: (e as Error).message };
  }
}
