import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import {
  addCampagnePatientInput,
  campagneInput,
  campagneUpdateInput,
  updateCampagnePatientInput,
  type CampagnePatientRow,
  type CampagneRow,
} from "@/lib/campagnes.schemas";
import {
  assertCampagnesAccess,
  assertCampagnesAdmin,
  emptyToNull,
  parseOr,
} from "@/lib/campagnes.server";

export const listCampagnes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CampagneRow[]> => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("campagnes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const ids = rows.map((r) => r.id);
    const stats: Record<
      string,
      { nb: number; ex: number; pa: number; total: number }
    > = {};
    if (ids.length > 0) {
      const { data: links } = await sb
        .from("campagne_clients")
        .select("campagne_id, examine, paye, montant")
        .in("campagne_id", ids);
      for (const l of (links ?? []) as any[]) {
        const s = (stats[l.campagne_id] ??= { nb: 0, ex: 0, pa: 0, total: 0 });
        s.nb += 1;
        if (l.examine) s.ex += 1;
        if (l.paye) {
          s.pa += 1;
          s.total += Number(l.montant ?? 0);
        }
      }
    }
    return rows.map((r) => ({
      ...r,
      prix_consultation: Number(r.prix_consultation ?? 0),
      nb_patients: stats[r.id]?.nb ?? 0,
      nb_examines: stats[r.id]?.ex ?? 0,
      nb_payes: stats[r.id]?.pa ?? 0,
      total_encaisse: stats[r.id]?.total ?? 0,
    })) as CampagneRow[];
  });

export const getCampagne = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => parseOr(z.object({ id: z.string().uuid() }), input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data: row, error } = await sb
      .from("campagnes")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Campagne introuvable");
    return { ...row, prix_consultation: Number(row.prix_consultation ?? 0) };
  });

/** Campagne active courante (ou null). Ne jette pas si l'utilisateur n'y a pas accès. */
export const getActiveCampagne = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      await assertCampagnesAccess(context.supabase, context.userId);
    } catch {
      return null;
    }
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("campagnes")
      .select("id, nom, date_campagne, medecin, prix_consultation, statut")
      .eq("statut", "active")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return null;
    const row = ((data ?? []) as any[])[0];
    if (!row) return null;
    return {
      id: row.id as string,
      nom: row.nom as string,
      date_campagne: (row.date_campagne ?? null) as string | null,
      medecin: (row.medecin ?? null) as string | null,
      prix_consultation: Number(row.prix_consultation ?? 0),
    };
  });

/** Identifiants des clients déjà inscrits à la campagne active. */
export const listActiveCampagneClientIds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => {
    try {
      await assertCampagnesAccess(context.supabase, context.userId);
    } catch {
      return [];
    }
    const sb = context.supabase as any;
    const { data: camp } = await sb
      .from("campagnes")
      .select("id")
      .eq("statut", "active")
      .order("created_at", { ascending: false })
      .limit(1);
    const campagneId = ((camp ?? []) as any[])[0]?.id;
    if (!campagneId) return [];
    const { data, error } = await sb
      .from("campagne_clients")
      .select("client_id")
      .eq("campagne_id", campagneId);
    if (error) return [];
    return ((data ?? []) as any[]).map((r) => r.client_id as string);
  });

/** Infos minimales d'un client, pour préremplir l'inscription campagne. */
export const getCampagneClientBasic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => parseOr(z.object({ id: z.string().uuid() }), input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data: row, error } = await sb
      .from("clients")
      .select("id, nom_complet, telephone")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Client introuvable");
    return {
      id: row.id as string,
      nom_complet: row.nom_complet as string,
      telephone: (row.telephone ?? null) as string | null,
    };
  });

async function assertNoOtherOpenCampagne(sb: any, exceptId?: string) {
  let q = sb.from("campagnes").select("id, nom").neq("statut", "cloturee");
  if (exceptId) q = q.neq("id", exceptId);
  const { data, error } = await q.limit(1);
  if (error) throw new Error(error.message);
  const other = ((data ?? []) as any[])[0];
  if (other) {
    throw new Error(
      `Une campagne est déjà en cours (« ${other.nom} »). Clôturez-la avant d'en ouvrir une autre.`,
    );
  }
}

