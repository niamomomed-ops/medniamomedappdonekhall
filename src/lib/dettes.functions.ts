import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";

const ALLOWED_READ = ["admin", "agent_vente", "agent_montage"] as const;
const ALLOWED_WRITE = ["admin", "agent_vente"] as const;

async function assertRoles(
  supabase: any,
  userId: string,
  allowed: readonly string[],
  msg = "Forbidden",
) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.some((r: string) => allowed.includes(r))) throw new Error(msg);
}

/**
 * Architecture dette (Prompt 60) :
 *
 *  Dette brute(client) = Σ pour chaque commande livrée :
 *      max(0, montant − avance − Σ versements.amount WHERE commande_id = c.id)
 *
 *  Dette nette(client) = max(0, Dette brute − Σ client_versements.amount)
 *
 * - `versements` (avec commande_id) = paiements PRÉ-livraison, visibles
 *    uniquement dans la fiche commande.
 * - `client_versements` (client_id seul) = remboursements POST-livraison,
 *    visibles uniquement dans la fiche client.
 */

export type ClientVersement = {
  id: string;
  amount: number;
  created_at: string;
  note: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_by_role: string | null;
};

export type ClientDebtRow = {
  client_id: string;
  client_nom: string;
  telephone: string | null;
  whatsapp: string | null;
  agent_ids: string[];
  total_restes_livrees: number;
  total_versements: number;
  dette: number;
  /** Date de la dernière opération (commande ou versement) enregistrée dans le système. */
  last_activity_at: string;
};

export type ClientDebtCommande = {
  id: string;
  numero_commande: string | null;
  created_at: string;
  montant: number;
  avance: number;
  reste: number;
};

export type ClientDebtDetail = {
  client_id: string;
  total_restes_livrees: number;
  total_versements: number;
  dette: number;
  commandes_livrees: ClientDebtCommande[];
  versements: ClientVersement[];
};

export type VersementHistoryRow = {
  id: string;
  created_at: string;
  amount: number;
  note: string | null;
  client_id: string;
  client_nom: string;
  client_telephone: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_by_role: string | null;
  amount_before: number;
  amount_after: number;
};

/**
 * PostgREST renvoie au maximum 1000 lignes par requête. Pour l'admin (qui voit
 * les commandes/versements de TOUS les agents), cette limite tronquait
 * silencieusement les données et faussait les totaux. On pagine donc.
 */
const PAGE = 1000;
async function fetchAllRows(build: () => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
        const { data, error } = await build().order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const chunk = data ?? [];
    out.push(...chunk);
    if (chunk.length < PAGE) break;
  }
  return out;
}

/** Somme des versements par commande, en gérant >1000 ids et >1000 lignes. */
async function sumVersementsByCommande(sb: any, ids: string[]) {
  const map: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const slice = ids.slice(i, i + 200);
    const rows = await fetchAllRows(() =>
      sb.from("versements").select("commande_id, amount").in("commande_id", slice),
    );
    for (const v of rows) {
      map[v.commande_id] = (map[v.commande_id] ?? 0) + Number(v.amount);
    }
  }
  return map;
}

async function resolveAgents(sb: any, userIds: string[]) {
  const map: Record<string, { name: string; role: string }> = {};
  if (userIds.length === 0) return map;
  const pers: any[] = [];
  for (let i = 0; i < userIds.length; i += 200) {
    const slice = userIds.slice(i, i + 200);
    pers.push(
      ...(await fetchAllRows(() =>
        sb.from("personnel").select("id, name, role").in("id", slice),
      )),
    );
  }
  for (const p of pers) map[p.id] = { name: p.name, role: p.role };
  return map;
}

