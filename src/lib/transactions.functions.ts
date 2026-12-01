import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { assertAnyRole, getEffectiveRoles, isAdminUser } from "@/lib/server-roles";
import { isMirroredAdvanceTransaction } from "@/lib/caisse-transaction-utils";


async function assertTxAccess(supabase: any, userId: string) {
  await assertAnyRole(
    supabase,
    userId,
    ["admin", "agent_vente", "agent_montage"],
    "Forbidden: transactions reserved to admin, agent_vente and agent_montage",
  );
}

async function isAdmin(supabase: any, userId: string) {
  return await isAdminUser(supabase, userId);
}
async function assertCaisseOpenForTx(supabase: any, txId: string) {
  const { data, error } = await supabase
    .from("transactions")
    .select("caisse_id, caisses:caisse_id(status)")
    .eq("id", txId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Transaction introuvable");
  const status = (data as any).caisses?.status;
  if (status !== "open") throw new Error("Caisse fermée : modification/suppression interdite");
}

async function getOpenCaisse(supabase: any, userId: string, admin: boolean) {
  let q: any = supabase.from("caisses").select("id").eq("status", "open");
  if (!admin) q = q.or(`agent_id.eq.${userId},opened_by.eq.${userId}`);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  return data as { id: string } | null;
}


export const getCurrentOpenCaisse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertTxAccess(context.supabase, context.userId);
    const admin = await isAdmin(context.supabase, context.userId);
    return await getOpenCaisse(context.supabase, context.userId, admin);
  });

/**
 * Liste tous les agents de vente actifs avec l'id de leur caisse ouverte (ou null).
 * Utilisé pour le dropdown du formulaire transaction (admin / agent_montage).
 */
export const listAgentCaisseStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertTxAccess(context.supabase, context.userId);
    const { data: agents, error } = await context.supabase
      .from("personnel")
      .select("id, name")
      .eq("status", "active")
      .eq("role", "agent_vente")
      .order("name");
    if (error) throw new Error(error.message);
    const ids = (agents ?? []).map((a: any) => a.id);
    const openMap = new Map<string, string>();
    if (ids.length) {
      const orFilter = ids
        .map((id: string) => `agent_id.eq.${id},opened_by.eq.${id}`)
        .join(",");
      const { data: caisses, error: cErr } = await (context.supabase as any)
        .from("caisses")
        .select("id, agent_id, opened_by")
        .eq("status", "open")
        .or(orFilter);
      if (cErr) throw new Error(cErr.message);
      for (const c of (caisses ?? []) as any[]) {
        for (const owner of [c.agent_id, c.opened_by]) {
          if (owner && ids.includes(owner) && !openMap.has(owner)) {
            openMap.set(owner, c.id);
          }
        }
      }
    }
    return ((agents ?? []) as any[]).map((a) => ({
      id: a.id as string,
      name: a.name as string,
      open_caisse_id: (openMap.get(a.id) ?? null) as string | null,
    }));
  });

