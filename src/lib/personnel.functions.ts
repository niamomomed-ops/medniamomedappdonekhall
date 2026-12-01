import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

const ROLES = ["admin", "agent_vente", "agent_montage", "imprimeur"] as const;

const phoneSchema = z
  .union([
    z.string().trim().regex(/^[0-9+\s().-]{6,20}$/u, "Format de téléphone invalide"),
    z.literal(""),
    z.null(),
    z.undefined(),
  ])
  .optional()
  .transform((v) => (v && String(v).trim() ? String(v).trim() : null));

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin role required");
}

function getPersonnelAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.APP_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Les mutations de gestion du personnel nécessitent une configuration serveur Lovable Cloud complète.",
    );
  }

  return supabaseAdmin;
}

export const listPersonnel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);

    const { data: personnel, error: pErr } = await context.supabase
      .from("personnel")
      .select("*")
      .order("created_at", { ascending: false });
    if (pErr) throw new Error(pErr.message);

    return personnel ?? [];
  });

const usernameSchema = z
  .union([z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9._-]{3,32}$/u, "Username invalide"), z.literal(""), z.null(), z.undefined()])
  .optional()
  .transform((v) => (v && String(v).trim() ? String(v).trim().toLowerCase() : null));

export const createPersonnel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        name: z.string().trim().min(1).max(100),
        email: z.string().trim().email().max(255),
        username: usernameSchema,
        password: z.string().min(6).max(72),
        role: z.enum(ROLES),
        telephone: phoneSchema,
        whatsapp: phoneSchema,
        source_agent_id: z.string().uuid().optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const adminClient = getPersonnelAdminClient();

    if (data.role === "imprimeur" && !data.source_agent_id) {
      throw new Error("Un imprimeur doit être rattaché à un agent de vente source.");
    }

    const { data: created, error: createErr } =
      await adminClient.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        user_metadata: { name: data.name },
      });
    if (createErr || !created.user) {
      throw new Error(createErr?.message ?? "Failed to create user");
    }
    const newId = created.user.id;

    const { error: roleErr } = await adminClient
      .from("user_roles")
      .insert({ user_id: newId, role: data.role });
    if (roleErr) {
      await adminClient.auth.admin.deleteUser(newId);
      throw new Error(roleErr.message);
    }

    const { error: persErr } = await adminClient.from("personnel").insert({
      id: newId,
      name: data.name,
      email: data.email,
      username: data.username,
      role: data.role,
      status: "active",
      telephone: data.telephone,
      whatsapp: data.whatsapp,
      source_agent_id: data.role === "imprimeur" ? data.source_agent_id : null,
    } as any);
    if (persErr) {
      await adminClient.auth.admin.deleteUser(newId);
      throw new Error(persErr.message);
    }

    return { id: newId };
  });

export const updatePersonnel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        name: z.string().trim().min(1).max(100),
        email: z.string().trim().email().max(255).optional(),
        username: usernameSchema,
        password: z
          .string()
          .min(6)
          .max(72)
          .optional()
          .or(z.literal("").transform(() => undefined)),
        role: z.enum(ROLES),
        telephone: phoneSchema,
        whatsapp: phoneSchema,
        source_agent_id: z.string().uuid().optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);

    if (data.role === "imprimeur" && !data.source_agent_id) {
      throw new Error("Un imprimeur doit être rattaché à un agent de vente source.");
    }

    const personnelUpdate: Record<string, unknown> = {
      name: data.name,
      role: data.role,
      telephone: data.telephone,
      whatsapp: data.whatsapp,
      username: data.username,
      source_agent_id: data.role === "imprimeur" ? data.source_agent_id ?? null : null,
    };
    if (data.email) personnelUpdate.email = data.email;

    // Use context.supabase (admin user via RLS) for table updates — no service role needed.
    const sb = context.supabase as any;

    const { error: pErr } = await sb
      .from("personnel")
      .update(personnelUpdate)
      .eq("id", data.id);
    if (pErr) throw new Error(pErr.message);

    // Replace role in user_roles
    const { error: delErr } = await sb
      .from("user_roles")
      .delete()
      .eq("user_id", data.id);
    if (delErr) throw new Error(delErr.message);

    const { error: insErr } = await sb
      .from("user_roles")
      .insert({ user_id: data.id, role: data.role });
    if (insErr) throw new Error(insErr.message);

    // Only call Auth Admin API if email or password actually changed (needs service role).
    const needsAuthUpdate = Boolean(data.email || data.password);
    if (needsAuthUpdate) {
      const adminClient = getPersonnelAdminClient();
      const authUpdate: Record<string, unknown> = {
        user_metadata: { name: data.name },
      };
      if (data.email) authUpdate.email = data.email;
      if (data.password) authUpdate.password = data.password;

      const { error: authErr } = await adminClient.auth.admin.updateUserById(
        data.id,
        authUpdate as Parameters<typeof adminClient.auth.admin.updateUserById>[1],
      );
      if (authErr) throw new Error(authErr.message);
    }

    return { ok: true };
  });