/** Calcule la dette brute (restes commandes livrées) d'un client. */
async function computeBrutDebt(sb: any, clientId: string, ownerId?: string | null) {
  let q = sb
    .from("commandes")
    .select("id, numero_commande, created_at, montant, avance, created_by")
    .eq("client_id", clientId)
    .eq("status", "livree")
    .order("created_at", { ascending: false });
  if (ownerId) q = q.eq("created_by", ownerId);
  const list = await fetchAllRows(() => q);
  const ids = list.map((c) => c.id);
  const versByCmd = await sumVersementsByCommande(sb, ids);

  const commandes: ClientDebtCommande[] = list
    .map((c) => {
      const reste = Math.max(
        0,
        Number(c.montant) - Number(c.avance) - (versByCmd[c.id] ?? 0),
      );
      return {
        id: c.id,
        numero_commande: c.numero_commande,
        created_at: c.created_at,
        montant: Number(c.montant),
        avance: Number(c.avance),
        reste,
      };
    })
    .filter((c) => c.reste > 0);

  const total = commandes.reduce((s, c) => s + c.reste, 0);
  return { commandes, total };
}


/** Dette globale détaillée pour un client. */
export const getClientDebt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ client_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<ClientDebtDetail> => {
    await assertRoles(context.supabase, context.userId, ALLOWED_READ);
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);
    const ownerFilter = isAdmin ? null : context.userId;

    const { commandes: commandes_livrees, total: total_restes_livrees } =
      await computeBrutDebt(sb, data.client_id, ownerFilter);

    let vq = sb
      .from("client_versements")
      .select("id, amount, created_at, note, created_by")
      .eq("client_id", data.client_id)
      .order("created_at", { ascending: false });
    if (!isAdmin) vq = vq.eq("created_by", context.userId);
    const { data: vs, error: vErr } = await vq;
    if (vErr) throw new Error(vErr.message);

    const userIds = Array.from(
      new Set((vs ?? []).map((v: any) => v.created_by).filter(Boolean)),
    ) as string[];
    const agents = await resolveAgents(sb, userIds);

    const versements: ClientVersement[] = (vs ?? []).map((v: any) => ({
      id: v.id,
      amount: Number(v.amount),
      created_at: v.created_at,
      note: v.note,
      created_by: v.created_by,
      created_by_name: v.created_by ? agents[v.created_by]?.name ?? null : null,
      created_by_role: v.created_by ? agents[v.created_by]?.role ?? null : null,
    }));

    const total_versements = versements.reduce((s, v) => s + v.amount, 0);
    const dette = Math.max(0, total_restes_livrees - total_versements);

    return {
      client_id: data.client_id,
      total_restes_livrees,
      total_versements,
      dette,
      commandes_livrees,
      versements,
    };
  });