export const createCampagne = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(campagneInput, input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;
    await assertNoOtherOpenCampagne(sb);
    const { data: created, error } = await sb
      .from("campagnes")
      .insert({
        nom: data.nom,
        date_campagne: emptyToNull(data.date_campagne),
        medecin: emptyToNull(data.medecin),
        lieu: emptyToNull(data.lieu),
        prix_consultation: data.prix_consultation,
        statut: data.statut,
        notes: emptyToNull(data.notes),
        created_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const updateCampagne = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(campagneUpdateInput, input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { id, ...rest } = data;

    if (rest.statut !== "cloturee") {
      const { data: current } = await sb
        .from("campagnes")
        .select("statut, created_at")
        .eq("id", id)
        .maybeSingle();
      if (current?.statut === "cloturee") {
        // Réactivation : seulement si c'est la dernière campagne créée.
        const { data: latest } = await sb
          .from("campagnes")
          .select("id")
          .order("created_at", { ascending: false })
          .limit(1);
        const latestId = ((latest ?? []) as any[])[0]?.id;
        if (latestId && latestId !== id) {
          throw new Error(
            "Impossible de réactiver : une campagne plus récente a été créée depuis.",
          );
        }
      }
      await assertNoOtherOpenCampagne(sb, id);
    }

    const { data: updated, error } = await sb
      .from("campagnes")
      .update({
        nom: rest.nom,
        date_campagne: emptyToNull(rest.date_campagne),
        medecin: emptyToNull(rest.medecin),
        lieu: emptyToNull(rest.lieu),
        prix_consultation: rest.prix_consultation,
        statut: rest.statut,
        notes: emptyToNull(rest.notes),
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });


export const deleteCampagne = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(z.object({ id: z.string().uuid() }), input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAdmin(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { error } = await sb.from("campagnes").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listCampagnePatients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    parseOr(z.object({ campagne_id: z.string().uuid() }), input),
  )
  .handler(async ({ data, context }): Promise<CampagnePatientRow[]> => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { data: links, error } = await sb
      .from("campagne_clients")
      .select("*")
      .eq("campagne_id", data.campagne_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const rows = (links ?? []) as any[];
    const clientIds = Array.from(new Set(rows.map((r) => r.client_id)));
    const map: Record<string, { nom_complet: string; telephone: string | null }> = {};
    if (clientIds.length > 0) {
      const { data: clients } = await sb
        .from("clients")
        .select("id, nom_complet, telephone")
        .in("id", clientIds);
      for (const c of (clients ?? []) as any[]) {
        map[c.id] = { nom_complet: c.nom_complet, telephone: c.telephone ?? null };
      }
    }
    return rows.map((r) => ({
      ...r,
      montant: Number(r.montant ?? 0),
      client_nom: map[r.client_id]?.nom_complet ?? "—",
      client_telephone: map[r.client_id]?.telephone ?? null,
    })) as CampagnePatientRow[];
  });

/** Recherche de clients existants (nom / téléphone) pour éviter les doublons. */
export const searchClientsForCampagne = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => parseOr(z.object({ q: z.string().trim().max(150) }), input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    if (data.q.length < 2) return [];
    const sb = context.supabase as any;
    const { data: rows, error } = await sb
      .from("clients")
      .select("id, nom_complet, telephone, campagne_id")
      .or(`nom_complet.ilike.%${data.q}%,telephone.ilike.%${data.q}%`)
      .limit(10);
    if (error) throw new Error(error.message);
    return (rows ?? []) as {
      id: string;
      nom_complet: string;
      telephone: string | null;
      campagne_id: string | null;
    }[];
  });

export const addCampagnePatient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(addCampagnePatientInput, input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    let clientId = data.client_id ?? null;

    if (clientId) {
      const { data: existing } = await sb
        .from("campagne_clients")
        .select("id")
        .eq("campagne_id", data.campagne_id)
        .eq("client_id", clientId)
        .limit(1);
      if (((existing ?? []) as any[])[0]) {
        throw new Error("Ce client est déjà inscrit à cette campagne.");
      }
    }

    if (!clientId) {
      const prenom = (data.prenom ?? "").trim();
      const nom = (data.nom ?? "").trim();
      const nomComplet = (data.nom_complet ?? `${prenom} ${nom}`).trim();
      if (!nomComplet) throw new Error("Nom du patient requis");
      const { data: created, error: cErr } = await sb
        .from("clients")
        .insert({
          nom_complet: nomComplet,
          prenom: prenom || null,
          nom: nom || null,
          civilite: emptyToNull(data.civilite),
          telephone: (data.telephone ?? "").toString(),
          whatsapp: emptyToNull(data.whatsapp),
          email: (data.email ?? "").toString(),
          adresse: (data.adresse ?? "").toString(),
          cin: emptyToNull(data.cin),
          mutuelle: emptyToNull(data.mutuelle),
          mutuelle_autre: emptyToNull(data.mutuelle_autre),
          ep_od: data.ep_od ?? null,
          ep_og: data.ep_og ?? null,
          date_naissance: emptyToNull(data.date_naissance),
          campagne_id: data.campagne_id,
          created_by: context.userId,
        })
        .select("id")
        .single();
      if (cErr) throw new Error(cErr.message);
      clientId = created.id as string;
    } else {
      await sb
        .from("clients")
        .update({ campagne_id: data.campagne_id })
        .eq("id", clientId)
        .is("campagne_id", null);
    }

    const { data: link, error } = await sb
      .from("campagne_clients")
      .insert({
        campagne_id: data.campagne_id,
        client_id: clientId,
        montant: data.montant,
        paye: data.paye,
        confirme_appele: data.confirme_appele,
        examine: data.examine,
      })
      .select()
      .single();
    if (error) {
      if ((error as any).code === "23505")
        throw new Error("Ce client est déjà inscrit à cette campagne.");
      throw new Error(error.message);
    }

    let prescriptionId: string | null = null;
    if (data.prescription) {
      const { data: presc, error: pErr } = await sb
        .from("prescriptions")
        .insert({
          ...data.prescription,
          correction_par: emptyToNull(data.prescription.correction_par),
          note: emptyToNull(data.prescription.note),
          client_id: clientId,
          created_by: context.userId,
        })
        .select("id")
        .single();
      if (pErr) throw new Error(pErr.message);
      prescriptionId = presc.id as string;
    }

    return { ...link, client_id: clientId, prescription_id: prescriptionId };

  });

export const updateCampagnePatient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(updateCampagnePatientInput, input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { id, ...rest } = data;
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) patch[k] = v;
    const { data: updated, error } = await sb
      .from("campagne_clients")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });

export const removeCampagnePatient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => parseOr(z.object({ id: z.string().uuid() }), input))
  .handler(async ({ data, context }) => {
    await assertCampagnesAccess(context.supabase, context.userId);
    const sb = context.supabase as any;
    const { error } = await sb.from("campagne_clients").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
