import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { isValidPhone } from "@/lib/phone";

const ALLOWED_ROLES = ["admin", "agent_vente"] as const;

async function assertClientsAccess(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.some((r: string) => (ALLOWED_ROLES as readonly string[]).includes(r))) {
    throw new Error("Forbidden: clients reserved to admin and agent_vente");
  }
}

const clientInput = z.object({
  nom_complet: z.string().trim().min(1).max(150),
  civilite: z.enum(["M.", "Mme", "Mlle", "Enf."]).optional().nullable(),
  nom: z.string().trim().max(100).optional().nullable(),
  prenom: z.string().trim().max(100).optional().nullable(),
  date_naissance: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")
    .optional()
    .nullable()
    .or(z.literal("")),
  email: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Email invalide")
    .or(z.literal("")),
  telephone: z
    .string()
    .trim()
    .max(50)
    .optional()
    .nullable()
    .transform((v) => (v ?? "").trim())
    .or(z.literal("")),
  adresse: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  cin: z.string().trim().max(50).optional().nullable(),
  mutuelle: z
    .enum(["AMO", "CNSS", "FAR", "CNOPS", "SANLAM", "Autre"])
    .optional()
    .nullable(),
  mutuelle_autre: z.string().trim().max(150).optional().nullable(),
  whatsapp: z
    .string()
    .trim()
    .max(50)
    .optional()
    .nullable()
    .or(z.literal("")),
  ep_od: z.number().min(0).max(100).optional().nullable(),
  ep_og: z.number().min(0).max(100).optional().nullable(),
});

const createClientInput = clientInput.extend({
  tel_indispo: z.boolean().optional(),
    assigned_agent_id: z.string().uuid().nullable().optional(),
  telephone: z
    .string()
    .trim()
    .transform((v) => (v ?? "").trim())
    .or(z.literal("")),
}).superRefine((d, ctx) => {
  if (d.whatsapp && !isValidPhone(d.whatsapp)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["whatsapp"], message: "Numéro WhatsApp invalide" });
  }
  if (d.tel_indispo) return;
  if (!d.telephone) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["telephone"], message: "Le numéro de téléphone est obligatoire" });
  } else if (!isValidPhone(d.telephone)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["telephone"], message: "Numéro de téléphone invalide" });
  }
});

function parseClientInput<T extends z.ZodTypeAny>(schema: T, input: unknown) {
  const res = schema.safeParse(input);
  if (!res.success) {
    const first = res.error.issues[0];
    const field = first?.path?.join(".") || "champ";
    const msg = first?.message || "Valeur invalide";
    throw new Error(`${field}: ${msg}`);
  }
  return res.data as z.infer<T>;
}

function emptyToNull<T>(v: T | "" | null | undefined): T | null {
  if (v === "" || v == null) return null;
  return v as T;
}

function normalizeClientPayload(d: any) {
  return {
    ...d,
    date_naissance: emptyToNull(d.date_naissance),
    telephone: (d.telephone ?? "").toString(),
    email: emptyToNull(d.email),
    adresse: emptyToNull(d.adresse),
    cin: emptyToNull(d.cin),
    civilite: emptyToNull(d.civilite),
    nom: emptyToNull(d.nom),
    prenom: emptyToNull(d.prenom),
    mutuelle: emptyToNull(d.mutuelle),
    mutuelle_autre: emptyToNull(d.mutuelle_autre),
    whatsapp: emptyToNull(d.whatsapp),
    ep_od: d.ep_od === "" || d.ep_od === undefined ? null : d.ep_od,
    ep_og: d.ep_og === "" || d.ep_og === undefined ? null : d.ep_og,
  };
}