/** Liste de tous les clients avec leur dette globale (dette > 0). */
export const listAllClientsDebt = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ClientDebtRow[]> => {
    await assertRoles(context.supabase, context.userId, ALLOWED_READ);
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);

    let cq = sb
      .from("commandes")
      .select("id, client_id, created_by, created_at, montant, avance, clients(nom_complet)")
      .eq("status", "livree");
    if (!isAdmin) cq = cq.eq("created_by", context.userId);
    const cmdList = await fetchAllRows(() => cq);
    const cmdIds = cmdList.map((c) => c.id);
    const versByCmd = await sumVersementsByCommande(sb, cmdIds);

    const restesByClient: Record<string, number> = {};
    const nomByClient: Record<string, string> = {};
    const telByClient: Record<string, string | null> = {};
    const waByClient: Record<string, string | null> = {};
    const agentsByClient: Record<string, Set<string>> = {};
    const lastActivityByClient: Record<string, string> = {};
    const bumpActivity = (clientId: string, at: string | null | undefined) => {
      if (!at) return;
      const prev = lastActivityByClient[clientId];
      if (!prev || +new Date(at) > +new Date(prev))
        lastActivityByClient[clientId] = at;
    };
    for (const c of cmdList) {
      bumpActivity(c.client_id, c.created_at);
      const reste = Math.max(
        0,
        Number(c.montant) - Number(c.avance) - (versByCmd[c.id] ?? 0),
      );
      if (reste > 0) {
        restesByClient[c.client_id] =
          (restesByClient[c.client_id] ?? 0) + reste;
        nomByClient[c.client_id] = c.clients?.nom_complet ?? "—";
        if (c.created_by) {
          if (!agentsByClient[c.client_id])
            agentsByClient[c.client_id] = new Set();
          agentsByClient[c.client_id].add(c.created_by);
        }
      }
    }

    let cvq = sb.from("client_versements").select("client_id, amount, created_at");
    if (!isAdmin) cvq = cvq.eq("created_by", context.userId);
    const cvs = await fetchAllRows(() => cvq);

    const versByClient: Record<string, number> = {};
    for (const v of cvs) {
      versByClient[v.client_id] =
        (versByClient[v.client_id] ?? 0) + Number(v.amount);
      bumpActivity(v.client_id, v.created_at);
    }

    // Fetch telephone (and any missing names) for all clients with restes > 0.
    const clientIds = Object.keys(restesByClient);
    if (clientIds.length > 0) {
      const cs: any[] = [];
      for (let i = 0; i < clientIds.length; i += 200) {
        const slice = clientIds.slice(i, i + 200);
        cs.push(
          ...(await fetchAllRows(() =>
            sb
              .from("clients")
              .select("id, nom_complet, telephone, whatsapp")
              .in("id", slice),
          )),
        );
      }
      for (const c of cs) {
        if (!nomByClient[c.id]) nomByClient[c.id] = c.nom_complet;
        telByClient[c.id] = c.telephone ?? null;
        waByClient[c.id] = c.whatsapp ?? null;
      }
    }

    const rows: ClientDebtRow[] = [];
    for (const client_id of Object.keys(restesByClient)) {
      const total_restes_livrees = restesByClient[client_id] ?? 0;
      const total_versements = versByClient[client_id] ?? 0;
      const dette = Math.max(0, total_restes_livrees - total_versements);
      if (dette > 0) {
        rows.push({
          client_id,
          client_nom: nomByClient[client_id] ?? "—",
          telephone: telByClient[client_id] ?? null,
          whatsapp: waByClient[client_id] ?? null,
          agent_ids: Array.from(agentsByClient[client_id] ?? []),
          total_restes_livrees,
          total_versements,
          dette,
          last_activity_at: lastActivityByClient[client_id] ?? "",
        });
      }
    }
    // Tri par date d'enregistrement de la dernière opération (plus récente en premier).
    rows.sort((a, b) => +new Date(b.last_activity_at) - +new Date(a.last_activity_at));
    return rows;
  });

/** Nombre de clients ayant une dette > 0. Respecte les RLS (agent_vente ne voit que ses clients). */
export const getDettesClientsCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<number> => {
    await assertRoles(context.supabase, context.userId, ALLOWED_READ);
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);

    let cq = sb
      .from("commandes")
      .select("id, client_id, montant, avance")
      .eq("status", "livree");
    if (!isAdmin) cq = cq.eq("created_by", context.userId);
    const list = await fetchAllRows(() => cq);
    const ids = list.map((c) => c.id);
    const versByCmd = await sumVersementsByCommande(sb, ids);

    const restes: Record<string, number> = {};
    for (const c of list) {
      const r = Math.max(
        0,
        Number(c.montant) - Number(c.avance) - (versByCmd[c.id] ?? 0),
      );
      if (r > 0) restes[c.client_id] = (restes[c.client_id] ?? 0) + r;
    }

    const clientIds = Object.keys(restes);
    if (clientIds.length === 0) return 0;

    let cvq = sb.from("client_versements").select("client_id, amount");
    if (!isAdmin) cvq = cvq.eq("created_by", context.userId);
    const cvs = await fetchAllRows(() => cvq);
    const vers: Record<string, number> = {};
    for (const v of cvs) {
      vers[v.client_id] = (vers[v.client_id] ?? 0) + Number(v.amount);
    }


    let count = 0;
    for (const cid of clientIds) {
      const d = Math.max(0, restes[cid] - (vers[cid] ?? 0));
      if (d > 0) count += 1;
    }
    return count;
  });

