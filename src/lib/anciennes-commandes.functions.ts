import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";

const ABLENS_FOURNISSEUR_ID = "1df7d426-06d3-4091-9d9a-840c5300354c";

const TYPE_COMMANDE_VALUES = [
  "vision_loin",
  "vision_pres",
  "vl_vp",
  "double_foyer",
  "progressif",
  "lunette",
] as const;

// mapping vers la valeur stockée dans commandes.type (enum existant)
const TYPE_DB_MAP: Record<(typeof TYPE_COMMANDE_VALUES)[number], string> = {
  vision_loin: "vision_loin",
  vision_pres: "vision_pres",
  vl_vp: "progressif",
  double_foyer: "double_foyer",
  progressif: "progressif",
  lunette: "vision_loin",
};

const ancienneInput = z.object({
  // client (optionnel si client_id fourni)
  client_id: z.string().uuid().nullable().optional(),
  civilite: z.enum(["M.", "Mme", "Mlle", "Enf."]).nullable().optional(),
  prenom: z.string().trim().max(100).default(""),
  nom: z.string().trim().max(100).default(""),
  telephone: z.string().trim().max(50).optional().nullable().default(""),
  mutuelle: z.enum(["AMO", "CNSS", "FAR", "CNOPS", "SANLAM", "Autre"]).nullable().optional(),
  mutuelle_autre: z.string().trim().max(150).optional().nullable(),
  // commande
  date_commande: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  type_commande: z.enum(TYPE_COMMANDE_VALUES),
  fournisseur_id: z.string().uuid().nullable().optional(),
  type_verres: z.string().trim().min(1).max(255),
  total: z.number().min(0).max(99999999).default(0),
  avance: z.number().min(0).max(99999999).optional(),
  // correction (optionnelle, défaut 0)
  od_sphere: z.number().default(0),
  od_cylinder: z.number().default(0),
  od_axe: z.number().int().min(0).max(180).default(0),
  og_sphere: z.number().default(0),
  og_cylinder: z.number().default(0),
  og_axe: z.number().int().min(0).max(180).default(0),
  addition: z.number().default(0),
  progressive: z
    .object({
      ecart_pupillaire_od: z.number().optional().nullable(),
      ecart_pupillaire_og: z.number().optional().nullable(),
      hauteur_pupillaire_od: z.number().optional().nullable(),
      hauteur_pupillaire_og: z.number().optional().nullable(),
      grand_diametre: z.number().optional().nullable(),
      hauteur_calibre: z.number().optional().nullable(),
      pont: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
});


export const getFirstRealCommandeDate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    const { data, error } = await sb
      .from("commandes")
      .select("created_at")
      .not("monthly_position", "is", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.created_at as string | null) ?? null;
  });

