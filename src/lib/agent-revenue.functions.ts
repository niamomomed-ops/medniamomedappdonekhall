import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAdminUser } from "@/lib/server-roles";

export type RevenueBreakdown = {
  netCommandes: number;
  netTransactions: number;
  caTotal: number;
  totalMontants: number;
  totalRestes: number;
  totalEntrees: number;
  totalSorties: number;
  totalRemboursements: number;
};

/** Somme des versements par commande, par lots pour éviter des URL trop longues (Bad Request). */
async function sumVersementsByCommande(sb: any, cmdIds: string[]): Promise<Record<string, number>> {
  const map: Record<string, number> = {};
  const CHUNK = 150;
  for (let i = 0; i < cmdIds.length; i += CHUNK) {
    const slice = cmdIds.slice(i, i + CHUNK);
    const vs: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error: vErr } = await sb
        .from("versements")
        .select("commande_id, amount")
        .in("commande_id", slice)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (vErr) throw new Error(vErr.message);
      vs.push(...((page ?? []) as any[]));
      if ((page ?? []).length < 1000) break;
    }
    for (const v of (vs ?? []) as Array<{ commande_id: string | null; amount: number | string | null }>) {
      if (!v.commande_id) continue;
      map[v.commande_id] = (map[v.commande_id] ?? 0) + Number(v.amount ?? 0);
    }
  }
  return map;
}

async function computeAgentRevenue(
  sb: any,
  agentId: string,
): Promise<RevenueBreakdown> {
  // Commandes de l'agent (non supprimées). Le reste stocké peut être obsolète —
  // on le recalcule comme la liste : max(0, montant − avance − Σversements).
  const { data: cmds, error: cErr } = await sb
    .from("commandes")
    .select("id, montant, avance")
    .eq("created_by", agentId)
    .is("deleted_at", null);
  if (cErr) throw new Error(cErr.message);

  const cmdList = (cmds ?? []) as Array<{ id: string; montant: number | string | null; avance: number | string | null }>;
  const cmdIds = cmdList.map((c) => c.id);
  const versementsMap = await sumVersementsByCommande(sb, cmdIds);


  let totalMontants = 0;
  let totalRestes = 0;
  for (const c of cmdList) {
    const montant = Number(c.montant ?? 0);
    const avance = Number(c.avance ?? 0);
    const reste = Math.max(0, montant - avance - (versementsMap[c.id] ?? 0));
    totalMontants += montant;
    totalRestes += reste;
  }
  const netCommandes = totalMontants - totalRestes;


  // Caisses appartenant à l'agent (owner via agent_id ou opened_by)
  const { data: caisses, error: caErr } = await sb
    .from("caisses")
    .select("id")
    .or(`agent_id.eq.${agentId},opened_by.eq.${agentId}`);
  if (caErr) throw new Error(caErr.message);
  const caisseIds = (caisses ?? []).map((c: any) => c.id as string);

  let totalEntrees = 0;
  let totalSorties = 0;
  if (caisseIds.length > 0) {
    const { data: txs, error: tErr } = await sb
      .from("transactions")
      .select("type, amount")
      .eq("is_manual", true)
      .in("caisse_id", caisseIds);
    if (tErr) throw new Error(tErr.message);
    for (const t of (txs ?? []) as Array<{ type: string; amount: number | string | null }>) {
      const amt = Number(t.amount ?? 0);
      if (t.type === "entree") totalEntrees += amt;
      else if (t.type === "sortie") totalSorties += amt;
    }
  }
  const netTransactions = totalEntrees - totalSorties;

  // Remboursements dette (client_versements) enregistrés par l'agent.
  const { data: cvs, error: cvErr } = await sb
    .from("client_versements")
    .select("amount")
    .eq("created_by", agentId);
  if (cvErr) throw new Error(cvErr.message);
  let totalRemboursements = 0;
  for (const v of (cvs ?? []) as Array<{ amount: number | string | null }>) {
    totalRemboursements += Number(v.amount ?? 0);
  }

  return {
    netCommandes,
    netTransactions,
    caTotal: netCommandes + netTransactions + totalRemboursements,
    totalMontants,
    totalRestes,
    totalEntrees,
    totalSorties,
    totalRemboursements,
  };
}

export const getMyRevenue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RevenueBreakdown> => {
    return computeAgentRevenue(context.supabase, context.userId);
  });

export const getAgentRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ agentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<RevenueBreakdown> => {
    const admin = await isAdminUser(context.supabase, context.userId);
    if (!admin && data.agentId !== context.userId) {
      throw new Error("Forbidden");
    }
    return computeAgentRevenue(context.supabase, data.agentId);
  });
async function readAllPages(build: () => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build()
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as any[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
export const getGlobalRevenue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RevenueBreakdown> => {
    const admin = await isAdminUser(context.supabase, context.userId);
    if (!admin) throw new Error("Forbidden: admin only");
    const sb = context.supabase as any;

    // Toutes les commandes non supprimées — reste recalculé (montant − avance − Σversements).
    const cmdList = (await readAllPages(() =>
      sb.from("commandes").select("id, montant, avance").is("deleted_at", null),
    )) as Array<{ id: string; montant: number | string | null; avance: number | string | null }>;
    const cmdIds = cmdList.map((c) => c.id);
    const versementsMap = await sumVersementsByCommande(sb, cmdIds);


    let totalMontants = 0;
    let totalRestes = 0;
    for (const c of cmdList) {
      const montant = Number(c.montant ?? 0);
      const avance = Number(c.avance ?? 0);
      const reste = Math.max(0, montant - avance - (versementsMap[c.id] ?? 0));
      totalMontants += montant;
      totalRestes += reste;
    }
    const netCommandes = totalMontants - totalRestes;


    // Toutes les transactions manuelles
    const { data: txs, error: tErr } = await sb
      .from("transactions")
      .select("type, amount")
      .eq("is_manual", true);
    if (tErr) throw new Error(tErr.message);

    let totalEntrees = 0;
    let totalSorties = 0;
    for (const t of (txs ?? []) as Array<{ type: string; amount: number | string | null }>) {
      const amt = Number(t.amount ?? 0);
      if (t.type === "entree") totalEntrees += amt;
      else if (t.type === "sortie") totalSorties += amt;
    }
    const netTransactions = totalEntrees - totalSorties;

    // Tous les remboursements dette (client_versements).
    const cvs = await readAllPages(() => sb.from("client_versements").select("amount"));
    let totalRemboursements = 0;
    for (const v of cvs as Array<{ amount: number | string | null }>) {
      totalRemboursements += Number(v.amount ?? 0);
    }

    return {
      netCommandes,
      netTransactions,
      caTotal: netCommandes + netTransactions + totalRemboursements,
      totalMontants,
      totalRestes,
      totalEntrees,
      totalSorties,
      totalRemboursements,
    };
  });