/** Map { client_id: dette nette } pour les listings. */
export const listClientDebtsMap = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, number>> => {
    await assertRoles(context.supabase, context.userId, ALLOWED_READ);
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);

    let cq = sb
      .from("commandes")
      .select("id, client_id, montant, avance")
      .eq("status", "livree");
    if (!isAdmin) cq = cq.eq("created_by", context.userId);
    const cmdList = await fetchAllRows(() => cq);
    const cmdIds = cmdList.map((c) => c.id);
    const versByCmd = await sumVersementsByCommande(sb, cmdIds);

    const restes: Record<string, number> = {};
    for (const c of cmdList) {
      const r = Math.max(
        0,
        Number(c.montant) - Number(c.avance) - (versByCmd[c.id] ?? 0),
      );
      if (r > 0) restes[c.client_id] = (restes[c.client_id] ?? 0) + r;
    }

    let cvq = sb.from("client_versements").select("client_id, amount");
    if (!isAdmin) cvq = cvq.eq("created_by", context.userId);
    const cvs = await fetchAllRows(() => cvq);
    const vers: Record<string, number> = {};
    for (const v of cvs) {
      vers[v.client_id] = (vers[v.client_id] ?? 0) + Number(v.amount);
    }


    const out: Record<string, number> = {};
    for (const client_id of Object.keys(restes)) {
      const d = Math.max(0, restes[client_id] - (vers[client_id] ?? 0));
      if (d > 0) out[client_id] = d;
    }
    return out;
  });

/** Enregistre un remboursement de dette global pour un client. */
export const createClientVersement = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        client_id: z.string().uuid(),
        amount: z.number().positive().max(99999999),
        note: z.string().trim().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      ALLOWED_WRITE,
      "Forbidden: versements réservés à admin et agent_vente",
    );
    const sb = context.supabase as any;

    const { data: openCaisse, error: cErr } = await sb
      .from("caisses")
      .select("id")
      .eq("status", "open")
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!openCaisse) throw new Error("Aucune caisse ouverte");

    const { data: client, error: clErr } = await sb
      .from("clients")
      .select("id, nom_complet")
      .eq("id", data.client_id)
      .maybeSingle();
    if (clErr) throw new Error(clErr.message);
    if (!client) throw new Error("Client introuvable");

    // Recalcule dette actuelle (brute - remboursements) scopée à l'agent (admin = tout).
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);
    const ownerFilter = isAdmin ? null : context.userId;
    const { total: detteBrute } = await computeBrutDebt(sb, data.client_id, ownerFilter);
    let vq = sb
      .from("client_versements")
      .select("amount")
      .eq("client_id", data.client_id);
    if (!isAdmin) vq = vq.eq("created_by", context.userId);
    const { data: vs } = await vq;
    const totalVers = (vs ?? []).reduce(
      (s: number, v: any) => s + Number(v.amount),
      0,
    );
    const detteActuelle = Math.max(0, detteBrute - totalVers);

    if (detteActuelle <= 0) throw new Error("Ce client n'a aucune dette");
    if (data.amount > detteActuelle + 0.001)
      throw new Error(
        `Le versement (${data.amount}) dépasse la dette (${detteActuelle.toFixed(2)})`,
      );

    const { data: vCreated, error: insErr } = await sb
      .from("client_versements")
      .insert({
        client_id: data.client_id,
        caisse_id: openCaisse.id,
        amount: data.amount,
        note: data.note ?? null,
        created_by: context.userId,
      })
      .select()
      .single();
    if (insErr) throw new Error(insErr.message);

    await sb.from("transactions").insert({
      caisse_id: openCaisse.id,
      type: "entree",
      amount: data.amount,
      description: `Remboursement dette client ${client.nom_complet}`,
      created_by: context.userId,
      is_manual: false,
    });

    return vCreated;
  });