export const listClients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertClientsAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await sb
        .from("clients")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...((page ?? []) as any[]));
      if ((page ?? []).length < 1000) break;
    }
    const ids = Array.from(new Set(rows.map((r) => r.created_by).filter(Boolean)));
    let names: Record<string, string> = {};
    if (ids.length > 0) {
      const { data: pers } = await sb
        .from("personnel")
        .select("id, name")
        .in("id", ids);
      for (const p of (pers ?? []) as any[]) names[p.id] = p.name;
    }
    // Flags de dépendances utilisés côté UI pour désactiver le bouton "Supprimer"
    // (les corrections seules NE sont PAS une dépendance — elles cascadent).
    const clientIds = rows.map((r) => r.id);
    const hasCmd: Record<string, boolean> = {};
    const hasMut: Record<string, boolean> = {};
    if (clientIds.length > 0) {
      const readClientIds = async (table: string): Promise<any[]> => {
        const out: any[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb
            .from(table)
            .select("client_id")
            .order("id", { ascending: true })
            .range(from, from + 999);
          if (error) throw new Error(error.message);
          out.push(...((data ?? []) as any[]));
          if ((data ?? []).length < 1000) break;
        }
        return out;
      };
      const [cmds, muts] = await Promise.all([
        readClientIds("commandes"),
        readClientIds("demandes_mutuelles"),
      ]);
      for (const c of cmds) if (c.client_id) hasCmd[c.client_id] = true;
      for (const m of muts) if (m.client_id) hasMut[m.client_id] = true;
    }
    return rows.map((r) => ({
      ...r,
      created_by_name: r.created_by ? names[r.created_by] ?? null : null,
      has_commandes: !!hasCmd[r.id],
      has_mutuelles: !!hasMut[r.id],
    }));
  });

/**
 * Liste TOUS les clients (bypass RLS) pour l'écran "Nouvelle demande mutuelle".
 * L'agent de vente ne peut sélectionner que les siens (verrouillé côté UI),
 * mais voit la liste complète en grisé pour les autres.
 */
 async function readAllClientsForMutuelle(client: any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from("clients")
      .select("id, nom_complet, civilite, telephone, mutuelle, mutuelle_autre, created_by, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as any[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
export const listClientsForMutuelle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertClientsAccess(context.supabase, context.userId);
    // Tente d'abord un bypass RLS via service role (pour permettre à un
    // agent de voir tous les clients, grisés pour ceux d'un autre agent).
    // Fallback : si SUPABASE_SERVICE_ROLE_KEY absent ou l'appel échoue,
    // on retombe sur le client authentifié (RLS = clients propres de
    // l'utilisateur), afin d'éviter une liste totalement vide.
    const SELECT_COLS =
      "id, nom_complet, civilite, telephone, mutuelle, mutuelle_autre, created_by, created_at";
    const readPages = async (client: any): Promise<any[]> => {
      const out: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page, error } = await client
          .from("clients")
          .select(SELECT_COLS)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        out.push(...((page ?? []) as any[]));
        if ((page ?? []).length < 1000) break;
      }
      return out;
    };
    let rows: any[] = [];

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      rows = await readAllClientsForMutuelle(supabaseAdmin);
    } catch (e) {
      console.warn("[listClientsForMutuelle] admin fallback:", (e as Error).message);
      rows = await readAllClientsForMutuelle(context.supabase as any);
    }
    const ids = Array.from(new Set(rows.map((r) => r.created_by).filter(Boolean)));
    let names: Record<string, string> = {};
    if (ids.length > 0) {
      const sb = context.supabase as any;
      const { data: pers } = await sb
        .from("personnel")
        .select("id, name")
        .in("id", ids);
      for (const p of (pers ?? []) as any[]) names[p.id] = p.name;
    }
    return rows.map((r) => ({
      ...r,
      created_by_name: r.created_by ? names[r.created_by] ?? null : null,
    }));
  });

/** Map { client_id: ISO date of last commande created } */
export const listClientsLastCommande = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, string>> => {
    await assertClientsAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("commandes")
      .select("client_id, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const out: Record<string, string> = {};
    for (const r of data ?? []) {
      if (!out[r.client_id]) out[r.client_id] = r.created_at;
    }
    return out;
  });