export const createAncienneCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => ancienneInput.parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;

    // 1. addon activé ?
    const { data: addon, error: addonErr } = await sb
      .from("addons_settings")
      .select("enabled")
      .eq("addon_key", "saisie_historique")
      .maybeSingle();
    if (addonErr) throw new Error(addonErr.message);
    if (!addon?.enabled) throw new Error("Fonctionnalité désactivée.");

    // 2. date < min(created_at) des commandes réelles
    const { data: first } = await sb
      .from("commandes")
      .select("created_at")
      .not("monthly_position", "is", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (first?.created_at) {
      const minIso = new Date(first.created_at).toISOString().slice(0, 10);
      if (data.date_commande >= minIso) {
        throw new Error(
          "Cette date est postérieure à la première commande enregistrée. Veuillez saisir une date antérieure.",
        );
      }
    }

    // 3. client : réutilise si client_id fourni, sinon en crée un
    let clientId: string;
    if (data.client_id) {
      const { data: existing, error: exErr } = await sb
        .from("clients")
        .select("id")
        .eq("id", data.client_id)
        .maybeSingle();
      if (exErr) throw new Error(exErr.message);
      if (!existing) throw new Error("Client introuvable.");
      clientId = existing.id;
    } else {
      const nomComplet = `${data.prenom} ${data.nom}`.trim();
      const { data: client, error: clientErr } = await sb
        .from("clients")
        .insert({
          civilite: data.civilite ?? null,
          prenom: data.prenom,
          nom: data.nom,
          nom_complet: nomComplet,
          telephone: (data.telephone ?? "").trim(),
          whatsapp: (data.telephone ?? "").trim() || null,

          mutuelle: data.mutuelle ?? null,
          mutuelle_autre: data.mutuelle === "Autre" ? data.mutuelle_autre ?? null : null,
          created_by: context.userId,
        })
        .select("id")
        .single();
      if (clientErr) throw new Error(clientErr.message);
      clientId = client.id;
    }

    // 4. prescription
    const { data: prescription, error: presErr } = await sb
      .from("prescriptions")
      .insert({
        client_id: clientId,
        type: "externe",
        date_prescription: data.date_commande,
        od_sphere: data.od_sphere,
        od_cylinder: data.od_cylinder,
        od_axe: data.od_axe,
        og_sphere: data.og_sphere,
        og_cylinder: data.og_cylinder,
        og_axe: data.og_axe,
        od_addition: data.addition,
        og_addition: data.addition,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (presErr) throw new Error(presErr.message);

    // 5. commande (created_at = date_commande à 12:00 UTC)
    const createdAtIso = new Date(`${data.date_commande}T12:00:00Z`).toISOString();
    const insertPayload: Record<string, unknown> = {
      client_id: clientId,
      prescription_id: prescription.id,
      fournisseur_id: data.fournisseur_id ?? null,
      type: TYPE_DB_MAP[data.type_commande],
      type_verres: data.type_verres ?? null,
      lentilles: null,
      status: "livree",
      date_livraison: data.date_commande,
      date_commande: data.date_commande,
      created_at: createdAtIso,
      montant: data.total,
      avance: data.avance ?? data.total,
      reste: Math.max(0, data.total - (data.avance ?? data.total)),
      quantite: 1,
      monthly_position: null,
      eyes_ordered: "both",
      monture_source: "boutique",
      od_sphere: data.od_sphere,
      od_cylinder: data.od_cylinder,
      od_axe: data.od_axe,
      od_addition: data.addition,
      og_sphere: data.og_sphere,
      og_cylinder: data.og_cylinder,
      og_axe: data.og_axe,
      og_addition: data.addition,
      created_by: context.userId,
      rdv_duree_mois: 12,

    };
    let { data: created, error: cmdErr } = await sb
      .from("commandes")
      .insert(insertPayload)
      .select("id")
      .single();
    if (cmdErr && /date_commande/.test(cmdErr.message || "")) {
      const { date_commande: _dc, ...withoutDc } = insertPayload as any;
      const retry = await sb
        .from("commandes")
        .insert(withoutDc)
        .select("id")
        .single();
      cmdErr = retry.error as any;
      created = retry.data as any;
    }
    if (cmdErr) {
      // fallback si la colonne eyes_ordered s'appelle ordered_eye
      const msg = cmdErr.message || "";
      if (msg.includes("eyes_ordered") || (cmdErr as any).code === "42703") {
        const { eyes_ordered: _omit, ...rest } = insertPayload as any;
        const retry = await sb
          .from("commandes")
          .insert({ ...rest, ordered_eye: "both" })
          .select("id")
          .single();
        if (retry.error) throw new Error(retry.error.message);
        created = retry.data;
      } else {
        throw new Error(cmdErr.message);
      }
    }

    // 6. neutraliser monthly_position assigné par trigger
    const { error: updErr } = await sb
      .from("commandes")
      .update({ monthly_position: null })
      .eq("id", created.id);
    if (updErr) throw new Error(updErr.message);

    // 7. mesures progressif (si type = progressif)
    if (data.type_commande === "progressif" && data.progressive) {
      const { error: progErr } = await sb
        .from("progressive_measurements")
        .insert({ commande_id: created.id, ...data.progressive });
      if (progErr) throw new Error(progErr.message);
      // Backfill client's EP if missing
      const { data: cli } = await sb
        .from("clients")
        .select("ep_od, ep_og")
        .eq("id", clientId)
        .maybeSingle();
      if (cli) {
        const patch: Record<string, number> = {};
        if (cli.ep_od == null && data.progressive.ecart_pupillaire_od != null) {
          patch.ep_od = data.progressive.ecart_pupillaire_od;
        }
        if (cli.ep_og == null && data.progressive.ecart_pupillaire_og != null) {
          patch.ep_og = data.progressive.ecart_pupillaire_og;
        }
        if (Object.keys(patch).length > 0) {
          await sb.from("clients").update(patch).eq("id", clientId);
        }
      }
    }

    // 8. Dette client si avance < total (même flux que la livraison normale)
    const totalNum = Number(data.total ?? 0);
    const avanceNum = Number(data.avance ?? totalNum);
    const resteNum = Math.max(0, totalNum - avanceNum);
    if (resteNum > 0) {
      const { error: detteErr } = await sb.from("dettes").insert({
        client_id: clientId,
        commande_id: created.id,
        montant: resteNum,
        created_by: context.userId,
      });
      if (detteErr) {
        await sb.from("order_history").insert({
          commande_id: created.id,
          old_status: `dette_${resteNum.toFixed(2)}`,
          new_status: "dette_recuperation",
          changed_by: context.userId,
        });
      }
    }

    return { commande_id: created.id, client_id: clientId };
  });