export const setPersonnelStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["active", "suspended"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const adminClient = getPersonnelAdminClient();

    if (data.id === context.userId && data.status === "suspended") {
      throw new Error("Vous ne pouvez pas suspendre votre propre compte");
    }

    const { error: pErr } = await adminClient
      .from("personnel")
      .update({ status: data.status })
      .eq("id", data.id);
    if (pErr) throw new Error(pErr.message);

    const { error: authErr } = await adminClient.auth.admin.updateUserById(
      data.id,
      { ban_duration: data.status === "suspended" ? "876000h" : "none" } as Parameters<
        typeof adminClient.auth.admin.updateUserById
      >[1],
    );
    if (authErr) throw new Error(authErr.message);

    return { ok: true };
  });

export const getMyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("personnel")
      .select("status")
      .eq("id", context.userId)
      .maybeSingle();
    return { status: (data?.status as "active" | "suspended" | undefined) ?? null };
  });

export type MontageAgent = {
  id: string;
  name: string;
  whatsapp: string;
};

export const listMontageAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("personnel")
      .select("id, name, telephone, whatsapp, status, role")
      .eq("role", "agent_montage")
      .eq("status", "active");
    if (error) throw new Error(error.message);
    const agents: MontageAgent[] = (data ?? [])
      .map((p: any) => {
        const wa = (p.whatsapp && String(p.whatsapp).trim()) ||
          (p.telephone && String(p.telephone).trim()) || "";
        return { id: p.id as string, name: p.name as string, whatsapp: wa };
      })
      .filter((a) => a.whatsapp.length > 0);
    return agents;
  });
export const listSalesAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleRows } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    if (!roles.includes("admin")) throw new Error("Forbidden");
    const { data, error } = await context.supabase
      .from("personnel")
      .select("id, name")
      .eq("role", "agent_vente")
      .eq("status", "active")
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((p: any) => ({ id: p.id as string, name: p.name as string }));
  });
// ---------- P71 — Activité par agent ----------

export const getActiveCommandesCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("commandes")
      .select("created_by, status")
      .neq("status", "livree")
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    const counts: Record<string, number> = {};
    for (const r of (data ?? []) as Array<{ created_by: string | null }>) {
      if (!r.created_by) continue;
      counts[r.created_by] = (counts[r.created_by] ?? 0) + 1;
    }
    return counts;
  });

export type PersonnelActivity = {
  personnel: {
    id: string;
    name: string;
    email: string;
    role: string;
    status: string;
    telephone: string | null;
    whatsapp: string | null;
    created_at: string;
  } | null;
  totalCommandes: number;
  livreesCommandes: number;
  totalMutuelles: number;
  caissesOpenedCount: number;
  caissesClosedCount: number;
  totalCA: number;
  thisMonthCount: number;
  lastMonthCount: number;
  variationPct: number | null;
};

export const getPersonnelActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ agentId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<PersonnelActivity> => {
    await assertAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;

    const { data: personnel } = await sb
      .from("personnel")
      .select("id, name, email, role, status, telephone, whatsapp, created_at")
      .eq("id", data.agentId)
      .maybeSingle();

    const { data: commandes } = await sb
      .from("commandes")
      .select("id, status, montant, created_at")
      .eq("created_by", data.agentId)
      .is("deleted_at", null);

    const { data: mutuelles } = await sb
      .from("demandes_mutuelles")
      .select("id, created_at")
      .eq("created_by", data.agentId);

    const { data: caisses } = await sb
      .from("caisses")
      .select("id, status")
      .eq("agent_id", data.agentId);

    const cmds = (commandes ?? []) as Array<{
      status: string;
      montant: number | string | null;
      created_at: string;
    }>;
    const totalCommandes = cmds.length;
    const livreesCommandes = cmds.filter((c) => c.status === "livree").length;
    const totalCA = cmds.reduce((acc, c) => acc + Number(c.montant ?? 0), 0);

    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const thisMonthCount = cmds.filter(
      (c) => new Date(c.created_at) >= thisMonthStart,
    ).length;
    const lastMonthCount = cmds.filter((c) => {
      const d = new Date(c.created_at);
      return d >= lastMonthStart && d < thisMonthStart;
    }).length;
    const variationPct =
      lastMonthCount === 0
        ? thisMonthCount > 0
          ? 100
          : null
        : Math.round(((thisMonthCount - lastMonthCount) / lastMonthCount) * 100);

    const caissesArr = (caisses ?? []) as Array<{ status: string }>;
    const caissesOpenedCount = caissesArr.filter((c) => c.status === "open").length;
    const caissesClosedCount = caissesArr.filter((c) => c.status === "closed").length;

    return {
      personnel: personnel ?? null,
      totalCommandes,
      livreesCommandes,
      totalMutuelles: (mutuelles ?? []).length,
      caissesOpenedCount,
      caissesClosedCount,
      totalCA,
      thisMonthCount,
      lastMonthCount,
      variationPct,
    };
  });

