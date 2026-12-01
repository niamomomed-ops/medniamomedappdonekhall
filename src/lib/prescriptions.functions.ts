import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";

const WRITE_ROLES = ["admin", "agent_vente"] as const;
const READ_ROLES = ["admin", "agent_vente", "agent_montage"] as const;

async function assertRoles(
  supabase: any,
  userId: string,
  allowed: readonly string[],
  msg: string,
) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.some((r: string) => allowed.includes(r))) {
    throw new Error(msg);
  }
}

const prescriptionInput = z.object({
  client_id: z.string().uuid(),
  type: z.enum(["interne", "externe"]),
  date_prescription: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  od_sphere: z.number(),
  od_cylinder: z.number(),
  od_axe: z.number().int().min(0).max(180),
  od_addition: z.number(),
  og_sphere: z.number(),
  og_cylinder: z.number(),
  og_axe: z.number().int().min(0).max(180),
  og_addition: z.number(),
  correction_par: z.string().trim().max(150).optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
});

export const listPrescriptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ client_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      READ_ROLES,
      "Forbidden",
    );
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    // Lecture via RLS élargie : tout rôle interne (admin/vente/montage)
    // peut SELECT toutes les prescriptions du client (migration
    // prescriptions_commandes_select_all_internal.sql).
    const sb = context.supabase as any;
    const { data: rows, error } = await sb
      .from("prescriptions")
      .select("*")
      .eq("client_id", data.client_id)
      .order("date_prescription", { ascending: false });
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as Array<{ created_by: string | null }>;
    const ids = Array.from(
      new Set(list.map((r) => r.created_by).filter(Boolean) as string[]),
    );
    let names: Record<string, string> = {};
    if (ids.length > 0) {
      const { data: persons } = await sb
        .from("personnel")
        .select("id, name")
        .in("id", ids);
      for (const p of persons ?? []) names[p.id] = p.name;
    }
    return list.map((r) => ({
      ...r,
      created_by_name: r.created_by ? names[r.created_by] ?? null : null,
      is_owner: isAdmin || r.created_by === context.userId,
    }));
  });



export const createPrescription = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => prescriptionInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      WRITE_ROLES,
      "Forbidden: réservé à admin et agent_vente",
    );
    const sb = context.supabase as any;
    const { data: created, error } = await sb
      .from("prescriptions")
      .insert({ ...data, created_by: context.userId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const updatePrescription = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    prescriptionInput.extend({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      WRITE_ROLES,
      "Forbidden: réservé à admin et agent_vente",
    );
    const { id, ...rest } = data;
    const sb = context.supabase as any;
    const { data: updated, error } = await sb
      .from("prescriptions")
      .update(rest)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });

/**
 * Met à jour uniquement les valeurs d'addition (OD/OG) d'une prescription.
 * Utilisé depuis le formulaire de création de commande pour reporter
 * l'addition saisie dans la correction liée.
 */
export const updatePrescriptionAddition = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        od_addition: z.number().min(0),
        og_addition: z.number().min(0),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      WRITE_ROLES,
      "Forbidden: réservé à admin et agent_vente",
    );
    const { id, ...rest } = data;
    const sb = context.supabase as any;
    const { data: updated, error } = await sb
      .from("prescriptions")
      .update(rest)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });

export const deletePrescription = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: rolesRows, error: rolesErr } = await sb
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesErr) throw new Error(rolesErr.message);
    const roles = (rolesRows ?? []).map((r: { role: string }) => r.role);
    const isAdmin = roles.includes("admin");
    const isVente = roles.includes("agent_vente");
    if (!isAdmin && !isVente) throw new Error("Forbidden");

    const { data: pres, error: pErr } = await sb
      .from("prescriptions")
      .select("id, created_by")
      .eq("id", data.id)
      .maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (!pres) throw new Error("Correction introuvable");

    if (!isAdmin && pres.created_by !== context.userId) {
      throw new Error(
        "Seul l'administrateur ou l'agent qui a créé cette correction peut la supprimer",
      );
    }

    const { count, error: cErr } = await sb
      .from("commandes")
      .select("id", { count: "exact", head: true })
      .eq("prescription_id", data.id);
    if (cErr) throw new Error(cErr.message);
    if ((count ?? 0) > 0) {
      throw new Error(
        "Impossible de supprimer : cette correction est liée à au moins une commande",
      );
    }

    const { error } = await sb.from("prescriptions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      READ_ROLES,
      "Forbidden",
    );
    const sb = context.supabase as any;
    const { data: row, error } = await sb
      .from("clients")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Client introuvable");
    let created_by_name: string | null = null;
    if (row.created_by) {
      const { data: p } = await sb
        .from("personnel")
        .select("name")
        .eq("id", row.created_by)
        .maybeSingle();
      created_by_name = p?.name ?? null;
    }
    return { ...row, created_by_name };
  });

export const listCommandesForClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ client_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      READ_ROLES,
      "Forbidden",
    );
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    // Lecture via RLS élargie : tout rôle interne peut SELECT toutes les
    // commandes du client (migration prescriptions_commandes_select_all_internal.sql).
    const sb = context.supabase as any;

    const { data: rows, error } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, monthly_position, status, type, type_verres, montant, avance, created_at, date_commande, verre_commande_par, prescription_id, created_by, prescriptions(date_prescription, type)",
      )
      .eq("client_id", data.client_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rawRows = rows ?? [];

    // Date/heure du passage au statut "Commandé" (pour l'affichage "par X le ...")
    const verreCommandeAt: Record<string, string> = {};
    if (rawRows.length) {
      const { data: hist } = await sb
        .from("order_history")
        .select("commande_id, changed_at")
        .eq("new_status", "verre_commande")
        .in(
          "commande_id",
          rawRows.map((r: any) => r.id),
        )
        .order("changed_at", { ascending: false });
      for (const h of hist ?? []) {
        if (!verreCommandeAt[h.commande_id]) verreCommandeAt[h.commande_id] = h.changed_at;
      }
    }

    // Calculer le vrai reste pour chaque commande en incluant les versements
    // Totaux des versements calculés en base (vue commandes_reste)
    const versByCmd: Record<string, number> = {};
    const ids = rawRows.map((r: any) => r.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data: vs } = await (sb as any)
        .from("commandes_reste")
        .select("commande_id, total_versements")
        .in("commande_id", ids.slice(i, i + 200));
      for (const v of vs ?? []) {
        versByCmd[v.commande_id] = Number(v.total_versements) || 0;
      }
    }
    const enriched = rawRows.map((row: any) => {
        const sumVers = versByCmd[row.id] ?? 0;
        const reste = Math.max(0, Number(row.montant) - Number(row.avance) - sumVers);
        return {
          ...row,
          reste,
          verre_commande_at: verreCommandeAt[row.id] ?? null,
        };
      });

    return enriched.map((r: any) => ({
      ...r,
      is_owner: isAdmin || r.created_by === context.userId,
    }));
  });


export const createCommandeFromPrescription = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        client_id: z.string().uuid(),
        prescription_id: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(
      context.supabase,
      context.userId,
      WRITE_ROLES,
      "Forbidden: réservé à admin et agent_vente",
    );
    const sb = context.supabase as any;
    const { data: created, error } = await sb
      .from("commandes")
      .insert({
        client_id: data.client_id,
        prescription_id: data.prescription_id,
        created_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created;
  });