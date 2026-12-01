// Server-only : suivi des sessions « Se connecter en tant que ».
// Enregistre l'ouverture d'une session membre par un admin et permet aux
// fonctions serveur de détecter qu'un admin navigue avec une session membre.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const TABLE = "switch_sessions";
const TTL_MS = 24 * 60 * 60 * 1000;

function isMissingTable(e: any): boolean {
  return e?.code === "42P01";
}

/** Enregistre l'impersonation (best effort : n'échoue jamais le switch). */
export async function recordSwitch(adminId: string, memberId: string) {
  try {
    const { error } = await (supabaseAdmin as any).from(TABLE).insert({
      admin_id: adminId,
      member_id: memberId,
    });
    if (error && !isMissingTable(error)) console.error("recordSwitch:", error.message);
  } catch (e: any) {
    if (!isMissingTable(e)) console.error("recordSwitch:", e?.message ?? e);
  }
}

/** Clôture les impersonations actives d'un membre (retour à la session admin). */
export async function endSwitchesForMember(memberId: string) {
  try {
    const { error } = await (supabaseAdmin as any)
      .from(TABLE)
      .update({ ended_at: new Date().toISOString() })
      .eq("member_id", memberId)
      .is("ended_at", null);
    if (error && !isMissingTable(error)) console.error("endSwitchesForMember:", error.message);
  } catch (e: any) {
    if (!isMissingTable(e)) console.error("endSwitchesForMember:", e?.message ?? e);
  }
}

/**
 * true si une impersonation admin → ce membre est active (moins de 24 h,
 * non clôturée). En cas d'absence de la table, renvoie false (dégradation
 * gracieuse : le filtrage « cacher caisse » normal s'applique).
 */
export async function hasActiveSwitch(sb: any, userId: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - TTL_MS).toISOString();
    const { data, error } = await sb
      .from(TABLE)
      .select("id")
      .eq("member_id", userId)
      .is("ended_at", null)
      .gte("created_at", since)
      .limit(1)
      .maybeSingle();
    if (error) return false;
    return !!data;
  } catch {
    return false;
  }
}