export const getAgentsOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;

    const { data: personnel, error: pErr } = await sb
      .from("personnel")
      .select("id, name, role, status")
      .order("name", { ascending: true });
    if (pErr) throw new Error(pErr.message);

    const { data: commandes, error: cErr } = await sb
      .from("commandes")
      .select("id, created_by, status, caisse_id, avance, montant")
      .is("deleted_at", null);
    if (cErr) throw new Error(cErr.message);

    // Recalcul du reste comme la liste des commandes : max(0, montant − avance − Σversements).
    const cmdIds = (commandes ?? []).map((c: any) => c.id);
    const versementsMap: Record<string, number> = {};
    const CHUNK = 150;
    for (let i = 0; i < cmdIds.length; i += CHUNK) {
      const { data: vs, error: vErr } = await sb
        .from("versements")
        .select("commande_id, amount")
        .in("commande_id", cmdIds.slice(i, i + CHUNK));
      if (vErr) throw new Error(vErr.message);
      for (const v of (vs ?? []) as any[]) {
        if (!v.commande_id) continue;
        versementsMap[v.commande_id] = (versementsMap[v.commande_id] ?? 0) + Number(v.amount ?? 0);
      }
    }



    const { data: mutuelles, error: mErr } = await sb
      .from("demandes_mutuelles")
      .select("created_by");
    if (mErr) throw new Error(mErr.message);

    const { data: caisses, error: caErr } = await sb
      .from("caisses")
      .select("id, agent_id, opened_by");
    if (caErr) throw new Error(caErr.message);

    const { data: transactions, error: tErr } = await sb
      .from("transactions")
      .select("caisse_id, type, amount")
      .eq("is_manual", true);
    if (tErr) throw new Error(tErr.message);

    const { data: clientVersements, error: cvErr } = await sb
      .from("client_versements")
      .select("created_by, amount");
    if (cvErr) throw new Error(cvErr.message);

    const remboursementsByAgent: Record<string, number> = {};
    for (const v of (clientVersements ?? []) as any[]) {
      if (!v.created_by) continue;
      remboursementsByAgent[v.created_by] =
        (remboursementsByAgent[v.created_by] ?? 0) + Number(v.amount ?? 0);
    }

    const pList = (personnel ?? []) as any[];
    const cList = (commandes ?? []) as any[];
    const mList = (mutuelles ?? []) as any[];
    const caList = (caisses ?? []) as any[];
    const tList = (transactions ?? []) as any[];

    // Formule CA agent (accord utilisateur) :
    //   CA = Net commandes (Σ montant − Σ reste, hors supprimées)
    //      + Net transactions manuelles des caisses possédées (Σ entrées − Σ sorties)
    // Les versements de commandes sont déjà reflétés dans "reste payé", et les
    // écritures miroirs d'avance sont exclues via is_manual = true.

    // caisse_id -> agent propriétaire (agent_id sinon opened_by)
    const caisseOwner: Record<string, string | null> = {};
    for (const c of caList) caisseOwner[c.id] = (c.agent_id ?? c.opened_by) ?? null;

    // Net transactions par agent
    const netTxByAgent: Record<string, number> = {};
    for (const t of tList) {
      const owner = t.caisse_id ? caisseOwner[t.caisse_id] : null;
      if (!owner) continue;
      const amt = Number(t.amount ?? 0);
      const delta = t.type === "entree" ? amt : t.type === "sortie" ? -amt : 0;
      netTxByAgent[owner] = (netTxByAgent[owner] ?? 0) + delta;
    }

    const result = pList
      .filter((p) => p.role === "agent_vente")
      .map((p) => {
        const agentCmds = cList.filter((c) => c.created_by === p.id);
        const agentMut = mList.filter((m) => m.created_by === p.id);
        const agentCais = caList.filter(
          (c) => c.agent_id === p.id || c.opened_by === p.id,
        );

        const totalMontants = agentCmds.reduce(
          (acc, c) => acc + Number(c.montant ?? 0),
          0,
        );
        const totalRestes = agentCmds.reduce((acc, c) => {
          const montant = Number(c.montant ?? 0);
          const avance = Number(c.avance ?? 0);
          const reste = Math.max(0, montant - avance - (versementsMap[c.id] ?? 0));
          return acc + reste;
        }, 0);
        const netCommandes = totalMontants - totalRestes;

        const netTransactions = netTxByAgent[p.id] ?? 0;
        const totalRemboursements = remboursementsByAgent[p.id] ?? 0;
        const ca_total = netCommandes + netTransactions + totalRemboursements;

        return {
          agent_id: p.id,
          agent_nom: p.name,
          role: p.role,
          nb_commandes: agentCmds.length,
          commandes_en_cours: agentCmds.filter((c) => c.status !== "livree").length,
          commandes_livrees: agentCmds.filter((c) => c.status === "livree").length,
          ca_total,
          net_commandes: netCommandes,
          net_transactions: netTransactions,
          total_remboursements: totalRemboursements,
          nb_mutuelles: agentMut.length,
          nb_caisses: agentCais.length,
        };
      });


    // Only include agents who have at least some activity
    return result.filter(
      (r) =>
        r.nb_commandes > 0 ||
        r.nb_mutuelles > 0 ||
        r.nb_caisses > 0,
    );
  });