export const listTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ caisse_id: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertTxAccess(context.supabase, context.userId);
    const admin = await isAdmin(context.supabase, context.userId);

    // Admin : voit tout. Sinon : les transactions créées par l'utilisateur
    // OU celles rattachées à une caisse qui lui appartient.
    let ownCaisseIds: string[] = [];
    if (!admin) {
      const { data: myCaisses, error: cErr } = await context.supabase
        .from("caisses")
        .select("id")
        .or(`agent_id.eq.${context.userId},opened_by.eq.${context.userId}`);
      if (cErr) throw new Error(cErr.message);
      ownCaisseIds = (myCaisses ?? []).map((c: any) => c.id);
    }

    // Addon « Cacher caisse » : un agent de vente ne voit que les transactions
    // de sa caisse actuellement ouverte (les journées passées sont masquées).
    let restrictToOpenCaisseId: string | null = null;
    if (!admin) {
      const roles = await getEffectiveRoles(context.supabase, context.userId);
      if (roles.includes("agent_vente")) {
        const { data: addon } = await (context.supabase as any)
          .from("addons_settings")
          .select("enabled")
          .eq("addon_key", "cacher_caisse")
          .maybeSingle();
        if (addon?.enabled) {
          const { data: openCaisse } = await (context.supabase as any)
            .from("caisses")
            .select("id")
            .eq("status", "open")
            .or(`agent_id.eq.${context.userId},opened_by.eq.${context.userId}`)
            .maybeSingle();
          if (!openCaisse) return [];
          restrictToOpenCaisseId = openCaisse.id as string;
        }
      }
    }

    let query = (context.supabase as any)
      .from("transactions")
      .select("*")
      .in("type", ["entree", "sortie"])
      .order("created_at", { ascending: false });
    if (restrictToOpenCaisseId) {
      query = query.eq("caisse_id", restrictToOpenCaisseId);
    } else if (!admin) {
      const filters = [`created_by.eq.${context.userId}`];
      if (ownCaisseIds.length) filters.push(`caisse_id.in.(${ownCaisseIds.join(",")})`);
      query = query.or(filters.join(","));
    }
    if (data.caisse_id) query = query.eq("caisse_id", data.caisse_id);

    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await query
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...((page ?? []) as any[]));
      if ((page ?? []).length < 1000) break;
    }
    // Uniquement les transactions saisies via le formulaire "Ajouter une
    // transaction" (is_manual). Les écritures automatiques (récupération,
    // règlement, avance commande...) sont exclues.
    const txs = (rows ?? []).filter(
      (t: any) => t.is_manual !== false && !isMirroredAdvanceTransaction(t),
    );


    // Récupère aussi l'agent propriétaire de la caisse (pour filtre admin/montage).
    const caisseIds = Array.from(new Set(txs.map((t: any) => t.caisse_id).filter(Boolean))) as string[];
    let caisseAgentMap = new Map<string, string | null>();
    let caisseStatusMap = new Map<string, string>();
    if (caisseIds.length > 0) {
      const cs: any[] = [];
      for (let i = 0; i < caisseIds.length; i += 200) {
        const { data: part, error: cErr } = await context.supabase
          .from("caisses")
          .select("id, agent_id, status")
          .in("id", caisseIds.slice(i, i + 200));
        if (cErr) throw new Error(cErr.message);
        cs.push(...((part ?? []) as any[]));
      }
      for (const c of cs) {
        caisseAgentMap.set(c.id, c.agent_id ?? null);
        caisseStatusMap.set(c.id, c.status ?? "");
      }
    }

    const personIds = new Set<string>();
    for (const t of txs as any[]) {
      if (t.created_by) personIds.add(t.created_by);
      const a = caisseAgentMap.get(t.caisse_id);
      if (a) personIds.add(a);
    }
    let usersById: Record<string, { name: string; email: string }> = {};
    if (personIds.size > 0) {
      const { data: people, error: pErr } = await context.supabase
        .from("personnel")
        .select("id, name, email")
        .in("id", Array.from(personIds));
      if (pErr) throw new Error(pErr.message);
      usersById = Object.fromEntries(
        (people ?? []).map((p: any) => [p.id, { name: p.name, email: p.email }]),
      );
    }
    return txs.map((t: any) => {
      const agentId = caisseAgentMap.get(t.caisse_id) ?? null;
      return {
        ...t,
        agent_id: agentId,
        agent_user: agentId ? (usersById[agentId] ?? null) : null,
        created_by_user: usersById[t.created_by] ?? null,
        caisse_status: caisseStatusMap.get(t.caisse_id) ?? null,
      };
    });
  });


export const createTransaction = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        type: z.enum(["entree", "sortie"]),
        amount: z.number().positive().max(99999999),
        description: z.string().trim().min(3).max(500),
        target_agent_id: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertTxAccess(context.supabase, context.userId);
    const admin = await isAdmin(context.supabase, context.userId);
    const roles = await getEffectiveRoles(context.supabase, context.userId);
    const isMontage = !admin && roles.includes("agent_montage");
    const canSelectAgent = admin || isMontage;

    let caisseId: string;
    if (data.target_agent_id) {
      if (!canSelectAgent) throw new Error("Non autorisé à sélectionner un agent");
      const { data: c, error: e } = await (context.supabase as any)
        .from("caisses")
        .select("id")
        .eq("status", "open")
        .or(`agent_id.eq.${data.target_agent_id},opened_by.eq.${data.target_agent_id}`)
        .maybeSingle();
      if (e) throw new Error(e.message);
      if (!c) throw new Error("Cet agent n'a pas de caisse ouverte");
      caisseId = c.id as string;
    } else {
      if (canSelectAgent) throw new Error("Veuillez sélectionner un agent");
      const open = await getOpenCaisse(context.supabase, context.userId, false);
      if (!open) throw new Error("Aucune caisse ouverte");
      caisseId = open.id;
    }

    const { data: created, error } = await (context.supabase as any)
      .from("transactions")
      .insert({
        caisse_id: caisseId,
        type: data.type,
        amount: data.amount,
        description: data.description ?? null,
        created_by: context.userId,
        is_manual: true,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const updateTransaction = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        type: z.enum(["entree", "sortie"]),
        amount: z.number().positive().max(99999999),
        description: z.string().trim().min(3).max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertTxAccess(context.supabase, context.userId);
    await assertCaisseOpenForTx(context.supabase, data.id);
    const { data: updated, error } = await context.supabase
      .from("transactions")
      .update({
        type: data.type,
        amount: data.amount,
        description: data.description ?? null,
      })
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });

export const deleteTransaction = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertTxAccess(context.supabase, context.userId);
    await assertCaisseOpenForTx(context.supabase, data.id);
    const { error } = await context.supabase
      .from("transactions")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
