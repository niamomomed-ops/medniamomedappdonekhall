import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { computeReminderDate, shiftIso, todayIso, RDV_REMINDER_LEAD_DAYS } from "@/lib/rdv";

const ALLOWED = ["admin", "agent_vente"] as const;

async function getRoles(sb: any, userId: string): Promise<string[]> {
  const { data } = await sb.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: { role: string }) => r.role);
}

async function assertAccess(sb: any, userId: string) {
  const roles = await getRoles(sb, userId);
  if (!roles.some((r) => (ALLOWED as readonly string[]).includes(r))) {
    throw new Error("Forbidden");
  }
  return roles;
}

export type RdvRow = {
  commande_id: string;
  numero_commande: number | null;
  monthly_position: number | null;
  client_id: string;
  client_nom: string;
  telephone: string | null;
  whatsapp: string | null;
  date_livraison: string;
  rdv_duree_mois: number;
  reminder_date: string;
  rappele_at: string | null;
  created_by: string | null;
};

async function fetchRdvRows(sb: any, userId: string, roles: string[]): Promise<RdvRow[]> {
  let q = sb
    .from("commandes")
    .select(
      "id, numero_commande, monthly_position, client_id, date_livraison, rdv_duree_mois, rdv_rappele_at, created_by, clients:client_id(id, nom_complet, telephone, whatsapp)",
    )
    .not("rdv_duree_mois", "is", null)
    .not("date_livraison", "is", null);
  if (!roles.includes("admin")) {
    q = q.eq("created_by", userId);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as any[];
  const out: RdvRow[] = [];
  for (const r of rows) {
    const reminder = computeReminderDate(r.date_livraison, r.rdv_duree_mois);
    if (!reminder) continue;
    out.push({
      commande_id: r.id,
      numero_commande: r.numero_commande,
      monthly_position: r.monthly_position,
      client_id: r.client_id,
      client_nom: r.clients?.nom_complet ?? "—",
      telephone: r.clients?.telephone ?? null,
      whatsapp: r.clients?.whatsapp ?? null,
      date_livraison: r.date_livraison,
      rdv_duree_mois: r.rdv_duree_mois,
      reminder_date: reminder,
      rappele_at: r.rdv_rappele_at,
      created_by: r.created_by,
    });
  }
  return out;
}

export const listRendezVous = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const roles = await assertAccess(context.supabase, context.userId);
    return fetchRdvRows(context.supabase, context.userId, roles);
  });

export const countRdvToday = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ count: number }> => {
    const roles = await getRoles(context.supabase, context.userId);
    if (!roles.some((r) => (ALLOWED as readonly string[]).includes(r))) return { count: 0 };
    const rows = await fetchRdvRows(context.supabase, context.userId, roles);
    const today = todayIso();
    let count = 0;
    for (const r of rows) {
      if (r.rappele_at) continue;
      const windowStart = shiftIso(r.reminder_date, -RDV_REMINDER_LEAD_DAYS);
      if (windowStart <= today && today <= r.reminder_date) count += 1;
    }
    return { count };
  });

/** Map { client_id: reminder_date ISO } — latest commande's rdv only. */
export const listClientsNextRdv = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, string>> => {
    const roles = await assertAccess(context.supabase, context.userId);
    const rows = await fetchRdvRows(context.supabase, context.userId, roles);
    // For each client, keep the most recent commande's reminder date.
    rows.sort((a, b) => b.date_livraison.localeCompare(a.date_livraison));
    const out: Record<string, string> = {};
    for (const r of rows) {
      if (!out[r.client_id]) out[r.client_id] = r.reminder_date;
    }
    return out;
  });

export const markRdvRappele = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((i) => z.object({ commande_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAccess(context.supabase, context.userId);
    const { error } = await (context.supabase as any)
      .from("commandes")
      .update({ rdv_rappele_at: new Date().toISOString(), rdv_rappele_by: context.userId })
      .eq("id", data.commande_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const cancelRdvRappele = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((i) => z.object({ commande_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAccess(context.supabase, context.userId);
    const { error } = await (context.supabase as any)
      .from("commandes")
      .update({ rdv_rappele_at: null, rdv_rappele_by: null })
      .eq("id", data.commande_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