/**
 * Historique complet des versements de dettes (client_versements).
 * Retourne pour chaque versement : client, agent, montant, note,
 * ainsi que `amount_before` et `amount_after` calculés en cumulant
 * les versements du client dans l'ordre chronologique à partir de
 * la dette brute actuelle (somme des restes des commandes livrées).
 */
export const listAllClientVersements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VersementHistoryRow[]> => {
    await assertRoles(context.supabase, context.userId, ALLOWED_READ);
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);

    // Un agent de vente ne voit QUE les versements qu'il a lui-même
    // enregistrés. L'admin voit tout l'historique.
    let q = sb
      .from("client_versements")
      .select("id, client_id, amount, note, created_at, created_by")
      .order("created_at", { ascending: true });
    if (!isAdmin) q = q.eq("created_by", context.userId);
    const list = await fetchAllRows(() => q);
    if (list.length === 0) return [];

    const clientIds = Array.from(new Set(list.map((v) => v.client_id)));
    const userIds = Array.from(
      new Set(list.map((v) => v.created_by).filter(Boolean)),
    ) as string[];

    // Base = dette brute actuelle par client (somme restes des commandes livrées)
    const cmdList: any[] = [];
    for (let i = 0; i < clientIds.length; i += 200) {
      const slice = clientIds.slice(i, i + 200);
      cmdList.push(
        ...(await fetchAllRows(() =>
          sb
            .from("commandes")
            .select("id, client_id, montant, avance")
            .eq("status", "livree")
            .in("client_id", slice),
        )),
      );
    }
    const cmdIds = cmdList.map((c) => c.id);
    const versByCmd = await sumVersementsByCommande(sb, cmdIds);
    const baseByClient: Record<string, number> = {};
    for (const c of cmdList) {
      const r = Math.max(
        0,
        Number(c.montant) - Number(c.avance) - (versByCmd[c.id] ?? 0),
      );
      baseByClient[c.client_id] = (baseByClient[c.client_id] ?? 0) + r;
    }

    const cs: any[] = [];
    for (let i = 0; i < clientIds.length; i += 200) {
      const slice = clientIds.slice(i, i + 200);
      cs.push(
        ...(await fetchAllRows(() =>
          sb.from("clients").select("id, nom_complet, telephone").in("id", slice),
        )),
      );
    }
    const clientMap: Record<string, { nom: string; tel: string | null }> = {};
    for (const c of cs)
      clientMap[c.id] = { nom: c.nom_complet, tel: c.telephone ?? null };

    const agents = await resolveAgents(sb, userIds);

    // Cumul par client pour amount_before / amount_after
    const cumByClient: Record<string, number> = {};
    const rows: VersementHistoryRow[] = list.map((v) => {
      const base = baseByClient[v.client_id] ?? 0;
      const before = Math.max(0, base - (cumByClient[v.client_id] ?? 0));
      const amount = Number(v.amount);
      cumByClient[v.client_id] = (cumByClient[v.client_id] ?? 0) + amount;
      const after = Math.max(0, before - amount);
      const info = clientMap[v.client_id];
      return {
        id: v.id,
        created_at: v.created_at,
        amount,
        note: v.note,
        client_id: v.client_id,
        client_nom: info?.nom ?? "—",
        client_telephone: info?.tel ?? null,
        created_by: v.created_by,
        created_by_name: v.created_by ? agents[v.created_by]?.name ?? null : null,
        created_by_role: v.created_by ? agents[v.created_by]?.role ?? null : null,
        amount_before: before,
        amount_after: after,
      };
    });

    // Retourne du plus récent au plus ancien
    rows.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    return rows;
  });