/**
 * Map { client_id: nombre de commandes en cours }.
 * « En cours » = deleted_at null ET status ≠ 'livree' (une commande finalisée
 * non encore livrée est toujours en cours).
 */
export const listClientsOngoingCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, number>> => {
    await assertClientsAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("commandes")
      .select("client_id, status, deleted_at")
      .is("deleted_at", null)
      .neq("status", "livree");
    if (error) throw new Error(error.message);
    const out: Record<string, number> = {};
    for (const r of (data ?? []) as any[]) {
      if (!r.client_id) continue;
      out[r.client_id] = (out[r.client_id] ?? 0) + 1;
    }
    return out;
  });

export const createClient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseClientInput(createClientInput, input))
  .handler(async ({ data, context }) => {
    await assertClientsAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
        const { tel_indispo: _telIndispo, assigned_agent_id, ...rest } = data as any;
    const payload = normalizeClientPayload(rest);
	    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(sb, context.userId);
    if (!isAdmin) {
      const { data: similar } = await sb.rpc("find_similar_client", {
        p_nom: payload.nom_complet,
      });
      if (Array.isArray(similar) && similar.length > 0) {
        throw new Error(
          `Un client au nom très proche existe déjà (${similar[0].nom_complet}). Ouvrez sa fiche pour ajouter une nouvelle correction, ou demandez à l'administrateur.`,
        );
      }
    }
	    const { isAdminUser: isAdminFn } = await import("@/lib/server-roles");
    const ownerId =
      assigned_agent_id && (await isAdminFn(sb, context.userId))
        ? assigned_agent_id
        : context.userId;
    const { data: created, error } = await sb
      .from("clients")
            .insert({ ...payload, created_by: ownerId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const updateClient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    parseClientInput(clientInput.extend({ id: z.string().uuid() }), input),
  )
  .handler(async ({ data, context }) => {
    await assertClientsAccess(context.supabase, context.userId);
    const { id, ...rest } = data;
    const sb = context.supabase as any;
    const payload = normalizeClientPayload(rest);

    // Champs présents sur la fiche monture : toute modification est
    // considérée comme une modification des commandes non livrées.
    const FICHE_MONTURE_FIELDS: Array<[string, string]> = [
      ["nom_complet", "Nom du client"],
      ["date_naissance", "Date de naissance"],
      ["telephone", "Téléphone"],
      ["ep_od", "EP OD"],
      ["ep_og", "EP OG"],
    ];
    const { data: before } = await sb
      .from("clients")
      .select("nom_complet, date_naissance, telephone, ep_od, ep_og")
      .eq("id", id)
      .maybeSingle();

    const { data: updated, error } = await sb
      .from("clients")
      .update(payload)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);

    try {
      const fmt = (v: any) =>
        v === null || v === undefined || v === "" ? "—" : String(v);
      const ageOf = (v: any) => {
        if (!v) return "—";
        const d = new Date(String(v));
        if (Number.isNaN(d.getTime())) return "—";
        const now = new Date();
        let a = now.getFullYear() - d.getFullYear();
        const m = now.getMonth() - d.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
        return a >= 0 ? `${a} ans` : "—";
      };
      const changes: string[] = [];
      for (const [key, label] of FICHE_MONTURE_FIELDS) {
        if (!(key in payload)) continue;
        const isDob = key === "date_naissance";
        const render = isDob ? ageOf : fmt;
        const ov = render((before as any)?.[key]);
        const nv = render((updated as any)?.[key]);
        if (ov !== nv) changes.push(`${isDob ? "Âge" : label}: ${ov} → ${nv}`);
      }

      if (changes.length > 0) {
        const { data: cmds } = await sb
          .from("commandes")
          .select("id, numero_commande")
          .eq("client_id", id)
          .is("deleted_at", null)
          .neq("status", "livree");
        const list = (cmds ?? []) as Array<{
          id: string;
          numero_commande: string | null;
        }>;
        if (list.length > 0) {
          const { data: p } = await sb
            .from("personnel")
            .select("name")
            .eq("id", context.userId)
            .maybeSingle();
          const agent = p?.name ? ` — par ${p.name}` : "";
          const clientName = (updated as any)?.nom_complet
            ? ` du ${(updated as any).nom_complet}`
            : "";
          for (const c of list) {
            await sb.from("order_history").insert({
              commande_id: c.id,
              old_status: changes.join("\n"),
              new_status: "infos_modifiees",
              changed_by: context.userId,
            });
            await sb.from("notifications").insert({
              commande_id: c.id,
              type: "commande_modifiee",
              message: `[${c.numero_commande ?? "Commande"}]${clientName} Informations client modifiées${agent}\n${changes.join("\n")}`,
              created_by: context.userId,
            });
          }
        }
      }
    } catch {
      // best-effort
    }

    return updated;

  });

export const deleteClient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: rolesRows } = await sb
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (rolesRows ?? []).map((r: { role: string }) => r.role);
    const isAdmin = roles.includes("admin");
    const isVente = roles.includes("agent_vente");
    if (!isAdmin && !isVente) throw new Error("Forbidden");

    const { data: cli, error: cErr } = await sb
      .from("clients")
      .select("id, created_by")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cli) throw new Error("Client introuvable");
    if (!isAdmin && cli.created_by !== context.userId) {
      throw new Error(
        "Seul l'administrateur ou l'agent qui a créé ce client peut le supprimer",
      );
    }

    // Les corrections (prescriptions) seules NE bloquent PAS la suppression :
    // elles seront cascadées ci-dessous. On bloque uniquement sur les vraies
    // dépendances métier.
    const checks: Array<[string, string, string]> = [
      ["commandes", "client_id", "commande"],
      ["demandes_mutuelles", "client_id", "demande mutuelle"],
      ["client_versements", "client_id", "versement"],
    ];
    for (const [table, col, label] of checks) {
      const { count, error } = await sb
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq(col, data.id);
      if (error) continue;
      if ((count ?? 0) > 0) {
        throw new Error(
          `Impossible de supprimer : ce client est lié à au moins un(e) ${label}`,
        );
      }
    }

    // Cascade des corrections orphelines + annexes (table + storage)
    const { data: prescs } = await sb
      .from("prescriptions")
      .select("id")
      .eq("client_id", data.id);
    const prescIds = ((prescs ?? []) as any[]).map((p) => p.id);
    if (prescIds.length > 0) {
      const { data: annexes } = await sb
        .from("correction_annexes")
        .select("file_path")
        .in("prescription_id", prescIds);
      const paths = ((annexes ?? []) as any[])
        .map((a) => a.file_path)
        .filter(Boolean);
      if (paths.length > 0) {
        await sb.storage.from("correction-annexes").remove(paths);
      }
      await sb
        .from("correction_annexes")
        .delete()
        .in("prescription_id", prescIds);
      await sb.from("prescriptions").delete().in("id", prescIds);
    }

    const { error } = await sb
      .from("clients")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
/**
 * Mise à jour rapide du numéro de téléphone d'un client (utilisé depuis la
 * page carte lorsque le numéro est absent/erroné). Met aussi à jour le
 * WhatsApp lorsqu'il était vide ou identique à l'ancien téléphone.
 */
export const setClientPhone = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        telephone: z.string().trim().min(6).max(50),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertClientsAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data: before } = await sb
      .from("clients")
      .select("telephone, whatsapp")
      .eq("id", data.id)
      .maybeSingle();
    const patch: Record<string, unknown> = { telephone: data.telephone };
    if (!before?.whatsapp || before.whatsapp === before.telephone) {
      patch['whatsapp'] = data.telephone;
    }
    const { data: updated, error } = await sb
      .from("clients")
      .update(patch)
      .eq("id", data.id)
      .select("id, telephone, whatsapp")
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });
