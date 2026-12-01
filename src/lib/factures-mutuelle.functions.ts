import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";

const ALLOWED = ["admin"] as const;

async function assertAdmin(sb: any, userId: string) {
  const { data, error } = await sb.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.some((r: string) => (ALLOWED as readonly string[]).includes(r))) {
    throw new Error("Forbidden: admin requis");
  }
}

export type FactureMutuelleRow = {
  id: string;
  numero_facture: string;
  client_id: string;
  date_facture: string;
  nom_facture: string;
  verre_description: string | null;
  od_sphere: number | null;
  od_cylindre: number | null;
  od_axe: number | null;
  od_addition: number | null;
  og_sphere: number | null;
  og_cylindre: number | null;
  og_axe: number | null;
  og_addition: number | null;
  addition: number | null;
  lentilles: string | null;
  prix_monture: number;
  prix_verre: number;
  total: number;
  montant_lettres: string | null;
  payee_espece: boolean;
  source_correction: "interne" | "externe" | null;
  beneficiaire_nom: string | null;
  profil_id: string | null;
  demande_mutuelle_id: string | null;
  date_vide?: boolean | null;
  created_at: string;
};

const factureInput = z.object({
  demande_mutuelle_id: z.string().uuid(),
  client_id: z.string().uuid(),
  profil_id: z.string().uuid(),
  date_facture: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nom_facture: z.string().trim().min(1).max(200),
  beneficiaire_nom: z.string().trim().max(200).nullable().optional(),
  verre_description: z.string().trim().max(300).nullable().optional(),
  od_sphere: z.number().nullable().optional(),
  od_cylindre: z.number().nullable().optional(),
  od_axe: z.number().nullable().optional(),
  od_addition: z.number().nullable().optional(),
  og_sphere: z.number().nullable().optional(),
  og_cylindre: z.number().nullable().optional(),
  og_axe: z.number().nullable().optional(),
  og_addition: z.number().nullable().optional(),
  lentilles: z.string().trim().max(300).nullable().optional(),
  prix_monture: z.number().min(0).max(1_000_000),
  prix_verre: z.number().min(0).max(1_000_000),
  payee_espece: z.boolean(),
  source_correction: z.enum(["interne", "externe"]),
  date_vide: z.boolean().optional(),
});

/** Récupère la facture liée à une demande mutuelle (si existante). */
export const getFactureByMutuelle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ demande_mutuelle_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: row, error } = await sb
      .from("factures")
      .select("*")
      .eq("demande_mutuelle_id", data.demande_mutuelle_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (row ?? null) as FactureMutuelleRow | null;
  });

/** Crée la facture mutuelle avec numéro auto par profil. */
export const createFactureMutuelle = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((i) => factureInput.parse(i))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);

    // Vérifier qu'aucune facture n'existe déjà pour cette demande
    const { data: existing } = await sb
      .from("factures")
      .select("id")
      .eq("demande_mutuelle_id", data.demande_mutuelle_id)
      .maybeSingle();
    if (existing) throw new Error("Une facture existe déjà pour cette demande");

    // Lire dernier_num_facture du profil
    const { data: profil, error: errP } = await sb
      .from("entreprise_profils")
      .select("id, dernier_num_facture")
      .eq("id", data.profil_id)
      .maybeSingle();
    if (errP) throw new Error(errP.message);
    if (!profil) throw new Error("Profil introuvable");

    // Robust: prendre le MAX entre le compteur du profil et le max existant en base
    // pour ce profil (évite collisions si données historiques non synchronisées).
    const { data: existingNums } = await sb
      .from("factures")
      .select("numero_facture")
      .eq("profil_id", data.profil_id)
      .like("numero_facture", "FAC-%");
    let maxExisting = 0;
    for (const r of (existingNums ?? []) as Array<{ numero_facture: string | null }>) {
      const m = /^FAC-(\d+)$/.exec(r.numero_facture ?? "");
      if (m) maxExisting = Math.max(maxExisting, parseInt(m[1], 10));
    }
    const counter = Number(profil.dernier_num_facture) || 0;
    const newNum = Math.max(counter, maxExisting) + 1;
    const numero_facture = `FAC-${String(newNum).padStart(5, "0")}`;


    const total = Number(data.prix_monture) + Number(data.prix_verre);

    const { montantEnLettres } = await import("@/lib/number-to-french");
    const montant_lettres = montantEnLettres(total);

    const payload = {
      numero_facture,
      client_id: data.client_id,
      profil_id: data.profil_id,
      demande_mutuelle_id: data.demande_mutuelle_id,
      date_facture: data.date_facture,
      nom_facture: data.nom_facture,
      beneficiaire_nom: data.beneficiaire_nom ?? null,
      verre_description: data.verre_description ?? null,
      od_sphere: data.od_sphere ?? null,
      od_cylindre: data.od_cylindre ?? null,
      od_axe: data.od_axe ?? null,
      od_addition: data.od_addition ?? null,
      og_sphere: data.og_sphere ?? null,
      og_cylindre: data.og_cylindre ?? null,
      og_axe: data.og_axe ?? null,
      og_addition: data.og_addition ?? null,
      lentilles: data.lentilles ?? null,
      prix_monture: data.prix_monture,
      prix_verre: data.prix_verre,
      montant_lettres,
      payee_espece: data.payee_espece,
      source_correction: data.source_correction,
      created_by: context.userId,
      date_vide: data.date_vide ?? false,
    } as Record<string, unknown>;

    let { data: inserted, error: errIns } = await sb
      .from("factures")
      .insert(payload)
      .select("*")
      .single();
    if (errIns && (errIns.code === "42703" || errIns.code === "PGRST204")) {
      delete payload.date_vide;
      ({ data: inserted, error: errIns } = await sb.from("factures").insert(payload).select("*").single());
    }
    if (errIns) throw new Error(errIns.message);

    // Incrémente le compteur (best-effort)
    await sb
      .from("entreprise_profils")
      .update({ dernier_num_facture: newNum })
      .eq("id", data.profil_id);

    return inserted as FactureMutuelleRow;
  });

/** Mise à jour d'une facture mutuelle existante (numero_facture & profil_id immuables). */
export const updateFactureMutuelle = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((i) =>
    factureInput
      .partial()
      .extend({ id: z.string().uuid() })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { id, ...rest } = data as any;
    // Champs interdits à la modification
    delete rest.profil_id;
    delete rest.demande_mutuelle_id;
    delete rest.client_id;
    if (rest.prix_monture != null || rest.prix_verre != null) {
      // recalcule montant_lettres si prix changent (total est généré côté DB)
      const { data: cur } = await sb
        .from("factures")
        .select("prix_monture, prix_verre")
        .eq("id", id)
        .single();
      const pm = rest.prix_monture ?? Number(cur?.prix_monture ?? 0);
      const pv = rest.prix_verre ?? Number(cur?.prix_verre ?? 0);
      const { montantEnLettres } = await import("@/lib/number-to-french");
      rest.montant_lettres = montantEnLettres(Number(pm) + Number(pv));
    }
    let { data: updated, error } = await sb
      .from("factures")
      .update(rest)
      .eq("id", id)
      .select("*")
      .single();
    if (error && (error.code === "42703" || error.code === "PGRST204") && "date_vide" in rest) {
      delete rest.date_vide;
      ({ data: updated, error } = await sb.from("factures").update(rest).eq("id", id).select("*").single());
    }
    if (error) throw new Error(error.message);
    return updated as FactureMutuelleRow;
  });

/** Liste des factures mutuelle pour une série de demandes (utilisé sur la liste). */
export const listFacturesByMutuelles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ demande_ids: z.array(z.string().uuid()).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    if (data.demande_ids.length === 0) return [] as Array<{
      demande_mutuelle_id: string;
      numero_facture: string;
      profil_id: string | null;
      profil_nom: string | null;
    }>;
    const { data: rows, error } = await sb
      .from("factures")
      .select("demande_mutuelle_id, numero_facture, profil_id, entreprise_profils(nom)")
      .in("demande_mutuelle_id", data.demande_ids);
    if (error) throw new Error(error.message);
    return ((rows ?? []) as any[]).map((r) => ({
      demande_mutuelle_id: r.demande_mutuelle_id as string,
      numero_facture: r.numero_facture as string,
      profil_id: r.profil_id as string | null,
      profil_nom: r.entreprise_profils?.nom ?? null,
    }));
  });

/** Retourne le nombre de factures mutuelle groupées par date_facture. */
export const listFactureCountsByDate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("factures")
      .select("date_facture");
    if (error) throw new Error(error.message);
    const map: Record<string, number> = {};
    for (const r of ((data ?? []) as Array<{ date_facture: string | null }>)) {
      if (!r.date_facture) continue;
      const key = String(r.date_facture).slice(0, 10);
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  });

/** Passe en "date vide" les factures des demandes sélectionnées (admin). */
export const setFacturesDateVide = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((i) => z.object({ demande_ids: z.array(z.string().uuid()).min(1).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { data: rows, error } = await sb
      .from("factures")
      .update({ date_vide: true })
      .in("demande_mutuelle_id", data.demande_ids)
      .select("id");
    if (error) throw new Error(error.message);
    return { updated: (rows ?? []).length };
  });

/** TEMPORAIRE — rollback : annule le "date vide" sur TOUTES les factures (admin). */
export const resetAllFacturesDateVide = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    await assertAdmin(sb, context.userId);
    const { data: rows, error } = await sb
      .from("factures")
      .update({ date_vide: false })
      .eq("date_vide", true)
      .select("id");
    if (error) throw new Error(error.message);
    return { updated: (rows ?? []).length };
  });
