import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { insertNotification, type NotificationType } from "@/lib/notifications.functions";

/**
 * Determine a short device brand label (iPhone, iPad, Samsung, Xiaomi,
 * Huawei, Mac, Windows, Linux, Android…) from the request User-Agent.
 * Returns null if the header is unavailable.
 * Safe to call from within any server function handler.
 */
function getDeviceLabel(): string | null {
  try {
    const req = getRequest();
    const ua = req?.headers.get("user-agent") ?? "";
    if (!ua) return null;
    // Mobile / tablet brands first (most specific)
    if (/iPhone|iPod/i.test(ua)) return "iPhone";
    if (/iPad/i.test(ua)) return "iPad";
    if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
    if (/SamsungBrowser|SM-|GT-|Galaxy/i.test(ua)) return "Samsung";
    if (/MI\s|Mi\s|Redmi|POCO|Xiaomi/i.test(ua)) return "Xiaomi";
    if (/HUAWEI|Huawei|HarmonyOS|Honor/i.test(ua)) return "Huawei";
    if (/OPPO|CPH\d/i.test(ua)) return "Oppo";
    if (/vivo|V\d{4}/i.test(ua)) return "Vivo";
    if (/OnePlus/i.test(ua)) return "OnePlus";
    if (/Realme/i.test(ua)) return "Realme";
    if (/Pixel/i.test(ua)) return "Pixel";
    if (/Nokia/i.test(ua)) return "Nokia";
    if (/Infinix/i.test(ua)) return "Infinix";
    if (/Tecno/i.test(ua)) return "Tecno";
    if (/Windows Phone|IEMobile/i.test(ua)) return "Windows Phone";
    if (/Windows NT/i.test(ua)) return "Windows";
    if (/Android/i.test(ua)) return "Android";
    if (/CrOS/i.test(ua)) return "ChromeOS";
    if (/Linux/i.test(ua)) return "Linux";
    return "Autre";
  } catch {
    return null;
  }
}

const STATUS_NOTIF_LABEL: Record<string, string> = {
  commande_creee: "Commande créée",
  verre_commande: "Verre commandé",
  reception_partielle: "Réception partielle",
  verre_recu: "Verre reçu",
  en_montage: "En montage",
  casse_montage: "Casse montage déclarée",
  finalise: "Finalisée",
  en_reception: "En réception",
  reclamation: "Réclamation",
  livree: "Livrée",
};

async function getAgentName(sb: any, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data } = await sb
    .from("personnel")
    .select("name")
    .eq("id", userId)
    .maybeSingle();
  return data?.name ?? null;
}

function notifTypeForStatus(status: string): NotificationType {
  if (status === "casse_montage") return "casse_montage";
  return "transition";
}


export const COMMANDE_TYPES = [
  "vision_loin",
  "vision_pres",
  "double_foyer",
  "progressif",
  "lentilles",
] as const;

export const COMMANDE_STATUSES = [
  "commande_creee",
  "verre_commande",
  "reception_partielle",
  "reclamation",
  "verre_recu",
  "en_montage",
  "casse_montage",
  "finalise",
  "en_reception",
  "livree",
] as const;

export type CommandeStatus = (typeof COMMANDE_STATUSES)[number];
export type AppRole = "admin" | "agent_vente" | "agent_montage" | "imprimeur";

function isMissingOrderedEyeColumn(error: unknown): boolean {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";

  return (
    code === "PGRST204" ||
    code === "42703" ||
    message.includes("eyes_ordered") ||
    message.includes("ordered_eye")
  );
}

async function insertCommandeWithEyeFallback(sb: any, payload: Record<string, unknown>) {
  const attemptPrimary = await sb.from("commandes").insert(payload).select().single();
  if (!attemptPrimary.error) return attemptPrimary;

  // The lentille_type column may not exist yet (migration not applied) — retry without it.
  const primaryMsg = String((attemptPrimary.error as any)?.message ?? "");
  if ("lentille_type" in payload && primaryMsg.includes("lentille_type")) {
    const { lentille_type, ...withoutLentilleType } = payload;
    return insertCommandeWithEyeFallback(sb, withoutLentilleType);
  }

  // date_commande column may not exist yet (migration not applied) — retry without it.
  if ("date_commande" in payload && primaryMsg.includes("date_commande")) {
    const { date_commande, ...withoutDateCommande } = payload;
    return insertCommandeWithEyeFallback(sb, withoutDateCommande);
  }

  if (!isMissingOrderedEyeColumn(attemptPrimary.error)) {
    return attemptPrimary;
  }

  const { eyes_ordered, ...restPayload } = payload;
  const attemptLegacy = await sb
    .from("commandes")
    .insert({ ...restPayload, ordered_eye: eyes_ordered })
    .select()
    .single();
  if (!attemptLegacy.error || !isMissingOrderedEyeColumn(attemptLegacy.error)) {
    return attemptLegacy;
  }

  return sb.from("commandes").insert(restPayload).select().single();
}

async function listCommandesWithEyeFallback(sb: any) {
  const reclamationCols =
    ", reclamation_detail, reclamation_sent_at, reclamation_resolved_at, reclamation_justif_path, casse_justif_path";
  const correctionCols =
    ", od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition";
  const progressiveRel =
    ", progressive:progressive_measurements(ecart_pupillaire_od, ecart_pupillaire_og, hauteur_pupillaire_od, hauteur_pupillaire_og, grand_diametre, hauteur_calibre, pont)";
  const clientsRel =
    ", clients(nom_complet, date_naissance, telephone, whatsapp, mutuelle, mutuelle_autre, cin, email), prescriptions(type, date_prescription), fournisseurs(id, nom, telephone, whatsapp)";
  const deleteCols =
    ", deleted_at, deleted_by, deletion_reason, deletion_caisse_id, status_before_delete";
  const primarySelect =
    "id, numero_commande, monthly_position, status, type, montant, avance, urgent, eyes_ordered, type_verres, od_received_at, og_received_at, created_at, created_by, date_livraison, date_commande, verre_commande_par, client_id, prescription_id, caisse_id, based_on_id, monture_source, monture_marque, monture_client_provided, monture_client_called_at, monture_client_received_at, monture_demande_at, monture_demande_by, reception_client_called_at, casse_eye, casse_note, casse_at, casse_sent_at, casse_resolved_at, finalise_dismissed_at, livraison_via_qr" +
    correctionCols +
    reclamationCols +
    clientsRel +
    progressiveRel;
  const legacySelect =
    "id, numero_commande, monthly_position, status, type, montant, avance, urgent, eyes_ordered:ordered_eye, type_verres, od_received_at, og_received_at, created_at, created_by, date_livraison, date_commande, verre_commande_par, client_id, prescription_id, caisse_id, based_on_id, monture_source, monture_marque, monture_client_provided, monture_client_called_at, monture_client_received_at, monture_demande_at, monture_demande_by, reception_client_called_at, casse_eye, casse_note, casse_at, casse_sent_at, casse_resolved_at, finalise_dismissed_at, livraison_via_qr" +
    correctionCols +
    reclamationCols +
    clientsRel +
    progressiveRel;
  const baseSelect =
    "id, numero_commande, monthly_position, status, type, montant, avance, urgent, type_verres, od_received_at, og_received_at, created_at, created_by, date_livraison, date_commande, verre_commande_par, client_id, prescription_id, caisse_id, based_on_id, monture_source, monture_marque, monture_client_provided, monture_client_called_at, monture_client_received_at, monture_demande_at, monture_demande_by, reception_client_called_at, casse_eye, casse_note, casse_at, casse_sent_at, casse_resolved_at, finalise_dismissed_at, livraison_via_qr" +
    correctionCols +
    reclamationCols +
    clientsRel +
    progressiveRel;




  const runList = async (selectClause: string) => {
    const PAGE = 1000;
    const all: any[] = [];
    for (let from = 0; ; from += PAGE) {
      const res = await sb
        .from("commandes")
        .select(selectClause)
        .is("purged_at", null)
        .order("urgent", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (res.error) return res;
      all.push(...(res.data ?? []));
      if ((res.data ?? []).length < PAGE) break;
    }
    return { data: all, error: null };
  };

  // Try with delete columns first; fall back if migration not applied yet
  const isMissingDeleteCol = (err: unknown) => {
    const m = String((err as any)?.message ?? "");
    return /deleted_at|deletion_caisse_id|deletion_reason|status_before_delete|deleted_by/.test(m);
  };
  const withDelete = (s: string) => s + deleteCols;
  const isMissingCasseResolved = (err: unknown) =>
    /casse_resolved_at/.test(String((err as any)?.message ?? ""));
  const stripCasseResolved = (s: string) => s.replace(", casse_resolved_at", "");
  const isMissingMontureDemande = (err: unknown) =>
    /monture_demande_at|monture_demande_by/.test(String((err as any)?.message ?? ""));
  const stripMontureDemande = (s: string) =>
    s.replace(", monture_demande_at, monture_demande_by", "");
  const isMissingMonthlyPosition = (err: unknown) =>
    /monthly_position/.test(String((err as any)?.message ?? ""));
  const stripMonthlyPosition = (s: string) => s.replace(", monthly_position", "");
  const isMissingFinaliseDismissed = (err: unknown) =>
    /finalise_dismissed_at/.test(String((err as any)?.message ?? ""));
  const stripFinaliseDismissed = (s: string) =>
    s.replace(", finalise_dismissed_at", "");
  const isMissingDateCommande = (err: unknown) =>
    /date_commande/.test(String((err as any)?.message ?? ""));
  const stripDateCommande = (s: string) => s.replace(", date_commande", "");
  const isMissingReclamJustif = (err: unknown) =>
    /reclamation_justif_path/.test(String((err as any)?.message ?? ""));
  const stripReclamJustif = (s: string) =>
    s.replace(", reclamation_justif_path", "");
  const isMissingLivraisonViaQr = (err: unknown) =>
    /livraison_via_qr/.test(String((err as any)?.message ?? ""));
  const stripLivraisonViaQr = (s: string) => s.replace(", livraison_via_qr", "");




  const normalizeProgressive = (res: any) => {
    if (!res || res.error || !Array.isArray(res.data)) return res;
    return {
      ...res,
      data: res.data.map((row: any) => ({
        ...row,
        progressive: Array.isArray(row?.progressive)
          ? row.progressive[0] ?? null
          : row?.progressive ?? null,
      })),
    };
  };

  let primary = await runList(withDelete(primarySelect));
  if (primary.error && isMissingLivraisonViaQr(primary.error)) {
    primary = await runList(stripLivraisonViaQr(withDelete(primarySelect)));
  }
  if (primary.error && isMissingReclamJustif(primary.error)) {
    primary = await runList(stripLivraisonViaQr(stripReclamJustif(withDelete(primarySelect))));
  }
  if (primary.error && isMissingDateCommande(primary.error)) {
    primary = await runList(stripReclamJustif(stripDateCommande(withDelete(primarySelect))));
  }
  if (primary.error && isMissingFinaliseDismissed(primary.error)) {
    primary = await runList(withDelete(stripFinaliseDismissed(primarySelect)));
  }
  if (primary.error && isMissingMonthlyPosition(primary.error)) {
    primary = await runList(stripMonthlyPosition(stripFinaliseDismissed(withDelete(primarySelect))));
  }
  if (primary.error && isMissingMonthlyPosition(primary.error)) {
    primary = await runList(stripMonthlyPosition(withDelete(primarySelect)));
  }
  if (primary.error && isMissingMontureDemande(primary.error)) {
    primary = await runList(stripMonthlyPosition(stripMontureDemande(withDelete(primarySelect))));
  }
  if (primary.error && isMissingDeleteCol(primary.error)) {
    primary = await runList(stripMonthlyPosition(stripMontureDemande(primarySelect)));
  }
  if (primary.error && isMissingCasseResolved(primary.error)) {
    primary = await runList(stripMonthlyPosition(stripMontureDemande(stripCasseResolved(withDelete(primarySelect)))));
    if (primary.error && isMissingDeleteCol(primary.error)) {
      primary = await runList(stripMonthlyPosition(stripMontureDemande(stripCasseResolved(primarySelect))));
    }
  }
  if (!primary.error || !isMissingOrderedEyeColumn(primary.error)) {
    return normalizeProgressive(primary);
  }


  let legacy = await runList(withDelete(legacySelect));
  if (legacy.error && isMissingDateCommande(legacy.error)) {
    legacy = await runList(stripDateCommande(withDelete(legacySelect)));
  }
  if (legacy.error && isMissingMonthlyPosition(legacy.error)) {
    legacy = await runList(stripMonthlyPosition(withDelete(legacySelect)));
  }
  if (legacy.error && isMissingMontureDemande(legacy.error)) {
    legacy = await runList(stripMonthlyPosition(stripMontureDemande(withDelete(legacySelect))));
  }
  if (legacy.error && isMissingDeleteCol(legacy.error)) {
    legacy = await runList(stripMonthlyPosition(stripMontureDemande(legacySelect)));
  }
  if (legacy.error && isMissingCasseResolved(legacy.error)) {
    legacy = await runList(stripMonthlyPosition(stripMontureDemande(stripCasseResolved(withDelete(legacySelect)))));
    if (legacy.error && isMissingDeleteCol(legacy.error)) {
      legacy = await runList(stripMonthlyPosition(stripMontureDemande(stripCasseResolved(legacySelect))));
    }
  }
  if (!legacy.error || !isMissingOrderedEyeColumn(legacy.error)) {
    return normalizeProgressive(legacy);
  }

  let base = await runList(stripMonthlyPosition(stripMontureDemande(baseSelect)));
  if (base.error && isMissingDateCommande(base.error)) {
    base = await runList(stripDateCommande(stripMonthlyPosition(stripMontureDemande(baseSelect))));
  }
  if (base.error) return base;


  return normalizeProgressive({
    ...base,
    data: (base.data ?? []).map((row: any) => ({ ...row, eyes_ordered: "both" })),
  });
}


// Role-based allowed transitions
const TRANSITIONS: Record<AppRole, Record<string, CommandeStatus[]>> = {
  admin: Object.fromEntries(
    COMMANDE_STATUSES.map((s) => [
      s,
      COMMANDE_STATUSES.filter((x) => x !== s) as CommandeStatus[],
    ]),
  ) as Record<string, CommandeStatus[]>,
  agent_vente: {
    commande_creee: ["verre_commande"],
    casse_montage: ["verre_commande"],
    finalise: ["livree"],
    // Legacy : commandes déjà passées par "en_reception" avant suppression
    // de cette étape — on garde la transition pour les pouvoir les livrer.
    en_reception: ["livree"],
  },
  agent_montage: {
    verre_commande: ["finalise", "casse_montage"],
    verre_recu: ["en_montage"],
    en_montage: ["finalise", "casse_montage"],
  },
  imprimeur: {},
};

export function allowedNextStatuses(
  role: AppRole,
  current: CommandeStatus,
  type_vision?: string | null,
): CommandeStatus[] {
  const base = TRANSITIONS[role]?.[current] ?? [];
  if (type_vision === "lentilles") {
    // Lentilles : court-circuite l'étape montage.
    // L'agent de montage marque « Lentilles reçues » (= finalisé) ou déclare
    // une réclamation (via le contrôle qualité).
    if (current === "verre_commande") {
      if (role === "agent_montage") return ["finalise"];
      if (role === "admin") return ["finalise", "verre_recu", "livree"];
      return ["verre_recu"];
    }
    if (current === "verre_recu") return ["livree"];
    if (current === "finalise") return base;
    if (["en_montage", "casse_montage"].includes(current)) return [];
  }
  return base;
}

async function getUserRoles(supabase: any, userId: string): Promise<AppRole[]> {
  const { getEffectiveRoles } = await import("@/lib/server-roles");
  const roles = await getEffectiveRoles(supabase, userId);
  return roles as AppRole[];
}

async function assertAnyRole(
  supabase: any,
  userId: string,
  allowed: readonly AppRole[],
  msg = "Forbidden",
) {
  const roles = await getUserRoles(supabase, userId);
  if (!roles.some((r) => allowed.includes(r))) throw new Error(msg);
  return roles;
}

async function isAddonEnabled(supabase: any, key: string): Promise<boolean> {
  try {
    const { data } = await supabase
      .from("addons_settings")
      .select("enabled")
      .eq("addon_key", key)
      .maybeSingle();
    return Boolean(data?.enabled);
  } catch {
    return false;
  }
}

/**
 * Roles autorisés à gérer les envois fournisseur (réclamation / casse) :
 * admin + agent_vente. L'agent_montage est ajouté lorsque l'addon
 * "autoriser_agent_montage" est activé.
 */
async function allowedFournisseurSenderRoles(
  supabase: any,
): Promise<readonly AppRole[]> {
  const on = await isAddonEnabled(supabase, "autoriser_agent_montage");
  return on
    ? (["admin", "agent_vente", "agent_montage"] as const)
    : (["admin", "agent_vente"] as const);
}

const createInput = z.object({
  client_id: z.string().uuid(),
  prescription_id: z.string().uuid().optional().nullable(),
  fournisseur_id: z.string().uuid().optional().nullable(),
  type: z.enum(COMMANDE_TYPES),
  date_livraison: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  date_commande: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  montant: z.number().min(0).max(99999999),
  avance: z.number().min(0).max(99999999),
  monture_source: z.enum(["boutique", "donnee"]).optional().nullable(),
  monture_marque: z.string().trim().max(255).optional().nullable(),
  monture_client_provided: z.boolean().optional().nullable(),
  type_verres: z.string().trim().max(255).optional().nullable(),
  lentilles: z.string().trim().max(255).optional().nullable(),
  quantite: z.number().int().min(1).max(1000).default(1),
  notes: z.string().trim().max(2000).optional().nullable(),
  urgent: z.boolean().optional().default(false),
  od_sphere: z.number().optional().nullable(),
  od_cylinder: z.number().optional().nullable(),
  od_axe: z.number().int().min(0).max(180).optional().nullable(),
  od_addition: z.number().optional().nullable(),
  og_sphere: z.number().optional().nullable(),
  og_cylinder: z.number().optional().nullable(),
  og_axe: z.number().int().min(0).max(180).optional().nullable(),
  og_addition: z.number().optional().nullable(),
  eyes_ordered: z.enum(["both", "od", "og"] as const, {
    message: "Veuillez sélectionner les yeux à commander",
  }),

  lentille_type: z.enum(["origine", "spherique"]).optional().nullable(),
  based_on_id: z.string().uuid().optional().nullable(),
  rdv_duree_mois: z.number().int().refine((n) => [3, 6, 9, 12].includes(n)).optional().nullable(),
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
}).refine((d) => d.avance <= d.montant, {
  message: "L'avance ne peut pas être supérieure au montant total",
  path: ["avance"],
});



export const createCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => createInput.parse(input))
  .handler(async ({ data, context }) => {
    const roles = await assertAnyRole(
      context.supabase,
      context.userId,
      ["agent_vente"],
      "Forbidden: création réservée aux agents de vente",
    );
    // La duplication (basée sur une commande existante) est réservée aux agents de vente.
    if (data.based_on_id && !roles.includes("agent_vente")) {
      throw new Error("Forbidden: la duplication est réservée aux agents de vente");
    }

    // Require an open caisse
    const { data: openCaisse, error: caisseErr } = await context.supabase
      .from("caisses")
      .select("id")
      .eq("status", "open")
      .maybeSingle();
    if (caisseErr) throw new Error(caisseErr.message);
    if (!openCaisse) throw new Error("Impossible de créer une commande sans caisse ouverte");

    const sb = context.supabase as any;

    // Garde anti-doublon : si une commande identique vient d'être créée par le
    // même utilisateur (double-clic, re-soumission réseau, refresh), on renvoie
    // la commande existante au lieu d'en créer une seconde.
    try {
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data: recent } = await sb
        .from("commandes")
        .select("*")
        .eq("client_id", data.client_id)
        .eq("type", data.type)
        .eq("created_by", context.userId)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(10);
      const dup = (recent ?? []).find(
        (r: any) =>
          Number(r.montant) === Number(data.montant) &&
          Number(r.avance) === Number(data.avance) &&
          // Une duplication ne doit jamais être confondue avec sa source
          // ni avec une commande sans le même based_on_id.
          (r.based_on_id ?? null) === (data.based_on_id ?? null) &&
          r.id !== data.based_on_id &&
          !r.deleted_at,
      );
      if (dup) return dup;
    } catch {
      // en cas d'échec de la vérification, on continue normalement
    }

    const { data: created, error } = await insertCommandeWithEyeFallback(sb, {
      client_id: data.client_id,
      prescription_id: data.prescription_id ?? null,
      fournisseur_id: data.fournisseur_id ?? null,
      caisse_id: openCaisse.id,
      type: data.type,
      date_livraison: data.date_livraison ?? null,
      date_commande: data.date_commande ?? new Date().toISOString().slice(0, 10),
      montant: data.montant,
      avance: data.avance,
      monture_source: data.monture_source ?? null,
      monture_marque: data.monture_marque ?? null,
      monture_client_provided:
        data.monture_source === "donnee"
          ? data.monture_client_provided ?? false
          : null,
      type_verres: data.type_verres ?? null,
      lentilles: data.lentilles ?? null,
      quantite: data.quantite,
      notes: data.notes ?? null,
      urgent: data.urgent ?? false,
      od_sphere: data.od_sphere ?? null,
      od_cylinder: data.od_cylinder ?? null,
      od_axe: data.od_axe ?? null,
      od_addition: data.od_addition ?? null,
      og_sphere: data.og_sphere ?? null,
      og_cylinder: data.og_cylinder ?? null,
      og_axe: data.og_axe ?? null,
      og_addition: data.og_addition ?? null,
      eyes_ordered: data.eyes_ordered,
      lentille_type: data.type === "lentilles" ? data.lentille_type ?? "origine" : null,
      based_on_id: data.based_on_id ?? null,
      rdv_duree_mois: data.rdv_duree_mois ?? 12,
      status: "commande_creee",
      created_by: context.userId,
    });
    if (error) throw new Error(error.message);

    // Log history (initial creation)
    await (sb.from("order_history") as any).insert({
      commande_id: created.id,
      old_status: null,
      new_status: "commande_creee",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    const needsProgressive =
      data.type === "progressif" ||
      data.type === "vision_loin" ||
      data.type === "vision_pres" ||
      data.type === "double_foyer";
    if (needsProgressive && data.progressive) {
      await sb.from("progressive_measurements").insert({
        commande_id: created.id,
        ...data.progressive,
      });
      // Backfill client's EP if missing
      const { data: cli } = await sb
        .from("clients")
        .select("ep_od, ep_og")
        .eq("id", data.client_id)
        .maybeSingle();
      if (cli) {
        const patch: Record<string, number> = {};
        if ((cli.ep_od == null) && data.progressive.ecart_pupillaire_od != null) {
          patch.ep_od = data.progressive.ecart_pupillaire_od;
        }
        if ((cli.ep_og == null) && data.progressive.ecart_pupillaire_og != null) {
          patch.ep_og = data.progressive.ecart_pupillaire_og;
        }
        if (Object.keys(patch).length > 0) {
          await sb.from("clients").update(patch).eq("id", data.client_id);
        }
      }
    }

    return created;
  });
async function readHistoryByIds(
  sb: any,
  ids: string[],
  columns: string,
  statuses: string[],
): Promise<any[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
  const results = await Promise.all(
    chunks.map(async (slice) => {
      const out: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb
          .from("order_history")
          .select(columns)
          .in("new_status", statuses)
          .in("commande_id", slice)
          .order("changed_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        out.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    }),
  );
  return results.flat();
}
export const listCommandes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const roles = await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
      "imprimeur",
    ]);
	const __t0 = Date.now();
    const sb = context.supabase as any;
    const { data, error } = await listCommandesWithEyeFallback(sb);
	   

        if (error) {
      console.error("[perf] ERREUR lecture commandes:", JSON.stringify(error));
      throw new Error(error.message);
    }
    const rawRows = data ?? [];
	    console.log("[perf] commandes", Date.now() - __t0, "ms");

    // Recalculer le vrai reste pour chaque commande (montant - avance - Σversements)
    // Fetch all versements par lots + pagination (PostgREST plafonne à 1000 lignes)
    console.log("[perf] versements", Date.now() - __t0, "ms");   
   const commandeIds = rawRows.map((r: any) => r.id);
    let versementsMap: Record<string, number> = {};
     if (commandeIds.length > 0) {
      const CHUNK = 200;
      const PAGE = 1000;
      const readChunk = async (ids: string[]) => {
        const out: any[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data: allVers, error: vErr } = await sb
            .from("versements")
            .select("commande_id, amount")
            .in("commande_id", ids)
            .order("id", { ascending: true })
            .range(from, from + PAGE - 1);
          if (vErr) throw new Error(vErr.message);
          out.push(...(allVers ?? []));
          if (!allVers || allVers.length < PAGE) break;
        }
        return out;
      };
      const chunks: string[][] = [];
      for (let i = 0; i < commandeIds.length; i += CHUNK) {
        chunks.push(commandeIds.slice(i, i + CHUNK));
      }
      const results = await Promise.all(chunks.map(readChunk));
      for (const list of results) {
        for (const v of list) {
          if (!v.commande_id) continue;
          versementsMap[v.commande_id] =
            (versementsMap[v.commande_id] ?? 0) + Number(v.amount);
        }
      }
    }

    const rows = rawRows.map((r: any) => ({
      ...r,
      reste: Math.max(
        0,
        Number(r.montant) - Number(r.avance) - (versementsMap[r.id] ?? 0),
      ),
      total_avance: Number(r.avance) + (versementsMap[r.id] ?? 0),
    }));

    // Fetch real finalization/delivery dates from order_history.
    const livreeIds = rows
      .filter((r: any) => r.status === "livree")
      .map((r: any) => r.id);
    const finalizableIds = rows
      .filter((r: any) =>
        ["finalise", "en_reception", "livree"].includes(String(r.status)),
      )
      .map((r: any) => r.id);
    const verreCommandeIds = rows
      .filter((r: any) => r.status === "verre_commande")
      .map((r: any) => r.id);
    const deliveredMap: Record<string, string> = {};
    if (livreeIds.length > 0) {
      const { data: oh } = await sb
        .from("order_history")
        .select("commande_id, changed_at, new_status")
        .eq("new_status", "livree")
        .in("commande_id", livreeIds)
        .order("changed_at", { ascending: false });
      for (const h of oh ?? []) {
        if (!deliveredMap[h.commande_id]) {
          deliveredMap[h.commande_id] = h.changed_at;
        }
      }
    }
    const finalizedMap: Record<string, string> = {};
    if (finalizableIds.length > 0) {
      const { data: oh } = await sb
        .from("order_history")
        .select("commande_id, changed_at, new_status")
        .eq("new_status", "finalise")
        .in("commande_id", finalizableIds)
        .order("changed_at", { ascending: false });
      for (const h of oh ?? []) {
        if (!finalizedMap[h.commande_id]) {
          finalizedMap[h.commande_id] = h.changed_at;
        }
      }
    }
    const verreCommandeAtMap: Record<string, string> = {};
    const verreCommandeJustifMap: Record<string, string | null> = {};
    // Toutes les photos justificatives « verre commandé » : la principale
    // (row new_status = "verre_commande") + les supplémentaires
    // (rows new_status = "verre_commande_justif", une par photo).
    const verreCommandeJustifPathsMap: Record<string, string[]> = {};
    if (verreCommandeIds.length > 0) {
      let oh: any[] | null = null;
      const res = await sb
        .from("order_history")
        .select("commande_id, changed_at, justif_path, new_status")
        .in("new_status", ["verre_commande", "verre_commande_justif"])
        .in("commande_id", verreCommandeIds)
        .order("changed_at", { ascending: true });
      if (res.error && /justif_path/.test(String(res.error.message ?? ""))) {
        const fb = await sb
          .from("order_history")
          .select("commande_id, changed_at, new_status")
          .in("new_status", ["verre_commande", "verre_commande_justif"])
          .in("commande_id", verreCommandeIds)
          .order("changed_at", { ascending: true });
        oh = fb.data ?? [];
      } else {
        oh = res.data ?? [];
      }
      for (const h of oh ?? []) {
        if (h.new_status === "verre_commande") {
          // Dernière action « verre commandé » (ordre ascendant → écrase)
          verreCommandeAtMap[h.commande_id] = h.changed_at;
          verreCommandeJustifMap[h.commande_id] = h.justif_path ?? null;
        }
        if (h.justif_path) {
          const list = (verreCommandeJustifPathsMap[h.commande_id] ??= []);
          if (!list.includes(h.justif_path)) list.push(h.justif_path);
        }
      }
    }
	    console.log("[perf] historique", Date.now() - __t0, "ms");
    for (const r of rows) {
      (r as any).delivered_at = deliveredMap[r.id] ?? null;
      (r as any).finalized_at =
        finalizedMap[r.id] ?? (r.status === "finalise" ? r.created_at : null);
      (r as any).verre_commande_at = verreCommandeAtMap[r.id] ?? null;
      (r as any).verre_commande_justif_path =
        verreCommandeJustifMap[r.id] ?? null;
      (r as any).verre_commande_justif_paths =
        verreCommandeJustifPathsMap[r.id] ?? [];
    }

    // Enrichir avec le nom de l'agent créateur (created_by_name) et du
    // supprimant (deleted_by_name)
    const personIds = Array.from(
      new Set(
        rows
          .flatMap((r: any) => [r.created_by, r.deleted_by])
          .filter(Boolean),
      ),
    ) as string[];
    if (personIds.length > 0) {
      const { data: agents } = await sb
        .from("personnel")
        .select("id, name")
        .in("id", personIds);
      const agentMap: Record<string, string> = {};
      for (const a of agents ?? []) agentMap[a.id] = a.name;
      for (const r of rows) {
        (r as any).created_by_name = r.created_by ? agentMap[r.created_by] ?? null : null;
        (r as any).deleted_by_name = r.deleted_by ? agentMap[r.deleted_by] ?? null : null;
      }
    } else {
      for (const r of rows) {
        (r as any).created_by_name = null;
        (r as any).deleted_by_name = null;
      }
    }

    const isAdmin = roles.includes("admin");
    const isMontageOnly =
      roles.includes("agent_montage") &&
      !isAdmin &&
      !roles.includes("agent_vente");
    const isVenteOnly =
      roles.includes("agent_vente") &&
      !isAdmin &&
      !roles.includes("agent_montage");

    // Agent_vente : ne voit que ses propres commandes
    let scopedRows = rows;
    if (isVenteOnly) {
      scopedRows = rows.filter((r: any) => r.created_by === context.userId);
    }

    if (!isMontageOnly) return scopedRows;

    const VISIBLE: CommandeStatus[] = [
      "verre_commande",
      "reception_partielle",
      "reclamation",
      "verre_recu",
      "en_montage",
      "finalise",
      "en_reception",
      "casse_montage",
      "livree",
    ];
    return rows.filter((r: any) => VISIBLE.includes(r.status));
  });


export const getCommande = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
      "imprimeur",
    ]);
    // Lecture via RLS élargie : tout rôle interne peut SELECT toutes les
    // commandes (migration prescriptions_commandes_select_all_internal.sql).
	   
		   
    const sb = context.supabase as any;

    const { data: row, error } = await sb
      .from("commandes")
      .select(
        "*, clients(id, nom_complet, date_naissance, telephone, whatsapp, mutuelle, mutuelle_autre, ep_od, ep_og), prescriptions(*), fournisseurs(id, nom, telephone, whatsapp), caisses!commandes_caisse_id_fkey(id, label, opened_at, status)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Commande introuvable");


    let historyRaw: any[] | null = null;
    let histErr: any = null;
    {
      const hres = await sb
        .from("order_history")
        .select("id, old_status, new_status, changed_at, changed_by, justif_path, device")
        .eq("commande_id", data.id)
        .order("changed_at", { ascending: false });
      if (hres.error && /device|justif_path/.test(String(hres.error.message ?? ""))) {
        // Fallback for DBs without one of the newer optional columns.
        const fallback = await sb
          .from("order_history")
          .select("id, old_status, new_status, changed_at, changed_by")
          .eq("commande_id", data.id)
          .order("changed_at", { ascending: false });
        historyRaw = (fallback.data ?? []).map((h: any) => ({
          ...h,
          justif_path: null,
          device: null,
        }));
        histErr = fallback.error;
      } else {
        historyRaw = hres.data;
        histErr = hres.error;
      }
    }
    const changerIds = Array.from(
      new Set((historyRaw ?? []).map((h: any) => h.changed_by).filter(Boolean)),
    );
    let personnelMap: Record<string, { name: string; email: string }> = {};
    if (changerIds.length) {
      const { data: people } = await sb
        .from("personnel")
        .select("id, name, email")
        .in("id", changerIds);
      personnelMap = Object.fromEntries(
        (people ?? []).map((p: any) => [p.id, { name: p.name, email: p.email }]),
      );
    }

    // Collect all justif paths (commande + history) and produce signed URLs
    const justifPaths = new Set<string>();
    const rowJustif = (row as any).reclamation_justif_path as string | null | undefined;
    if (rowJustif) justifPaths.add(rowJustif);
    const rowCasseJustif = (row as any).casse_justif_path as string | null | undefined;
    if (rowCasseJustif) justifPaths.add(rowCasseJustif);
    for (const h of historyRaw ?? []) {
      if (h.justif_path) justifPaths.add(h.justif_path);
    }
    let signedMap: Record<string, string> = {};
    if (justifPaths.size > 0) {
      const { data: signed } = await sb.storage
        .from("correction-annexes")
        .createSignedUrls(Array.from(justifPaths), 3600);
      for (const item of signed ?? []) {
        if (item.path && item.signedUrl) signedMap[item.path] = item.signedUrl;
      }
    }

    const history = (historyRaw ?? []).map((h: any) => ({
      ...h,
      personnel: h.changed_by ? personnelMap[h.changed_by] ?? null : null,
      justif_url: h.justif_path ? signedMap[h.justif_path] ?? null : null,
    }));
    if (histErr) throw new Error(histErr.message);
    const reclamation_justif_url = rowJustif ? signedMap[rowJustif] ?? null : null;
    const casse_justif_url = rowCasseJustif ? signedMap[rowCasseJustif] ?? null : null;

    let progressive: any = null;
    if (
      row.type === "progressif" ||
      row.type === "vision_loin" ||
      row.type === "vision_pres" ||
      row.type === "double_foyer"
    ) {
      const { data: pm } = await sb
        .from("progressive_measurements")
        .select("*")
        .eq("commande_id", data.id)
        .maybeSingle();
      progressive = pm ?? null;
    }

    let based_on: { id: string; numero_commande: string | null } | null = null;
    if ((row as any).based_on_id) {
      const { data: src } = await sb
        .from("commandes")
        .select("id, numero_commande")
        .eq("id", (row as any).based_on_id)
        .maybeSingle();
      based_on = src ?? null;
    }

    let created_by_personnel: { name: string; email: string } | null = null;
    if ((row as any).created_by) {
      const { data: creator } = await sb
        .from("personnel")
        .select("name, email")
        .eq("id", (row as any).created_by)
        .maybeSingle();
      created_by_personnel = creator ?? null;
    }

    const { data: versementsRows } = await sb
      .from("versements")
      .select("id, amount, created_at")
      .eq("commande_id", data.id)
      .order("created_at", { ascending: true });

    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    const is_owner = isAdmin || (row as any).created_by === context.userId;

    return {
      ...row,
      eyes_ordered: (row as any).eyes_ordered ?? (row as any).ordered_eye ?? null,
      history: history ?? [],
      progressive,
      based_on,
      created_by_personnel,
      reclamation_justif_url,
      casse_justif_url,
      versements: versementsRows ?? [],
      is_owner,

    };
  });

/**
 * Résout une commande scannée via QR : vérifie qu'elle existe, retourne
 * le propriétaire et un drapeau d'autorisation (admin ou créateur).
 */
export const resolveScannedCommande = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: row, error } = await sb
      .from("commandes")
      .select("id, numero_commande, status, created_by")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return { found: false as const };
    const { isAdminUser, getEffectiveRoles } = await import("@/lib/server-roles");
    const [isAdmin, roles] = await Promise.all([
      isAdminUser(context.supabase, context.userId),
      getEffectiveRoles(context.supabase, context.userId),
    ]);
    // L'agent de montage travaille sur toutes les commandes : le scan QR lui
    // ouvre la fiche/ligne quel que soit l'agent de vente créateur.
    const isMontage = roles.includes("agent_montage");
    const isOwner = row.created_by === context.userId;
    const authorized = isAdmin || isMontage || isOwner;
    let owner_name: string | null = null;
    if (!authorized && row.created_by) {
      const { data: p } = await sb
        .from("personnel")
        .select("name")
        .eq("id", row.created_by)
        .maybeSingle();
      owner_name = p?.name ?? null;
    }
    return {
      found: true as const,
      id: row.id as string,
      numero_commande: row.numero_commande as string | null,
      status: row.status as CommandeStatus,
      authorized,
      owner_name,
    };
  });

/**
 * Résout un reçu groupé scanné : autorisé si admin ou si l'utilisateur est
 * le créateur de toutes les commandes du groupe.
 */
export const resolveScannedGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: rows, error } = await sb
      .from("commandes")
      .select("id, created_by")
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) return { found: false as const };
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    const foreign = rows.find((r: any) => r.created_by !== context.userId);
    let owner_name: string | null = null;
    if (!isAdmin && foreign?.created_by) {
      const { data: p } = await sb
        .from("personnel")
        .select("name")
        .eq("id", foreign.created_by)
        .maybeSingle();
      owner_name = p?.name ?? null;
    }
    return {
      found: true as const,
      authorized: isAdmin || !foreign,
      owner_name,
    };
  });



export const changeCommandeStatus = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        new_status: z.enum(COMMANDE_STATUSES),
        casse_eye: z.enum(["od", "og", "both"]).optional().nullable(),
        casse_note: z.string().trim().max(2000).optional().nullable(),
        /** Nom de la personne qui a commandé le verre (statut "verre_commande"). */
        commande_par: z.string().trim().max(120).optional().nullable(),
        justif: z
          .object({
            name: z.string().min(1).max(255),
            type: z.string().min(1).max(100),
            size: z.number().int().min(0).max(5 * 1024 * 1024),
            base64: z.string().min(1),
          })
          .optional()
          .nullable(),
        /** Plusieurs photos justificatives (statut "verre_commande"). */
        justifs: z
          .array(
            z.object({
              name: z.string().min(1).max(255),
              type: z.string().min(1).max(100),
              size: z.number().int().min(0).max(5 * 1024 * 1024),
              base64: z.string().min(1),
            }),
          )
          .max(10)
          .optional()
          .nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const roles = await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);

    const sb = context.supabase as any;
    const { data: current, error: curErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, type, monture_source, monture_client_provided, monture_client_received_at, eyes_ordered, od_received_at, og_received_at, reclamation_detail, reclamation_sent_at, reclamation_resolved_at, casse_eye, casse_at, casse_resolved_at, clients(nom_complet)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (curErr) throw new Error(curErr.message);
    if (!current) throw new Error("Commande introuvable");

    if (current.status === data.new_status) {
      return current;
    }


    const allowed = new Set<CommandeStatus>();
    for (const r of roles) {
      for (const s of allowedNextStatuses(r, current.status as CommandeStatus, (current as any).type)) {
        allowed.add(s);
      }
    }
    if (!allowed.has(data.new_status)) {
      throw new Error("Transition de statut non autorisée pour votre rôle");
    }

    const needsClientFrame =
      current.monture_source === "donnee" && current.monture_client_provided !== true;

    if (
      data.new_status === "en_montage" &&
      needsClientFrame &&
      !current.monture_client_received_at
    ) {
      throw new Error(
        "Impossible de démarrer le montage : monture client non encore reçue.",
      );
    }

    if (
      data.new_status === "finalise" &&
      needsClientFrame &&
      !current.monture_client_received_at
    ) {
      throw new Error(
        "Impossible de finaliser : monture client non encore reçue.",
      );
    }

    if (data.new_status === "casse_montage" && !data.casse_eye) {
      throw new Error("Préciser l'œil cassé pour déclarer une casse au montage.");
    }

    const nowIso = new Date().toISOString();
    const update: Record<string, any> = { status: data.new_status };
    if (data.new_status === "verre_commande") {
      const nom = (data.commande_par ?? "").trim();
      if (!nom) {
        throw new Error("Indiquez le nom de la personne qui a commandé le verre.");
      }
      update.verre_commande_par = nom;
    }
    // Photos justificatives optionnelles attachées à l'action « Commandé ».
    let statusJustifPath: string | null = null;
    const extraJustifPaths: string[] = [];
    if (data.new_status === "verre_commande") {
      const justifFiles = [
        ...(data.justifs ?? []),
        ...(data.justif ? [data.justif] : []),
      ].slice(0, 10);
      for (const jf of justifFiles) {
        const ext = jf.name.split(".").pop() ?? "jpg";
        const unique = `${crypto.randomUUID()}.${ext}`;
        const filePath = `verre-commande/${data.id}/${unique}`;
        const buffer = Buffer.from(jf.base64, "base64");
        const { error: upErr } = await sb.storage
          .from("correction-annexes")
          .upload(filePath, buffer, {
            contentType: jf.type,
            upsert: false,
          });
        if (upErr) {
          console.error("verre_commande justif upload failed", upErr);
          continue;
        }
        if (!statusJustifPath) {
          statusJustifPath = filePath;
        } else {
          extraJustifPaths.push(filePath);
        }
      }
      // Photos justificatives optionnelles — aucune n'est exigée pour « Commandé ».
    }
    let casseJustifPath: string | null = null;
    if (data.new_status === "casse_montage") {
      update.casse_eye = data.casse_eye;
      update.casse_note = data.casse_note ?? null;
      update.casse_at = nowIso;
      update.casse_by = context.userId;
      // Nouveau cycle de casse : réinitialiser les marqueurs d'envoi/résolution
      // pour que le bouton "Marquer la casse envoyée" réapparaisse et que la
      // commande ressorte comme "en problème" tant que ce nouveau cycle n'est
      // pas traité.
      update.casse_sent_at = null;
      update.casse_sent_by = null;
      update.casse_resolved_at = null;
      update.casse_resolved_by = null;
      update.casse_justif_path = null;
      if (data.justif) {
        const ext = data.justif.name.split(".").pop() ?? "jpg";
        const unique = `${crypto.randomUUID()}.${ext}`;
        const filePath = `casse/${data.id}/${unique}`;
        const buffer = Buffer.from(data.justif.base64, "base64");
        const { error: upErr } = await sb.storage
          .from("correction-annexes")
          .upload(filePath, buffer, {
            contentType: data.justif.type,
            upsert: false,
          });
        if (upErr) {
          console.error("casse justif upload failed", upErr);
        } else {
          casseJustifPath = filePath;
          update.casse_justif_path = filePath;
        }
      }
    }
    // Saut direct verre_commande → finalise (flux agent_montage simplifié)
    // : marquer les verres comme reçus pour cohérence des données.
    if (
      data.new_status === "finalise" &&
      current.status === "verre_commande"
    ) {
      const eyes = (current.eyes_ordered ?? "both") as "od" | "og" | "both";
      if ((eyes === "both" || eyes === "od") && !current.od_received_at) {
        update.od_received_at = nowIso;
      }
      if ((eyes === "both" || eyes === "og") && !current.og_received_at) {
        update.og_received_at = nowIso;
      }
    }
    const clearsActiveProblems = ["finalise", "en_reception", "livree"].includes(
      data.new_status,
    );

    // Auto-résolution réclamation dès que la commande est finalisée ou passée après finalisation :
    // une commande qui avait une réclamation active ne doit plus apparaître "en problème".
    if (
      clearsActiveProblems &&
      current.reclamation_detail &&
      !current.reclamation_resolved_at
    ) {
      update.reclamation_resolved_at = nowIso;
      update.reclamation_resolved_by = context.userId;
    }
    // Auto-résolution casse montage dès que la commande est finalisée ou passée après finalisation :
    // une commande issue de "casse_montage" ne doit plus apparaître "en problème" une fois finalisée.
    if (
      clearsActiveProblems &&
      current.casse_eye &&
      current.casse_at &&
      !current.casse_resolved_at
    ) {
      update.casse_resolved_at = nowIso;
      update.casse_resolved_by = context.userId;
    }
    // Transitioning to verre_recu marks both eyes as received (if applicable).
    let secondEye: "od" | "og" | null = null;
    if (data.new_status === "verre_recu") {
      const eyes = (current.eyes_ordered ?? "both") as "od" | "og" | "both";
      if (eyes === "both" || eyes === "od") {
        if (!current.od_received_at) {
          update.od_received_at = nowIso;
          if (current.status === "reception_partielle" && !current.od_received_at) secondEye = "od";
        }
      }
      if (eyes === "both" || eyes === "og") {
        if (!current.og_received_at) {
          update.og_received_at = nowIso;
          if (current.status === "reception_partielle" && !current.og_received_at) secondEye = "og";
        }
      }
    }

    let updated: any = null;
    {
      const res = await sb
        .from("commandes")
        .update(update)
        .eq("id", data.id)
        .select()
        .single();
      if (res.error && /casse_justif_path/.test(String(res.error.message ?? ""))) {
        const { casse_justif_path: _drop, ...rest } = update;
        const retry = await sb
          .from("commandes")
          .update(rest)
          .eq("id", data.id)
          .select()
          .single();
        if (retry.error) throw new Error(retry.error.message);
        updated = retry.data;
      } else if (res.error) {
        throw new Error(res.error.message);
      } else {
        updated = res.data;
      }
    }

    const mainHistRow: Record<string, any> = {
      commande_id: data.id,
      old_status: current.status,
      new_status: data.new_status,
      changed_by: context.userId,
      device: getDeviceLabel(),
      justif_path: statusJustifPath,
    };
    const mIns = await (sb.from("order_history") as any).insert(mainHistRow);
    if (mIns.error && /justif_path/.test(String(mIns.error.message ?? ""))) {
      delete mainHistRow.justif_path;
      await (sb.from("order_history") as any).insert(mainHistRow);
    }

    // Photos justificatives supplémentaires « Verre commandé » : une ligne
    // d'historique par photo (pseudo-statut dédié, affiché comme justificatif).
    for (const p of extraJustifPaths) {
      const extraRow: Record<string, any> = {
        commande_id: data.id,
        old_status: null,
        new_status: "verre_commande_justif",
        changed_by: context.userId,
        device: getDeviceLabel(),
        justif_path: p,
      };
      const eIns = await (sb.from("order_history") as any).insert(extraRow);
      if (eIns.error && /justif_path/.test(String(eIns.error.message ?? ""))) {
        delete extraRow.justif_path;
        await (sb.from("order_history") as any).insert(extraRow);
      }
    }

    // Auto-complete any pending "commander au fournisseur" reminders once
    // the commande actually reaches verre_commande.
    if (data.new_status === "verre_commande") {
      try {
        await (sb.from("fournisseur_order_reminders") as any)
          .update({ completed_at: new Date().toISOString() })
          .eq("commande_id", data.id)
          .is("completed_at", null);
      } catch {
        /* non-blocking */
      }
    }

    if (data.new_status === "casse_montage") {
      const eyeKey =
        data.casse_eye === "od"
          ? "monture_casse_od"
          : data.casse_eye === "og"
          ? "monture_casse_og"
          : "monture_casse_both";
      const casseHistRow: Record<string, any> = {
        commande_id: data.id,
        old_status: data.casse_note ? data.casse_note.slice(0, 500) : null,
        new_status: eyeKey,
        changed_by: context.userId,
        device: getDeviceLabel(),
        justif_path: casseJustifPath,
      };
      const cIns = await (sb.from("order_history") as any).insert(casseHistRow);
      if (cIns.error && /justif_path/.test(String(cIns.error.message ?? ""))) {
        delete casseHistRow.justif_path;
        await (sb.from("order_history") as any).insert(casseHistRow);
      }
    }

    if (data.new_status === "verre_recu" && needsClientFrame) {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: "monture_client_attendue",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
    }

    if (data.new_status === "verre_recu" && secondEye) {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: secondEye === "od" ? "reception_complete_od" : "reception_complete_og",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
    }

    if (data.new_status === "finalise" || data.new_status === "en_reception") {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: "reception_client_attendu",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
    }


    // Notification (best-effort)
    {
      const agentName = await getAgentName(sb, context.userId);
      await insertNotification(sb, {
        commande_id: data.id,
        type: notifTypeForStatus(data.new_status),
        numero_commande: current.numero_commande ?? null,
        client_nom: (current as any).clients?.nom_complet ?? null,
        label:
          (current as any).type === "lentilles" && data.new_status === "finalise"
            ? "Lentilles reçues"
            : STATUS_NOTIF_LABEL[data.new_status] ?? data.new_status,
        agent_name: agentName,
        user_id: context.userId,
      });
    }

    // Envoi automatique WhatsApp (addon) — best effort, jamais bloquant.
    if (data.new_status === "finalise") {
      try {
        const { sendFinaliseWhatsapp } = await import("@/lib/whatsapp-auto.server");
        await sendFinaliseWhatsapp(sb, data.id);
      } catch {
        /* addon indisponible : on ignore */
      }
    }

    return updated;
  });



// ============================================================
// Contrôle qualité à la réception verre + réclamation fournisseur
// ============================================================

const RECLAMATION_STATES = ["correct", "manquant", "errone"] as const;
type ReclamationState = (typeof RECLAMATION_STATES)[number];

function summarizeReclamation(
  detail: { od?: ReclamationState | null; og?: ReclamationState | null },
  meta?: { numero_commande?: string | null; created_at?: string | null },
): string {
  const parts: string[] = [];
  if (detail.od === "manquant") parts.push("OD manquant");
  if (detail.od === "errone") parts.push("OD erroné");
  if (detail.og === "manquant") parts.push("OG manquant");
  if (detail.og === "errone") parts.push("OG erroné");
  const problem = parts.join(" · ");
  const ref = meta?.numero_commande ?? null;
  const dateStr = meta?.created_at
    ? new Date(meta.created_at).toLocaleDateString("fr-FR")
    : null;
  const prefix = [ref, dateStr ? `créée le ${dateStr}` : null]
    .filter(Boolean)
    .join(" — ");
  return prefix ? `${prefix} : ${problem}` : problem;
}

export const submitQualityCheck = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        checks: z.object({
          od: z.enum(RECLAMATION_STATES).optional().nullable(),
          og: z.enum(RECLAMATION_STATES).optional().nullable(),
        }),
        justif: z
          .object({
            name: z.string().min(1).max(255),
            type: z.string().min(1).max(100),
            size: z.number().int().min(0).max(5 * 1024 * 1024),
            base64: z.string().min(1),
          })
          .optional()
          .nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, status, type, eyes_ordered, casse_eye, casse_at, casse_resolved_at, od_received_at, og_received_at, numero_commande, created_at, reclamation_detail, reclamation_sent_at, reclamation_resolved_at",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    // Lentilles : agent_vente est autorisé (l'agent montage ne voit pas les lentilles).
    // Lunettes : reste admin / agent_montage.
    const allowedRoles: AppRole[] =
      (cur as any).type === "lentilles"
        ? ["admin", "agent_vente", "agent_montage"]
        : ["admin", "agent_montage"];
    const callerRoles = await assertAnyRole(
      context.supabase,
      context.userId,
      allowedRoles,
    );
    // Flux agent_montage simplifié : si tout est OK, on conserve le statut
    // "verre_commande" pour rester sur les 3 actions (Réclamation / Casse /
    // Finalisé). Comportement admin/agent_vente inchangé.
    const isMontageOnly =
      callerRoles.includes("agent_montage") && !callerRoles.includes("admin");
    if (cur.status !== "verre_commande") {
      throw new Error(
        "Le contrôle qualité n'est possible qu'au statut « Verre commandé ».",
      );
    }

// Déterminer les yeux concernés (cas casse partielle ou réclamation active)
const eyes = (cur.eyes_ordered ?? "both") as "both" | "od" | "og";
const reclamationDetail = cur.reclamation_detail as
  | { od?: ReclamationState | null; og?: ReclamationState | null }
  | null;
const hasActiveReclamation =
  reclamationDetail &&
  !cur.reclamation_resolved_at &&
  (reclamationDetail.od === "manquant" || reclamationDetail.od === "errone" ||
   reclamationDetail.og === "manquant" || reclamationDetail.og === "errone");
let checkOD: boolean;
let checkOG: boolean;
if (hasActiveReclamation) {
  checkOD = reclamationDetail.od === "manquant" || reclamationDetail.od === "errone";
  checkOG = reclamationDetail.og === "manquant" || reclamationDetail.og === "errone";
} else {
  const casseOnly =
    cur.casse_eye && cur.casse_eye !== "both" ? (cur.casse_eye as "od" | "og") : null;
  checkOD = casseOnly ? casseOnly === "od" : eyes === "both" || eyes === "od";
  checkOG = casseOnly ? casseOnly === "og" : eyes === "both" || eyes === "og";
}

    const odState = checkOD ? (data.checks.od ?? null) : null;
    const ogState = checkOG ? (data.checks.og ?? null) : null;

    if (checkOD && !odState) throw new Error("État OD requis");
    if (checkOG && !ogState) throw new Error("État OG requis");

    const allCorrect =
      (!checkOD || odState === "correct") && (!checkOG || ogState === "correct");

    const nowIso = new Date().toISOString();
    const update: Record<string, any> = {};

    if (allCorrect) {
      // Tout est OK → passage normal au statut verre_recu sauf pour
      // agent_montage qui conserve verre_commande (flux simplifié).
      if (!isMontageOnly) {
        update.status = "verre_recu";
        if (checkOD && !cur.od_received_at) update.od_received_at = nowIso;
        if (checkOG && !cur.og_received_at) update.og_received_at = nowIso;
      }
      update.reclamation_detail = null;
      update.reclamation_sent_at = null;
      update.reclamation_sent_by = null;
      update.reclamation_resolved_at = null;
      update.reclamation_resolved_by = null;
      // Auto-résolution casse si une casse active existait sur cette commande
      if (cur.casse_eye && cur.casse_at && !cur.casse_resolved_at) {
        update.casse_resolved_at = nowIso;
        update.casse_resolved_by = context.userId;
      }
    } else {
      // Au moins un problème → passer en reclamation avec reclamation_detail
      const detail: Record<string, ReclamationState> = {};
      if (checkOD && odState) detail.od = odState;
      if (checkOG && ogState) detail.og = ogState;
      update.status = "reclamation";
      update.reclamation_detail = detail;
      update.reclamation_sent_at = null;
      update.reclamation_sent_by = null;
      update.reclamation_resolved_at = null;
      update.reclamation_resolved_by = null;
      // Marquer comme reçus uniquement les verres "correct"
      if (checkOD && odState === "correct" && !cur.od_received_at)
        update.od_received_at = nowIso;
      if (checkOG && ogState === "correct" && !cur.og_received_at)
        update.og_received_at = nowIso;
    }

    // Upload optional justificatif photo (only when a reclamation is declared)
    let justifPath: string | null = null;
    if (!allCorrect && data.justif) {
      const ext = data.justif.name.split(".").pop() ?? "jpg";
      const unique = `${crypto.randomUUID()}.${ext}`;
      const filePath = `reclamations/${data.id}/${unique}`;
      const buffer = Buffer.from(data.justif.base64, "base64");
      const { error: upErr } = await sb.storage
        .from("correction-annexes")
        .upload(filePath, buffer, {
          contentType: data.justif.type,
          upsert: false,
        });
      if (upErr) {
        console.error("reclamation justif upload failed", upErr);
      } else {
        justifPath = filePath;
        update.reclamation_justif_path = filePath;
      }
    }
    if (allCorrect) {
      update.reclamation_justif_path = null;
    }

    let updated: any = null;
    let uErr: any = null;
    {
      const res = await sb
        .from("commandes")
        .update(update)
        .eq("id", data.id)
        .select()
        .single();
      if (res.error && /reclamation_justif_path/.test(String(res.error.message ?? ""))) {
        const { reclamation_justif_path: _drop, ...rest } = update;
        const retry = await sb
          .from("commandes")
          .update(rest)
          .eq("id", data.id)
          .select()
          .single();
        updated = retry.data;
        uErr = retry.error;
      } else {
        updated = res.data;
        uErr = res.error;
      }
    }
    if (uErr) throw new Error(uErr.message);

    if (allCorrect) {
      if (!isMontageOnly) {
        await (sb.from("order_history") as any).insert({
          commande_id: data.id,
          old_status: cur.status,
          new_status: "verre_recu",
          changed_by: context.userId,
      device: getDeviceLabel(),
        });
      }
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: "controle_qualite_ok",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
      if (cur.casse_eye && cur.casse_at && !cur.casse_resolved_at) {
        await (sb.from("order_history") as any).insert({
          commande_id: data.id,
          old_status: null,
          new_status: "casse_resolue",
          changed_by: context.userId,
      device: getDeviceLabel(),
        });
      }
    } else {
      const summary = summarizeReclamation(update.reclamation_detail, {
        numero_commande: cur.numero_commande,
        created_at: cur.created_at,
      });
      const histRow: Record<string, any> = {
        commande_id: data.id,
        old_status: summary || null,
        new_status: "reclamation_declaree",
        changed_by: context.userId,
      device: getDeviceLabel(),
        justif_path: justifPath,
      };
      const hIns = await (sb.from("order_history") as any).insert(histRow);
      if (hIns.error && /justif_path/.test(String(hIns.error.message ?? ""))) {
        delete histRow.justif_path;
        await (sb.from("order_history") as any).insert(histRow);
      }
    }

    // Notification
    {
      const agentName = await getAgentName(sb, context.userId);
      if (allCorrect) {
        if (!isMontageOnly) {
          await insertNotification(sb, {
            commande_id: data.id,
            type: "transition",
            numero_commande: cur.numero_commande ?? null,
            label: "Verre reçu",
            agent_name: agentName,
            user_id: context.userId,
          });
        }
      } else {
        await insertNotification(sb, {
          commande_id: data.id,
          type: "reclamation_en_cours",
          numero_commande: cur.numero_commande ?? null,
          label: "Réclamation déclarée",
          agent_name: agentName,
          user_id: context.userId,
        });
      }
    }

    return updated;
  });


export const markReclamationSent = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      await allowedFournisseurSenderRoles(context.supabase),
    );
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, reclamation_detail, reclamation_sent_at, reclamation_resolved_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (!cur.reclamation_detail || cur.reclamation_resolved_at) {
      throw new Error("Aucune réclamation active sur cette commande.");
    }
    if (cur.reclamation_sent_at) return cur;
    const nowIso = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        status: "verre_commande",
        reclamation_sent_at: nowIso,
        reclamation_sent_by: context.userId,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: "reclamation",
      new_status: "verre_commande",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "reclamation_envoyee",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true };
  });

export const markCasseSent = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      await allowedFournisseurSenderRoles(context.supabase),
    );
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, status, casse_eye, casse_sent_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (cur.status !== "casse_montage") {
      throw new Error("Cette commande n'est pas en casse au montage.");
    }
    if (cur.casse_sent_at) return cur;

    const nowIso = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        status: "verre_commande",
        casse_sent_at: nowIso,
        casse_sent_by: context.userId,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: "casse_montage",
      new_status: "verre_commande",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "casse_envoyee",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true };
  });

export const markCommandeSentToFournisseur = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
    ]);
    const sb = context.supabase as any;
    // Anti-doublon : si le même évènement a déjà été enregistré très
    // récemment (double clic, réouverture du dialog), on ne réinsère pas.
    const sinceIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: recent } = await sb
      .from("order_history")
      .select("id")
      .eq("commande_id", data.id)
      .eq("new_status", "commande_envoyee_fournisseur")
      .gte("changed_at", sinceIso)
      .limit(1);
    if (!recent || recent.length === 0) {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: "commande_envoyee_fournisseur",
        changed_by: context.userId,
        device: getDeviceLabel(),
      });
    }

    // Schedule a 15-minute reminder for this agent to actually mark the commande as ordered.
    try {
      const nextAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await (sb.from("fournisseur_order_reminders") as any).upsert(
        {
          commande_id: data.id,
          user_id: context.userId,
          next_reminder_at: nextAt,
          dismissed_at: null,
          completed_at: null,
        },
        { onConflict: "commande_id,user_id" },
      );
    } catch {
      /* non-blocking */
    }
    return { ok: true };
  });

export const resolveReclamation = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, status, eyes_ordered, casse_eye, reclamation_detail, reclamation_resolved_at, od_received_at, og_received_at",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (!cur.reclamation_detail || cur.reclamation_resolved_at) {
      throw new Error("Aucune réclamation active à résoudre.");
    }

    const eyes = (cur.eyes_ordered ?? "both") as "both" | "od" | "og";
    const casseOnly =
      cur.casse_eye && cur.casse_eye !== "both" ? (cur.casse_eye as "od" | "og") : null;
    const checkOD = casseOnly ? casseOnly === "od" : eyes === "both" || eyes === "od";
    const checkOG = casseOnly ? casseOnly === "og" : eyes === "both" || eyes === "og";

    const nowIso = new Date().toISOString();
    const update: Record<string, any> = {
      status: "verre_recu",
      reclamation_resolved_at: nowIso,
      reclamation_resolved_by: context.userId,
      reclamation_justif_path: null,
    };
    if (checkOD && !cur.od_received_at) update.od_received_at = nowIso;
    if (checkOG && !cur.og_received_at) update.og_received_at = nowIso;

    let updated: any = null;
    let uErr: any = null;
    {
      const res = await sb
        .from("commandes")
        .update(update)
        .eq("id", data.id)
        .select()
        .single();
      if (res.error && /reclamation_justif_path/.test(String(res.error.message ?? ""))) {
        const { reclamation_justif_path: _drop, ...rest } = update;
        const retry = await sb
          .from("commandes")
          .update(rest)
          .eq("id", data.id)
          .select()
          .single();
        updated = retry.data;
        uErr = retry.error;
      } else {
        updated = res.data;
        uErr = res.error;
      }
    }
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: cur.status,
      new_status: "verre_recu",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });
    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "reclamation_resolue",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return updated;
  });



export const resolveCasse = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, status, casse_eye, casse_at, casse_sent_at, casse_resolved_at",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (!cur.casse_eye || !cur.casse_at) {
      throw new Error("Aucune casse à résoudre sur cette commande.");
    }
    if (cur.casse_resolved_at) return cur;

    const nowIso = new Date().toISOString();
    const { data: updated, error: uErr } = await sb
      .from("commandes")
      .update({
        casse_resolved_at: nowIso,
        casse_resolved_by: context.userId,
      })
      .eq("id", data.id)
      .select()
      .single();
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "casse_resolue",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return updated;
  });



export const markMontureClientCalled = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), via_app: z.boolean().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, monture_source, monture_client_called_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (cur.monture_source !== "donnee")
      throw new Error("Cette commande n'utilise pas une monture client.");
    if (cur.monture_client_called_at) return cur;

    const now = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        monture_client_called_at: now,
        monture_client_called_by: context.userId,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: data.via_app ? "monture_client_appel_app" : "monture_client_appel",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true };
  });

export const markMontureClientReceived = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, monture_source, monture_client_received_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (cur.monture_source !== "donnee")
      throw new Error("Cette commande n'utilise pas une monture client.");
    if (cur.monture_client_received_at) return cur;

    const now = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        monture_client_received_at: now,
        monture_client_received_by: context.userId,
        monture_client_provided: true,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "monture_client_recue",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true };
  });


// Demande de monture client par l'agent de montage : prévient l'agent de vente
// (créateur de la commande) qu'il doit appeler le client pour qu'il apporte sa monture.
export const requestMontureClient = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, ["admin", "agent_montage"]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, monture_source, monture_client_received_at, monture_demande_at, created_by, clients(nom_complet)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (cur.monture_source !== "donnee")
      throw new Error("Cette commande n'utilise pas une monture client.");
    if (cur.monture_client_received_at)
      throw new Error("Monture déjà reçue.");
    if (cur.monture_demande_at) return { ok: true, already: true };

    const now = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        monture_demande_at: now,
        monture_demande_by: context.userId,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "monture_demande_par_montage",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    // Notification ciblée pour l'agent de vente créateur
    if (cur.created_by) {
      const num = cur.numero_commande ?? "Commande";
      const client = cur.clients?.nom_complet ? ` du ${cur.clients.nom_complet}` : "";
      await sb.from("notifications").insert({
        commande_id: data.id,
        target_user_id: cur.created_by,
        type: "monture_demande",
        message: `[${num}]${client} 📞 Monture client à demander — appeler le client`,
        created_by: context.userId,
      });
    }

    return { ok: true };
  });




export const listCommandesForClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ client_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const baseSelect =
      "id, numero_commande, monthly_position, status, type, type_verres, montant, avance, created_at, date_commande, verre_commande_par, prescription_id, prescriptions(date_prescription, type)";
    let { data: rows, error } = await sb
      .from("commandes")
      .select(baseSelect)
      .eq("client_id", data.client_id)
      .is("purged_at", null)
      .order("created_at", { ascending: false });
    if (error && /date_commande/.test(String(error.message ?? ""))) {
      const retry = await sb
        .from("commandes")
        .select(baseSelect.replace(", date_commande", ""))
        .eq("client_id", data.client_id)
        .is("purged_at", null)
        .order("created_at", { ascending: false });
      rows = retry.data;
      error = retry.error;
    }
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
        return { ...row, reste, verre_commande_at: verreCommandeAt[row.id] ?? null };
      });
    return enriched;
  });

/**
 * Retourne le nombre GLOBAL (tous agents confondus) de commandes par
 * prescription_id pour un client donné. Utilise supabaseAdmin pour
 * contourner les RLS qui scopent les commandes à l'agent connecté, de
 * sorte que le rappel "correction déjà commandée" soit déclenché même si
 * la commande précédente a été créée par un autre agent.
 */
export const getOrderCountsByPrescription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ client_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    // RLS élargie côté DB : lecture SELECT ouverte à tous les rôles internes.
    const { data: rows, error } = await (context.supabase as any)
      .from("commandes")
      .select("prescription_id")
      .eq("client_id", data.client_id)
      .not("prescription_id", "is", null);
    if (error) throw new Error(error.message);
    const counts: Record<string, number> = {};
    for (const r of (rows ?? []) as Array<{ prescription_id: string | null }>) {
      if (!r.prescription_id) continue;
      counts[r.prescription_id] = (counts[r.prescription_id] ?? 0) + 1;
    }
    return counts;
  });


export const isCaisseOpen = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    let q: any = context.supabase
      .from("caisses")
      .select("id, label, opened_at")
      .eq("status", "open");
    if (!isAdmin) q = q.eq("agent_id", context.userId);
    // Plusieurs caisses peuvent être ouvertes simultanément : on renvoie la
    // plus récente plutôt que d'échouer (maybeSingle lèverait une erreur).
    const { data, error } = await q
      .order("opened_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    return data?.[0] ?? null;
  });

export const getCurrentMonthlyCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const now = new Date();
    // Use SECURITY DEFINER RPC so the count is global (bypasses RLS that
    // would otherwise scope commandes to the current agent).
    const { data, error } = await sb.rpc("commandes_current_month_count");
    if (error) throw new Error(error.message);
    const count = typeof data === "number" ? data : Number(data ?? 0);
    return {
      count,
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    };
  });


export const markReceptionClientCalled = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), via_app: z.boolean().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, status, reception_client_called_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (cur.status !== "en_reception" && cur.status !== "finalise")
      throw new Error("La commande n'est pas en réception.");
    if (cur.reception_client_called_at) return cur;

    const now = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        reception_client_called_at: now,
        reception_client_called_by: context.userId,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: data.via_app ? "reception_client_appel_app" : "reception_client_appel",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true };
  });


export const PAYMENT_MODES = ["especes", "carte", "virement", "autre"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  especes: "Espèces",
  carte: "Carte",
  virement: "Virement",
  autre: "Autre",
};

/** Résumé paiement d'une commande (pour le popup de livraison). */
export const getCommandePaymentSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cmd, error } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, montant, avance, reste, clients(nom_complet)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!cmd) throw new Error("Commande introuvable");

    const { data: vs, error: vErr } = await sb
      .from("versements")
      .select("amount")
      .eq("commande_id", data.id);
    if (vErr) throw new Error(vErr.message);
    const sumVers = (vs ?? []).reduce(
      (s: number, v: any) => s + Number(v.amount),
      0,
    );

    const total = Number(cmd.montant);
    const deja_paye = Number(cmd.avance) + sumVers;
    const reste = Math.max(0, total - deja_paye);

    return {
      id: cmd.id,
      numero_commande: cmd.numero_commande as string | null,
      status: cmd.status as CommandeStatus,
      client_nom: (cmd.clients?.nom_complet as string | null) ?? null,
      total,
      deja_paye,
      reste,
    };
  });

/**
 * Confirmer la livraison d'une commande avec encaissement.
 * - encaissé > 0 → entrée caisse "Règlement récupération — CMD-XXX — [Nom client]"
 * - encaissé < reste → la différence reste due (dette)
 * - encaissé = 0 → la totalité du reste reste due (dette)
 * Dans tous les cas → statut "livree" + trace dans le journal.
 */
export const deliverCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        amount: z.number().min(0).max(99999999),
        payment_mode: z.enum(PAYMENT_MODES),
        note: z.string().trim().max(500).optional().nullable(),
        livrer_mutuelle_demande_id: z.string().uuid().optional().nullable(),
        via_qr: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const roles = await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin", "agent_vente"],
      "Forbidden: livraison réservée à admin et agent_vente",
    );
    const sb = context.supabase as any;

    const { data: cmd, error: cmdErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, type, type_verres, montant, avance, reste, client_id, reclamation_detail, reclamation_resolved_at, casse_eye, casse_at, casse_resolved_at, od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition, clients(nom_complet, ep_od, ep_og), prescriptions(od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cmdErr) throw new Error(cmdErr.message);
    if (!cmd) throw new Error("Commande introuvable");

    if (cmd.status === "livree") throw new Error("Commande déjà livrée");

    // Transition autorisée vers "livree" pour le rôle ?
    const allowed = new Set<CommandeStatus>();
    for (const r of roles) {
      for (const s of allowedNextStatuses(r, cmd.status as CommandeStatus, (cmd as any).type)) {
        allowed.add(s);
      }
    }
    if (!allowed.has("livree")) {
      throw new Error("Transition vers « Livrée » non autorisée pour votre rôle");
    }

    // Reste réel à partir des versements (source de vérité)
    const { data: vs, error: vErr } = await sb
      .from("versements")
      .select("amount")
      .eq("commande_id", data.id);
    if (vErr) throw new Error(vErr.message);
    const sumVers = (vs ?? []).reduce(
      (s: number, v: any) => s + Number(v.amount),
      0,
    );
    const reste = Math.max(0, Number(cmd.montant) - Number(cmd.avance) - sumVers);

    if (data.amount > reste + 0.001) {
      throw new Error(
        `Le montant encaissé (${data.amount}) dépasse le reste à payer (${reste.toFixed(2)})`,
      );
    }

    const clientNom = (cmd.clients?.nom_complet as string | null) ?? "Client";
    const cmdLabel = cmd.numero_commande ?? cmd.id;

    // Caisse ouverte requise dès qu'on encaisse
    let openCaisseId: string | null = null;
    if (data.amount > 0) {
      const { data: openCaisse, error: cErr } = await sb
        .from("caisses")
        .select("id")
        .eq("status", "open")
        .maybeSingle();
      if (cErr) throw new Error(cErr.message);
      if (!openCaisse)
        throw new Error("Aucune caisse ouverte pour encaisser le règlement");
      openCaisseId = openCaisse.id;

      const modeLabel = PAYMENT_MODE_LABELS[data.payment_mode];
      const versNote = [`Mode: ${modeLabel}`, data.note?.trim()]
        .filter(Boolean)
        .join(" — ");

      await sb.from("versements").insert({
        commande_id: data.id,
        caisse_id: openCaisseId,
        amount: data.amount,
        note: versNote,
        created_by: context.userId,
      });

      await sb.from("transactions").insert({
        caisse_id: openCaisseId,
        type: "entree",
        amount: data.amount,
        description: `Règlement récupération — ${cmdLabel} — ${clientNom} (${modeLabel})`,
        created_by: context.userId,
        is_manual: false,
      });
    }

    const newReste = Math.max(0, reste - data.amount);

    // Update status + persist the real reste (overrides the generated column if writable,
    // or at least records the correct value for reads that use this column)
    const livraisonUpdate: Record<string, any> = { status: "livree", reste: newReste };
    const viaQr = data.via_qr === true;
    livraisonUpdate.livraison_via_qr = viaQr;
    const nowIso = new Date().toISOString();
    if (cmd.reclamation_detail && !cmd.reclamation_resolved_at) {
      livraisonUpdate.reclamation_resolved_at = nowIso;
      livraisonUpdate.reclamation_resolved_by = context.userId;
    }
    if (cmd.casse_eye && cmd.casse_at && !cmd.casse_resolved_at) {
      livraisonUpdate.casse_resolved_at = nowIso;
      livraisonUpdate.casse_resolved_by = context.userId;
    }

    let { data: updated, error: upErr } = await sb
      .from("commandes")
      .update(livraisonUpdate)
      .eq("id", data.id)
      .select()
      .single();
    if (upErr && /livraison_via_qr/.test(upErr.message ?? "")) {
      // Colonne pas encore présente — retry sans le flag.
      const { livraison_via_qr: _drop, ...rest } = livraisonUpdate;
      const retry = await sb
        .from("commandes")
        .update(rest)
        .eq("id", data.id)
        .select()
        .single();
      updated = retry.data;
      upErr = retry.error;
    }
    if (upErr) throw new Error(upErr.message);

    // Journal
    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: cmd.status,
      new_status: "livree",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    // Créer une dette client si reste impayé
    if (newReste > 0) {
      // Essayer d'insérer dans la table dettes (si elle existe)
      const { error: detteErr } = await sb.from("dettes").insert({
        client_id: cmd.client_id ?? (cmd.clients as any)?.id ?? null,
        commande_id: data.id,
        montant: newReste,
        created_by: context.userId,
      });
      // Si la table dettes n'existe pas encore, on tombe en fallback sur order_history
      if (detteErr) {
        await (sb.from("order_history") as any).insert({
          commande_id: data.id,
          old_status: `dette_${newReste.toFixed(2)}`,
          new_status: "dette_recuperation",
          changed_by: context.userId,
      device: getDeviceLabel(),
        });
      }
    }

    // Marquer la mutuelle liée comme livrée, si demandé
    if (data.livrer_mutuelle_demande_id) {
      try {
        const { data: dm } = await sb
          .from("demandes_mutuelles")
          .select("id, livree, statut")
          .eq("id", data.livrer_mutuelle_demande_id)
          .maybeSingle();
        if (dm && !dm.livree) {
          await sb
            .from("demandes_mutuelles")
            .update({ livree: true, livree_at: new Date().toISOString(), statut: "livree" })
            .eq("id", data.livrer_mutuelle_demande_id);
          try {
            await (sb.from("demande_mutuelle_history") as any).insert({
              demande_id: data.livrer_mutuelle_demande_id,
              event_type: "statut_livraison_livree",
              old_statut: null,
              new_statut: null,
              changed_by: context.userId,
      device: getDeviceLabel(),
            });
          } catch {
            // best-effort
          }
        }
      } catch {
        // best-effort: ne pas bloquer la livraison commande
      }
    }

    // Auto-génération de la carte d'authenticité (si addon activé et pas déjà créée).
    try {
      const { data: addonRow } = await sb
        .from("addons_settings")
        .select("enabled")
        .eq("addon_key", "gestion_carte")
        .maybeSingle();
      if (addonRow?.enabled === true) {
        const { data: existingCarte } = await sb
          .from("cartes")
          .select("id")
          .eq("commande_id", data.id)
          .maybeSingle();
        if (!existingCarte) {
          const issueDate = new Date();
          const expDate = new Date(issueDate);
          expDate.setFullYear(expDate.getFullYear() + 1);
          expDate.setDate(expDate.getDate() - 1);
          const iso = (d: Date) => d.toISOString().slice(0, 10);
          const typeVerre =
            cmd.type === "progressif"
              ? "progressif"
              : cmd.type === "double_foyer"
                ? "double_foyer"
                : "monofocal";
          const epOd = (cmd.clients as any)?.ep_od;
          const epOg = (cmd.clients as any)?.ep_og;
          const dpMm =
            epOd != null && epOg != null
              ? Number(epOd) + Number(epOg)
              : epOd != null
                ? Number(epOd)
                : epOg != null
                  ? Number(epOg)
                  : null;
          const showAdd = typeVerre !== "monofocal" || cmd.type === "vision_pres";
          const { carteCorrectionValues } = await import("@/lib/carte-correction");
          const corr = carteCorrectionValues(
            (cmd as any).type ?? null,
            cmd as any,
            (cmd as any).prescriptions ?? null,
          );
          await sb.from("cartes").insert({
            commande_id: data.id,
            client_id: cmd.client_id,
            created_by: context.userId,
            date_issue: iso(issueDate),
            date_expiration: iso(expDate),
            type_verre: typeVerre,
            type_verre_detail: (cmd as any).type_verres ?? null,
            dp_mm: dpMm,
            sphere_od: corr.od_sphere,
            cylindre_od: corr.od_cylinder,
            axe_od: corr.od_axe,
            add_od: showAdd ? corr.od_addition : null,
            sphere_og: corr.og_sphere,
            cylindre_og: corr.og_cylinder,
            axe_og: corr.og_axe,
            add_og: showAdd ? corr.og_addition : null,
          });

        }
      }
    } catch {
      // best-effort : ne pas bloquer la livraison si la table/addon indispo.
    }



    return {
      ...updated,
      encaisse: data.amount,
      reste_du: newReste,
      dette_creee: newReste > 0,
    };
  });

// ============================================================
// Versements liés à une commande (bloc Paiement)
// ============================================================

export type CommandeVersement = {
  id: string;
  amount: number;
  created_at: string;
  note: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_by_role: string | null;
  caisse_id: string | null;
};

async function resolveAgentsMap(sb: any, userIds: string[]) {
  const map: Record<string, { name: string; role: string }> = {};
  if (!userIds.length) return map;
  const { data } = await sb
    .from("personnel")
    .select("id, name, role")
    .in("id", userIds);
  for (const p of data ?? []) map[p.id] = { name: p.name, role: p.role };
  return map;
}

async function getOpenCaisseId(sb: any): Promise<string> {
  const { data, error } = await sb
    .from("caisses")
    .select("id")
    .eq("status", "open")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Aucune caisse ouverte");
  return data.id as string;
}

async function loadCommandeBase(sb: any, id: string) {
  const { data, error } = await sb
    .from("commandes")
    .select("id, numero_commande, montant, avance, client_id, clients(nom_complet)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Commande introuvable");
  return data;
}

async function sumOtherVersements(sb: any, commandeId: string, excludeId?: string) {
  let q = sb.from("versements").select("id, amount").eq("commande_id", commandeId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((v: any) => (excludeId ? v.id !== excludeId : true))
    .reduce((s: number, v: any) => s + Number(v.amount), 0);
}

export const listCommandeVersements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<CommandeVersement[]> => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: vs, error } = await sb
      .from("versements")
      .select("id, amount, created_at, note, created_by, caisse_id")
      .eq("commande_id", data.id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const ids = Array.from(
      new Set((vs ?? []).map((v: any) => v.created_by).filter(Boolean)),
    ) as string[];
    const agents = await resolveAgentsMap(sb, ids);
    return (vs ?? []).map((v: any) => ({
      id: v.id,
      amount: Number(v.amount),
      created_at: v.created_at,
      note: v.note,
      created_by: v.created_by,
      created_by_name: v.created_by ? agents[v.created_by]?.name ?? null : null,
      created_by_role: v.created_by ? agents[v.created_by]?.role ?? null : null,
      caisse_id: v.caisse_id ?? null,
    }));
  });

export const createCommandeVersement = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        commande_id: z.string().uuid(),
        amount: z.number().positive().max(99999999),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/)
          .optional()
          .nullable(),
        note: z.string().trim().max(500).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin", "agent_vente"],
      "Forbidden: versements réservés à admin et agent_vente",
    );
    const sb = context.supabase as any;
    const cmd = await loadCommandeBase(sb, data.commande_id);
    if (cmd.status === "livree") {
      throw new Error(
        "Cette commande est livrée. Les versements ne sont plus acceptés ici — utilisez la fiche client ou la page Dettes."
      );
    }
    const sumOthers = await sumOtherVersements(sb, data.commande_id);
    const reste = Math.max(
      0,
      Number(cmd.montant) - Number(cmd.avance) - sumOthers,
    );
    if (data.amount > reste + 0.001) {
      throw new Error(
        `Le versement ne peut pas dépasser le reste dû (${reste.toFixed(2)})`,
      );
    }
    const caisseId = await getOpenCaisseId(sb);
    const createdAt = data.date
      ? new Date(
          data.date.length === 10 ? `${data.date}T${new Date().toTimeString().slice(0, 8)}` : data.date,
        ).toISOString()
      : new Date().toISOString();

    const { data: created, error } = await sb
      .from("versements")
      .insert({
        commande_id: data.commande_id,
        client_id: cmd.client_id,
        caisse_id: caisseId,
        amount: data.amount,
        note: data.note ?? null,
        created_by: context.userId,
        created_at: createdAt,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    const { error: txErr } = await sb.from("transactions").insert({
      caisse_id: caisseId,
      type: "entree",
      amount: data.amount,
      description: `Versement commande ${cmd.numero_commande ?? cmd.id} — ${cmd.clients?.nom_complet ?? "Client"}`,
      created_by: context.userId,
      is_manual: false,
    });
    if (txErr) {
      await sb.from("versements").delete().eq("id", created.id);
      throw new Error(`Versement annulé : écriture au journal impossible (${txErr.message})`);
    }

    return created;
  });

export const updateCommandeVersement = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        amount: z.number().positive().max(99999999),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/)
          .optional()
          .nullable(),
        note: z.string().trim().max(500).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin", "agent_vente"],
      "Forbidden: versements réservés à admin et agent_vente",
    );
    const sb = context.supabase as any;
    const { data: existing, error: exErr } = await sb
      .from("versements")
      .select("id, commande_id, amount, caisse_id, created_at")
      .eq("id", data.id)
      .maybeSingle();
    if (exErr) throw new Error(exErr.message);
    if (!existing || !existing.commande_id)
      throw new Error("Versement introuvable");

    const currentCaisseId = await getOpenCaisseId(sb);
    if (existing.caisse_id && existing.caisse_id !== currentCaisseId) {
      throw new Error(
        "Ce versement ne peut être modifié que dans la caisse où il a été créé.",
      );
    }

    const cmd = await loadCommandeBase(sb, existing.commande_id);
    const sumOthers = await sumOtherVersements(sb, existing.commande_id, data.id);
    const resteAvail = Math.max(
      0,
      Number(cmd.montant) - Number(cmd.avance) - sumOthers,
    );
    if (data.amount > resteAvail + 0.001) {
      throw new Error(
        `Le versement ne peut pas dépasser le reste dû (${resteAvail.toFixed(2)})`,
      );
    }

    const newCreatedAt = data.date
      ? new Date(
          data.date.length === 10
            ? `${data.date}T${new Date(existing.created_at).toTimeString().slice(0, 8)}`
            : data.date,
        ).toISOString()
      : existing.created_at;

    const { data: updated, error } = await sb
      .from("versements")
      .update({
        amount: data.amount,
        note: data.note ?? null,
        created_at: newCreatedAt,
      })
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);

    const diff = Number(data.amount) - Number(existing.amount);
    if (Math.abs(diff) > 0.001) {
      const caisseId = await getOpenCaisseId(sb);
      await sb.from("transactions").insert({
        caisse_id: caisseId,
        type: diff > 0 ? "entree" : "sortie",
        amount: Math.abs(diff),
        description: `Ajustement versement commande ${cmd.numero_commande ?? cmd.id}`,
        created_by: context.userId,
        is_manual: false,
      });
    }

    return updated;
  });

export const deleteCommandeVersement = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin", "agent_vente"],
      "Forbidden: versements réservés à admin et agent_vente",
    );
    const sb = context.supabase as any;
    const { data: existing, error: exErr } = await sb
      .from("versements")
      .select("id, commande_id, amount, caisse_id")
      .eq("id", data.id)
      .maybeSingle();
    if (exErr) throw new Error(exErr.message);
    if (!existing || !existing.commande_id)
      throw new Error("Versement introuvable");

    const cmd = await loadCommandeBase(sb, existing.commande_id);
    const caisseId = await getOpenCaisseId(sb);
    if (existing.caisse_id && existing.caisse_id !== caisseId) {
      throw new Error(
        "Ce versement ne peut être supprimé que dans la caisse où il a été créé.",
      );
    }

    const { error: delErr } = await sb
      .from("versements")
      .delete()
      .eq("id", data.id);
    if (delErr) throw new Error(delErr.message);

    if (Number(existing.amount) > 0) {
      await sb.from("transactions").insert({
        caisse_id: caisseId,
        type: "sortie",
        amount: Number(existing.amount),
        description: `Annulation versement commande ${cmd.numero_commande ?? cmd.id}`,
        created_by: context.userId,
        is_manual: false,
      });
    }
    return { ok: true };
  });
export const updateCommandePayment = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        montant: z.number().min(0).max(99999999),
        avance: z.number().min(0).max(99999999),
      })
      .refine((d) => d.avance <= d.montant, {
        message: "L'avance ne peut pas être supérieure au montant total",
        path: ["avance"],
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin"],
      "Forbidden: modification du paiement réservée à admin",
    );

    const sb = context.supabase as any;
    const { data: cmd, error: cErr } = await sb
      .from("commandes")
      .select("id, status, montant, avance, caisse_id, numero_commande, client_id, clients(nom_complet)")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cmd) throw new Error("Commande introuvable");
    if (cmd.status === "livree") {
      throw new Error("Impossible de modifier le paiement d'une commande livrée");
    }

    const oldMontant = Number(cmd.montant);
    const oldAvance = Number(cmd.avance);
    const newMontant = Number(data.montant);
    const newAvance = Number(data.avance);

    const montantChanged = Math.abs(oldMontant - newMontant) > 0.005;
    const avanceChanged = Math.abs(oldAvance - newAvance) > 0.005;
    if (!montantChanged && !avanceChanged) return { ok: true };

    // Sum of existing versements (must remain valid against new montant)
    const { data: versRows } = await sb
      .from("versements")
      .select("amount")
      .eq("commande_id", data.id);
    const sumVers = (versRows ?? []).reduce((s: number, v: any) => s + Number(v.amount), 0);

    if (newAvance + sumVers > newMontant + 0.005) {
      throw new Error(
        `Le montant total (${newMontant.toFixed(2)}) doit couvrir l'avance et les versements déjà encaissés (${(newAvance + sumVers).toFixed(2)}).`,
      );
    }

    // Admin peut modifier montant et avance sans restriction de caisse.
    // (La contrainte "caisse ouverte" ne s'applique pas ici : cette fn est
    // déjà réservée au rôle admin via assertAnyRole plus haut.)

    const { error: upErr } = await sb
      .from("commandes")
      .update({ montant: newMontant, avance: newAvance })
      .eq("id", data.id);
    if (upErr) throw new Error(upErr.message);

    // NOTE: pas d'insertion de transaction "Modification avance" :
    // l'avance est déjà comptée dans la caisse via commandes.avance
    // (sinon double comptage dans le journal et le solde attendu).
    // L'audit de la modification reste dans order_history ci-dessous.

    // History entries
    if (montantChanged) {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: `${oldMontant.toFixed(2)} → ${newMontant.toFixed(2)}`,
        new_status: "paiement_montant_modifie",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
    }
    if (avanceChanged) {
      await (sb.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: `${oldAvance.toFixed(2)} → ${newAvance.toFixed(2)}`,
        new_status: "paiement_avance_modifie",
        changed_by: context.userId,
      device: getDeviceLabel(),
      });
    }

    return { ok: true };
  });

// ─────────────────────────────────────────────────────────────────────────────
// Update commande infos (type, livraison, fournisseur, monture, verres,
// corrections, mesures progressif) — un seul historique avec détails.
// ─────────────────────────────────────────────────────────────────────────────

const updateInfosInput = z.object({
  id: z.string().uuid(),
  type: z.enum(COMMANDE_TYPES),
  date_livraison: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  fournisseur_id: z.string().uuid().nullable(),
  monture_source: z.enum(["boutique", "donnee"]).nullable(),
  monture_marque: z.string().trim().max(255).nullable(),
  monture_client_provided: z.boolean().nullable(),
  type_verres: z.string().trim().max(255).nullable(),
  lentilles: z.string().trim().max(255).nullable(),
  lentille_type: z.enum(["origine", "spherique"]).nullable(),
  notes: z.string().trim().max(2000).nullable(),
  urgent: z.boolean().optional().default(false),
  verre_commande_par: z.string().trim().max(255).nullable().optional(),
  od_sphere: z.number().nullable(),
  od_cylinder: z.number().nullable(),
  od_axe: z.number().int().min(0).max(180).nullable(),
  od_addition: z.number().nullable(),
  og_sphere: z.number().nullable(),
  og_cylinder: z.number().nullable(),
  og_axe: z.number().int().min(0).max(180).nullable(),
  og_addition: z.number().nullable(),
  progressive: z
    .object({
      ecart_pupillaire_od: z.number().nullable(),
      ecart_pupillaire_og: z.number().nullable(),
      hauteur_pupillaire_od: z.number().nullable(),
      hauteur_pupillaire_og: z.number().nullable(),
      grand_diametre: z.number().nullable(),
      hauteur_calibre: z.number().nullable(),
      pont: z.number().nullable(),
    })
    .nullable(),
});

export const updateCommandeInfos = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => updateInfosInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, ["admin", "agent_vente"]);

    // Date livraison ne peut pas être antérieure à aujourd'hui
    if (data.date_livraison) {
      const today = new Date().toISOString().slice(0, 10);
      if (data.date_livraison < today) {
        throw new Error("La date de livraison ne peut pas être antérieure à aujourd'hui");
      }
    }

    const sb = context.supabase as any;
    const { data: current, error: getErr } = await sb
      .from("commandes")
      .select("*, fournisseurs(id, nom)")
      .eq("id", data.id)
      .maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!current) throw new Error("Commande introuvable");

    const TYPE_LBL: Record<string, string> = {
      vision_loin: "Vision de loin",
      vision_pres: "Vision de près",
      double_foyer: "Double foyer",
      progressif: "Progressif",
      lentilles: "Lentilles",
    };

    const fmtSigned = (n: number | null | undefined) => {
      if (n === null || n === undefined) return "—";
      const v = Number(n);
      if (!Number.isFinite(v)) return "—";
      return (v >= 0 ? "+" : "") + v.toFixed(2);
    };
    const fmtAxe = (n: number | null | undefined) =>
      n === null || n === undefined ? "—" : `${Math.round(Number(n))}°`;
    const fmtMontureSrc = (s: string | null, m: string | null, p: boolean | null) => {
      if (s === "boutique") return `Boutique${m ? ` — ${m}` : ""}`;
      if (s === "donnee") return `Client (${p ? "Fournie" : "Non fournie"})`;
      return "—";
    };

    const changes: string[] = [];
    const push = (label: string, oldV: string, newV: string) => {
      if (oldV !== newV) changes.push(`${label}: ${oldV} → ${newV}`);
    };

    push("Type", TYPE_LBL[current.type] ?? current.type ?? "—", TYPE_LBL[data.type] ?? data.type);
    push(
      "Date de livraison",
      current.date_livraison ?? "—",
      data.date_livraison ?? "—",
    );

    // Fournisseur — récupérer le nom du nouveau si modifié
    let newFournName: string | null = null;
    if (data.fournisseur_id && data.fournisseur_id !== current.fournisseur_id) {
      const { data: f } = await sb
        .from("fournisseurs")
        .select("nom")
        .eq("id", data.fournisseur_id)
        .maybeSingle();
      newFournName = f?.nom ?? null;
    } else if (data.fournisseur_id === current.fournisseur_id) {
      newFournName = current.fournisseurs?.nom ?? null;
    }
    push(
      "Fournisseur",
      current.fournisseurs?.nom ?? "—",
      data.fournisseur_id ? newFournName ?? "—" : "—",
    );

    push(
      "Monture",
      fmtMontureSrc(current.monture_source, current.monture_marque, current.monture_client_provided),
      data.type === "lentilles"
        ? "—"
        : fmtMontureSrc(data.monture_source, data.monture_marque, data.monture_client_provided),
    );
    push(
      "Type de verre",
      current.type_verres ?? "—",
      data.type === "lentilles" ? "—" : data.type_verres ?? "—",
    );
    if (data.type === "lentilles" || current.type === "lentilles") {
      push("Lentilles", current.lentilles ?? "—", data.type === "lentilles" ? data.lentilles ?? "—" : "—");
      push(
        "Type lentille",
        current.lentille_type ?? "—",
        data.type === "lentilles" ? data.lentille_type ?? "—" : "—",
      );
    }

    // Corrections OD/OG
    const eyes = (current.eyes_ordered ?? "both") as "both" | "od" | "og";
    if (eyes !== "og") {
      push("OD sphère", fmtSigned(current.od_sphere), fmtSigned(data.od_sphere));
      push("OD cylindre", fmtSigned(current.od_cylinder), fmtSigned(data.od_cylinder));
      push("OD axe", fmtAxe(current.od_axe), fmtAxe(data.od_axe));
      push("OD addition", fmtSigned(current.od_addition), fmtSigned(data.od_addition));
    }
    if (eyes !== "od") {
      push("OG sphère", fmtSigned(current.og_sphere), fmtSigned(data.og_sphere));
      push("OG cylindre", fmtSigned(current.og_cylinder), fmtSigned(data.og_cylinder));
      push("OG axe", fmtAxe(current.og_axe), fmtAxe(data.og_axe));
      push("OG addition", fmtSigned(current.og_addition), fmtSigned(data.og_addition));
    }
    push("Notes", current.notes ?? "—", data.notes ?? "—");
    push("Urgente", current.urgent ? "Oui" : "Non", data.urgent ? "Oui" : "Non");
    if (data.verre_commande_par !== undefined) {
      push(
        "Verre commandé par",
        current.verre_commande_par ?? "—",
        data.verre_commande_par ?? "—",
      );
    }

    // Update commande
    const updatePayload: Record<string, unknown> = {
      type: data.type,
      date_livraison: data.date_livraison,
      fournisseur_id: data.fournisseur_id,
      monture_source: data.type === "lentilles" ? null : data.monture_source,
      monture_marque:
        data.type !== "lentilles" && data.monture_source === "boutique" ? data.monture_marque : null,
      monture_client_provided:
        data.type !== "lentilles" && data.monture_source === "donnee"
          ? data.monture_client_provided ?? false
          : null,
      type_verres: data.type === "lentilles" ? null : data.type_verres,
      lentilles: data.type === "lentilles" ? data.lentilles : null,
      lentille_type: data.type === "lentilles" ? data.lentille_type ?? "origine" : null,
      od_sphere: data.od_sphere,
      od_cylinder: data.od_cylinder,
      od_axe: data.od_axe,
      od_addition: data.od_addition,
      og_sphere: data.og_sphere,
      og_cylinder: data.og_cylinder,
      og_axe: data.og_axe,
      og_addition: data.og_addition,
      notes: data.notes,
      urgent: data.urgent ?? false,
      ...(data.verre_commande_par !== undefined
        ? { verre_commande_par: data.verre_commande_par }
        : {}),
    };

    const tryUpdate = async (payload: Record<string, unknown>) => {
      const { error } = await sb.from("commandes").update(payload).eq("id", data.id);
      return error;
    };
    let updErr = await tryUpdate(updatePayload);
    if (updErr && String(updErr.message ?? "").includes("lentille_type")) {
      const { lentille_type, ...rest } = updatePayload;
      updErr = await tryUpdate(rest);
    }
    if (updErr) throw new Error(updErr.message);

    // Progressive measurements
    const needsProgressiveUpd =
      data.type === "progressif" ||
      data.type === "vision_loin" ||
      data.type === "vision_pres" ||
      data.type === "double_foyer";
    if (needsProgressiveUpd && data.progressive) {
      const { data: existing } = await sb
        .from("progressive_measurements")
        .select("*")
        .eq("commande_id", data.id)
        .maybeSingle();
      const isPRG = data.type === "progressif";
      const progFields: Array<[string, string]> = isPRG
        ? [
            ["ecart_pupillaire_od", "EP OD"],
            ["ecart_pupillaire_og", "EP OG"],
            ["hauteur_pupillaire_od", "HP OD"],
            ["hauteur_pupillaire_og", "HP OG"],
            ["grand_diametre", "Grand diamètre"],
            ["hauteur_calibre", "Hauteur calibre"],
            ["pont", "Pont"],
          ]
        : [
            ["ecart_pupillaire_od", "EP OD"],
            ["ecart_pupillaire_og", "EP OG"],
            ["hauteur_pupillaire_od", "HP OD"],
            ["hauteur_pupillaire_og", "HP OG"],
          ];
      for (const [key, label] of progFields) {
        const ov = existing?.[key] ?? null;
        const nv = (data.progressive as any)[key] ?? null;
        const fmt = (v: any) => (v === null || v === undefined ? "—" : String(v));
        if (fmt(ov) !== fmt(nv)) changes.push(`${label}: ${fmt(ov)} → ${fmt(nv)}`);
      }
      if (existing) {
        await sb
          .from("progressive_measurements")
          .update(data.progressive)
          .eq("commande_id", data.id);
      } else {
        await sb
          .from("progressive_measurements")
          .insert({ commande_id: data.id, ...data.progressive });
      }
      // Sync client EP with the values entered on the commande
      const { data: cur } = await sb
        .from("commandes")
        .select("client_id")
        .eq("id", data.id)
        .maybeSingle();
      if (cur?.client_id) {
        const patch: Record<string, number | null> = {};
        if (data.progressive.ecart_pupillaire_od !== undefined) {
          patch.ep_od = data.progressive.ecart_pupillaire_od as number | null;
        }
        if (data.progressive.ecart_pupillaire_og !== undefined) {
          patch.ep_og = data.progressive.ecart_pupillaire_og as number | null;
        }
        if (Object.keys(patch).length > 0) {
          await sb.from("clients").update(patch).eq("id", cur.client_id);
        }
      }
    }

    if (changes.length === 0) {
      return { ok: true, changed: 0 };
    }

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: changes.join("\n"),
      new_status: "infos_modifiees",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    // Notification "infos modifiées" (admin + agent de montage)
    try {
      const agentName = await getAgentName(sb, context.userId);
      const num = current.numero_commande ?? "Commande";
      const { data: cli } = await sb
        .from("clients")
        .select("nom_complet")
        .eq("id", current.client_id)
        .maybeSingle();
      const client = cli?.nom_complet ? ` du ${cli.nom_complet}` : "";
      const agent = agentName ? ` — par ${agentName}` : "";
      await sb.from("notifications").insert({
        commande_id: data.id,
        type: "commande_modifiee",
        message: `[${num}]${client} Informations modifiées${agent}\n${changes.join("\n")}`,
        created_by: context.userId,
      });
    } catch {
      // best-effort
    }

    return { ok: true, changed: changes.length };
  });

// =====================================================================
// Suppression logique d'une commande (statut "commande_creee" uniquement)
// =====================================================================

export const deleteCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        reason: z.string().trim().min(3).max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const roles = await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
    ]);
    const isAdmin = roles.includes("admin");
    const sb = context.supabase as any;

    const { data: cmd, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, montant, avance, caisse_id, deleted_at, clients(nom_complet)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cmd) throw new Error("Commande introuvable");
    if (cmd.deleted_at) throw new Error("Commande déjà supprimée");
    // Une commande gratuite (montant et avance nuls) peut être supprimée par un
    // admin quel que soit son statut : aucun mouvement de caisse n'est impliqué.
    const isGratuite =
      Number(cmd.montant ?? 0) <= 0.005 && Number(cmd.avance ?? 0) <= 0.005;
    if (isGratuite && cmd.status === "livree")
      throw new Error(
        "Une commande déjà livrée ne peut pas être supprimée.",
      );
    if (cmd.status !== "commande_creee" && !(isAdmin && isGratuite))
      throw new Error(
        "Seules les commandes au statut « Commande créée » peuvent être supprimées.",
      );

    // Règle : la caisse de la commande doit être ouverte, et aucune caisse plus
    // récente ne doit exister pour le même agent. Valable pour tous les rôles.
    if (!cmd.caisse_id)
      throw new Error("Commande sans caisse : suppression impossible.");
    const { data: openCaisse, error: ocErr } = await sb
      .from("caisses")
      .select("id, status, opened_at, agent_id, opened_by")
      .eq("id", cmd.caisse_id)
      .maybeSingle();
    if (ocErr) throw new Error(ocErr.message);
    if (!openCaisse || openCaisse.status !== "open")
      throw new Error("La caisse de cette commande est fermée : suppression impossible.");
    const ownerId = openCaisse.agent_id ?? openCaisse.opened_by;
    let laterQ = sb
      .from("caisses")
      .select("id", { count: "exact", head: true })
      .gt("opened_at", openCaisse.opened_at);
    if (ownerId) laterQ = laterQ.or(`agent_id.eq.${ownerId},opened_by.eq.${ownerId}`);
    const { count: laterCount, error: lErr } = await laterQ;
    if (lErr) throw new Error(lErr.message);
    if ((laterCount ?? 0) > 0)
      throw new Error("Une caisse plus récente existe : suppression impossible.");

    const sameCaisse = openCaisse && openCaisse.id === cmd.caisse_id;
    const avance = Number(cmd.avance ?? 0);
    const avanceRefund = sameCaisse ? avance : 0;

    // Total des versements encaissés sur la caisse courante ouverte
    let versementsRefund = 0;
    if (openCaisse) {
      const { data: vers, error: vErr } = await sb
        .from("versements")
        .select("amount")
        .eq("commande_id", data.id)
        .eq("caisse_id", openCaisse.id);
      if (vErr) throw new Error(vErr.message);
      versementsRefund = (vers ?? []).reduce(
        (sum: number, v: any) => sum + Number(v.amount ?? 0),
        0,
      );
    }
    const refundTotal = avanceRefund + versementsRefund;

    let chargeId: string | null = null;
    let chargeAmount = 0;

    if (openCaisse && refundTotal > 0) {
      const clientNom = cmd.clients?.nom_complet ?? "client";
      const parts: string[] = [];
      if (avanceRefund > 0) parts.push(`avance ${avanceRefund.toFixed(2)}`);
      if (versementsRefund > 0)
        parts.push(`versements ${versementsRefund.toFixed(2)}`);
      const desc = `Remboursement commande supprimée ${cmd.numero_commande ?? ""} — ${clientNom} — ${parts.join(" + ")} — Motif: ${data.reason}`;
      const { data: tx, error: txErr } = await sb
        .from("transactions")
        .insert({
          caisse_id: openCaisse.id,
          type: "sortie",
          amount: refundTotal,
          description: desc,
          created_by: context.userId,
          is_manual: false,
        })
        .select("id")
        .single();
      if (txErr) throw new Error(txErr.message);
      chargeId = tx?.id ?? null;
      chargeAmount = refundTotal;
    }

    const nowIso = new Date().toISOString();
    const { error: uErr } = await sb
      .from("commandes")
      .update({
        deleted_at: nowIso,
        deleted_by: context.userId,
        deletion_reason: data.reason,
        deletion_caisse_id: cmd.caisse_id,
        status_before_delete: cmd.status,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await sb.from("commande_history").insert({
      commande_id: data.id,
      action: "deleted",
      reason: data.reason,
      from_status: cmd.status,
      to_status: null,
      caisse_id: cmd.caisse_id,
      charge_id: chargeId,
      amount: chargeAmount,
      actor_id: context.userId,
    });

    // Trace dans order_history pour la fiche commande
    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: data.reason,
      new_status: "commande_supprimee",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    // Notification admin (UI restreint l'affichage aux admins)
    {
      const agentName = await getAgentName(sb, context.userId);
      await insertNotification(sb, {
        commande_id: data.id,
        type: "commande_supprimee",
        numero_commande: cmd.numero_commande ?? null,
        label: `Commande supprimée — Motif: ${data.reason}`,
        agent_name: agentName,
        user_id: context.userId,
      });
    }

    return { ok: true, refunded: chargeAmount, sameCaisse: Boolean(sameCaisse) };
  });

export const restoreCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
    ]);
    const sb = context.supabase as any;

    const { data: cmd, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, avance, caisse_id, deleted_at, purged_at, deletion_caisse_id, status_before_delete, clients(nom_complet)",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cmd) throw new Error("Commande introuvable");
    if (!cmd.deleted_at) throw new Error("Cette commande n'est pas supprimée");
	if (cmd.purged_at) throw new Error("Cette commande a été supprimée définitivement et ne peut plus être restaurée.");

    const { data: openCaisse } = await sb
      .from("caisses")
      .select("id")
      .eq("status", "open")
      .maybeSingle();
    if (!openCaisse || openCaisse.id !== cmd.deletion_caisse_id) {
      throw new Error(
        "Le rétablissement n'est possible que depuis la caisse d'origine, ouverte.",
      );
    }

    // Symétrique de deleteCommande : on recrédite l'avance et les versements
    // qui ont été effectués dans cette caisse.
    const avance = Number(cmd.avance ?? 0);
    const avanceCredit = openCaisse.id === cmd.caisse_id ? avance : 0;

    const { data: vers, error: vErr } = await sb
      .from("versements")
      .select("amount")
      .eq("commande_id", data.id)
      .eq("caisse_id", openCaisse.id);
    if (vErr) throw new Error(vErr.message);
    const versementsCredit = (vers ?? []).reduce(
      (sum: number, v: any) => sum + Number(v.amount ?? 0),
      0,
    );
    const creditTotal = avanceCredit + versementsCredit;

    let chargeId: string | null = null;
    if (creditTotal > 0) {
      const clientNom = (cmd as any).clients?.nom_complet ?? "client";
      const parts: string[] = [];
      if (avanceCredit > 0) parts.push(`avance ${avanceCredit.toFixed(2)}`);
      if (versementsCredit > 0)
        parts.push(`versements ${versementsCredit.toFixed(2)}`);
      const desc = `Rétablissement commande ${cmd.numero_commande ?? ""} — ${clientNom} — ${parts.join(" + ")}`;
      const { data: tx, error: txErr } = await sb
        .from("transactions")
        .insert({
          caisse_id: openCaisse.id,
          type: "entree",
          amount: creditTotal,
          description: desc,
          created_by: context.userId,
          is_manual: false,
        })
        .select("id")
        .single();
      if (txErr) throw new Error(txErr.message);
      chargeId = tx?.id ?? null;
    }

    const targetStatus =
      (cmd.status_before_delete as CommandeStatus) ?? "commande_creee";

    const { error: uErr } = await sb
      .from("commandes")
      .update({
        deleted_at: null,
        deleted_by: null,
        deletion_reason: null,
        deletion_caisse_id: null,
        status_before_delete: null,
        status: targetStatus,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    await sb.from("commande_history").insert({
      commande_id: data.id,
      action: "restored",
      reason: null,
      from_status: "deleted",
      to_status: targetStatus,
      caisse_id: openCaisse.id,
      charge_id: chargeId,
      amount: creditTotal,
      actor_id: context.userId,
    });

    // Trace dans order_history pour la fiche commande
    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: null,
      new_status: "commande_retablie",
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { ok: true, status: targetStatus, credited: creditTotal };
  });

// Suppression définitive (admin uniquement) : la commande reste en base car le
// journal de caisse s'y réfère (avance, remboursement). On la marque seulement
// comme purgée pour la cacher des commandes supprimées.
export const purgeCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin"],
      "Seul un administrateur peut supprimer définitivement une commande.",
    );
    const sb = context.supabase as any;

    const { data: cmd, error: cErr } = await sb
      .from("commandes")
      .select("id, numero_commande, deleted_at, purged_at")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cmd) throw new Error("Commande introuvable");
    if (!cmd.deleted_at)
      throw new Error(
        "Seule une commande supprimée peut être supprimée définitivement.",
      );
    if (cmd.purged_at) throw new Error("Cette commande est déjà supprimée définitivement.");

    const { error: uErr } = await sb
      .from("commandes")
      .update({ purged_at: new Date().toISOString(), purged_by: context.userId })
      .eq("id", data.id)
      .is("purged_at", null);
    if (uErr) throw new Error(uErr.message);

    return { ok: true, numero: cmd.numero_commande ?? null };
  });

// Recherche de commandes par correction (sphère + cylindre).
// Matche également la correction transposée (formule de passage en cylindre opposé).
export const searchCommandesByCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        sphere: z.number(),
        cylinder: z.number(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_vente",
      "agent_montage",
    ]);
    const sb = context.supabase as any;

    const S = Number(data.sphere);
    const C = Number(data.cylinder);
    // Transposition: S' = S + C, C' = -C
    const S2 = S + C;
    const C2 = -C;

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const s1 = round2(S);
    const c1 = round2(C);
    const s2 = round2(S2);
    const c2 = round2(C2);

    // Recherche exacte sur la correction snapshot de la commande (OD ou OG),
    // en cylindre négatif ET en transposée cylindre positif.
    const orExpr = [
      `and(od_sphere.eq.${s1},od_cylinder.eq.${c1})`,
      `and(og_sphere.eq.${s1},og_cylinder.eq.${c1})`,
      `and(od_sphere.eq.${s2},od_cylinder.eq.${c2})`,
      `and(og_sphere.eq.${s2},og_cylinder.eq.${c2})`,
    ].join(",");

    const { data: cmds, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, status, type, type_verres, montant, created_at, date_livraison, client_id, prescription_id, monture_marque, monture_source, eyes_ordered, od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition",
      )
      .or(orExpr)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (cErr) throw new Error(cErr.message);

    const clientIds = Array.from(
      new Set((cmds ?? []).map((c: any) => c.client_id).filter(Boolean)),
    ) as string[];
    let clientsMap: Record<string, { id: string; nom_complet: string | null; telephone: string | null }> = {};
    if (clientIds.length > 0) {
      const { data: clients } = await sb
        .from("clients")
        .select("id, nom_complet, telephone")
        .in("id", clientIds);
      for (const cl of clients ?? []) clientsMap[cl.id] = cl;
    }

    return (cmds ?? []).map((c: any) => ({
      ...c,
      clients: clientsMap[c.client_id] ?? null,
    }));
  });

export const dismissCommandeFinalise = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { error } = await sb
      .from("commandes")
      .update({ finalise_dismissed_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Annule une finalisation faite par erreur (agent de montage) :
// remet la commande en "verre_commande" et supprime la dernière ligne
// d'historique "finalise" — aucun historique fictif n'est créé.
export const undoFinalisation = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { getEffectiveRoles } = await import("@/lib/server-roles");
    const roles = await getEffectiveRoles(sb, context.userId);
    if (!roles.includes("agent_montage"))
      throw new Error("Action réservée à l'agent de montage.");

    const { data: cur, error: curErr } = await sb
      .from("commandes")
      .select("id, status, reclamation_detail, reclamation_resolved_at")
      .eq("id", data.id)
      .maybeSingle();
    if (curErr) throw new Error(curErr.message);
    if (!cur) throw new Error("Commande introuvable.");
    if (cur.status !== "finalise")
      throw new Error("Seule une commande finalisée peut être annulée.");
    if (cur.reclamation_detail && !cur.reclamation_resolved_at)
      throw new Error("Réclamation en cours — annulation impossible.");

    const { error: upErr } = await sb
      .from("commandes")
      .update({ status: "verre_commande" })
      .eq("id", data.id);
    if (upErr) throw new Error(upErr.message);

    const { data: lastRows } = await sb
      .from("order_history")
      .select("id")
      .eq("commande_id", data.id)
      .eq("new_status", "finalise")
      .order("changed_at", { ascending: false })
      .limit(1);
    const lastId = lastRows?.[0]?.id as string | undefined;
    if (lastId) {
      await sb.from("order_history").delete().eq("id", lastId);
    }

    await (sb.from("order_history") as any).insert({
      commande_id: data.id,
      old_status: "finalise",
      new_status: "verre_commande",
      changed_by: context.userId,
      changed_at: new Date().toISOString(),
      device: getDeviceLabel(),
    });

    return { ok: true };
  });

/**
 * Admin : annule une récupération (livraison) depuis le journal caisse.
 * Supprime la transaction « Règlement récupération » + le versement associé,
 * remet la commande à son statut précédent (finalisé par défaut) et retire
 * l'entrée « livrée » de l'historique.
 */
export const undoRecuperation = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ transaction_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { getEffectiveRoles } = await import("@/lib/server-roles");
    const roles = await getEffectiveRoles(sb, context.userId);
    if (!roles.includes("admin")) throw new Error("Action réservée à l'administrateur.");

    const { data: tx, error: txErr } = await sb
      .from("transactions")
      .select("id, caisse_id, amount, description, created_at, type")
      .eq("id", data.transaction_id)
      .maybeSingle();
    if (txErr) throw new Error(txErr.message);
    if (!tx) throw new Error("Transaction introuvable.");
    const desc = String(tx.description ?? "");
    const norm = desc.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!norm.startsWith("reglement recuperation")) {
      throw new Error("Seule une récupération peut être annulée ici.");
    }
    const cmdLabel = desc.split(" — ")[1]?.trim();
    if (!cmdLabel) throw new Error("Commande liée introuvable.");

    let { data: cmd } = await sb
      .from("commandes")
      .select("id, status, montant, avance")
      .eq("numero_commande", cmdLabel)
      .maybeSingle();
    if (!cmd && /^[0-9a-f-]{36}$/i.test(cmdLabel)) {
      const r = await sb.from("commandes").select("id, status, montant, avance").eq("id", cmdLabel).maybeSingle();
      cmd = r.data;
    }
    if (!cmd) throw new Error("Commande liée introuvable.");
    if (cmd.status !== "livree") throw new Error("La commande n'est plus au statut « Livrée ».");

    // Versement correspondant (même commande, même caisse, même montant, le plus proche dans le temps)
    const { data: vs } = await sb
      .from("versements")
      .select("id, amount, created_at")
      .eq("commande_id", cmd.id)
      .eq("caisse_id", tx.caisse_id);
    const txTime = new Date(tx.created_at).getTime();
    const match = (vs ?? [])
      .filter((v: any) => Math.abs(Number(v.amount) - Number(tx.amount)) < 0.001)
      .sort(
        (a: any, b: any) =>
          Math.abs(new Date(a.created_at).getTime() - txTime) -
          Math.abs(new Date(b.created_at).getTime() - txTime),
      )[0];

    // Historique : dernière entrée « livree »
    const { data: hist } = await sb
      .from("order_history")
      .select("id, old_status")
      .eq("commande_id", cmd.id)
      .eq("new_status", "livree")
      .order("changed_at", { ascending: false })
      .limit(1);
    const lastLivree = hist?.[0];
    const prevStatus =
      lastLivree?.old_status && !String(lastLivree.old_status).startsWith("dette_")
        ? lastLivree.old_status
        : "finalise";

    const remaining = (vs ?? [])
      .filter((v: any) => v.id !== match?.id)
      .reduce((s: number, v: any) => s + Number(v.amount), 0);
    const newReste = Math.max(0, Number(cmd.montant) - Number(cmd.avance) - remaining);

    // 1. Statut commande d'abord (bloque une double annulation)
    const { error: upErr } = await sb
      .from("commandes")
      .update({ status: prevStatus, reste: newReste })
      .eq("id", cmd.id)
      .eq("status", "livree");
    if (upErr) throw new Error(upErr.message);

    // 2. Argent : transaction + versement
    const { error: dTxErr } = await sb.from("transactions").delete().eq("id", tx.id);
    if (dTxErr) {
      await sb.from("commandes").update({ status: "livree" }).eq("id", cmd.id);
      throw new Error(dTxErr.message);
    }
    if (match) await sb.from("versements").delete().eq("id", match.id);

    // 3. Historique + dette
    if (lastLivree) await sb.from("order_history").delete().eq("id", lastLivree.id);
    await sb.from("order_history").delete().eq("commande_id", cmd.id).eq("new_status", "dette_recuperation");
    try {
      await sb.from("dettes").delete().eq("commande_id", cmd.id);
    } catch {
      // table optionnelle
    }

    return { ok: true, commande_id: cmd.id, amount: Number(tx.amount), status: prevStatus };
  });

export const getReclamationJustifUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ path: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: signed, error } = await sb.storage
      .from("correction-annexes")
      .createSignedUrl(data.path, 3600);
    if (error) throw new Error(error.message);
    return { url: signed?.signedUrl ?? null };
  });

// Upload a justif photo for casse or reclamation without changing status.
// For agent_montage on problem orders that haven't been sent yet and have no justif.
export const uploadProblemJustif = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["casse", "reclamation"]),
        justif: z.object({
          name: z.string().min(1).max(255),
          type: z.string().min(1).max(100),
          size: z.number().int().min(0).max(5 * 1024 * 1024),
          base64: z.string().min(1),
        }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, [
      "admin",
      "agent_montage",
    ]);
    const sb = context.supabase as any;
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, casse_at, casse_sent_at, casse_resolved_at, casse_justif_path, reclamation_detail, reclamation_sent_at, reclamation_resolved_at, reclamation_justif_path",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");

    if (data.kind === "casse") {
      if (!cur.casse_at || cur.casse_resolved_at) {
        throw new Error("Casse non active.");
      }
      if (cur.casse_sent_at) {
        throw new Error("Casse déjà envoyée.");
      }
      if (cur.casse_justif_path) {
        throw new Error("Justificatif déjà présent.");
      }
    } else {
      const det = cur.reclamation_detail;
      if (!det || cur.reclamation_resolved_at) {
        throw new Error("Réclamation non active.");
      }
      if (cur.reclamation_sent_at) {
        throw new Error("Réclamation déjà envoyée.");
      }
      if (cur.reclamation_justif_path) {
        throw new Error("Justificatif déjà présent.");
      }
    }

    const ext = data.justif.name.split(".").pop() ?? "jpg";
    const folder = data.kind === "casse" ? "casse" : "reclamation";
    const filePath = `${folder}/${data.id}/${crypto.randomUUID()}.${ext}`;
    const buffer = Buffer.from(data.justif.base64, "base64");
    const { error: upErr } = await sb.storage
      .from("correction-annexes")
      .upload(filePath, buffer, {
        contentType: data.justif.type,
        upsert: false,
      });
    if (upErr) throw new Error(upErr.message);

    const column =
      data.kind === "casse" ? "casse_justif_path" : "reclamation_justif_path";
    const { error: uErr } = await sb
      .from("commandes")
      .update({ [column]: filePath })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

    return { ok: true, path: filePath };
  });


/**
 * Ajoute une photo justificative à l'action « Verre commandé » (dernière
 * entrée d'historique verre_commande) sans changer le statut.
 * Réservé à l'admin et à l'agent de vente propriétaire de la commande.
 */
export const uploadVerreCommandeJustif = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        justif: z.object({
          name: z.string().min(1).max(255),
          type: z.string().min(1).max(100),
          size: z.number().int().min(0).max(5 * 1024 * 1024),
          base64: z.string().min(1),
        }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, created_by")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (!isAdmin && cur.created_by !== context.userId) {
      throw new Error("Action réservée à l'agent de vente concerné.");
    }

    const { data: hist, error: hErr } = await sb
      .from("order_history")
      .select("id, justif_path")
      .eq("commande_id", data.id)
      .eq("new_status", "verre_commande")
      .order("changed_at", { ascending: false })
      .limit(1);
    if (hErr) throw new Error(hErr.message);
    const row = (hist ?? [])[0];
    if (!row) throw new Error("Action « Verre commandé » introuvable.");

    const ext = data.justif.name.split(".").pop() ?? "jpg";
    const filePath = `verre-commande/${data.id}/${crypto.randomUUID()}.${ext}`;
    const buffer = Buffer.from(data.justif.base64, "base64");
    const { error: upErr } = await sb.storage
      .from("correction-annexes")
      .upload(filePath, buffer, {
        contentType: data.justif.type,
        upsert: false,
      });
    if (upErr) throw new Error(upErr.message);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (row.justif_path) {
      // Un justificatif existe déjà : on ajoute une photo supplémentaire.
      const { error: iErr } = await (supabaseAdmin.from("order_history") as any).insert({
        commande_id: data.id,
        old_status: null,
        new_status: "verre_commande_justif",
        changed_by: context.userId,
        justif_path: filePath,
      });
      if (iErr) throw new Error(iErr.message);
      return { ok: true, path: filePath };
    }

    // L'UPDATE sur order_history n'est pas autorisé par RLS pour les rôles
    // applicatifs : on passe donc par le client privilégié.
    const { data: updated, error: uErr } = await supabaseAdmin
      .from("order_history")
      .update({ justif_path: filePath } as any)
      .eq("id", row.id)
      .select("id");
    if (uErr) throw new Error(uErr.message);
    if (!updated || updated.length === 0) {
      throw new Error("Impossible d'enregistrer le justificatif.");
    }

    return { ok: true, path: filePath };
  });

/** Supprime la photo justificative de l'action « Verre commandé ». */
export const deleteVerreCommandeJustif = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { isAdminUser } = await import("@/lib/server-roles");
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    const { data: cur, error: cErr } = await sb
      .from("commandes")
      .select("id, created_by")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cur) throw new Error("Commande introuvable");
    if (!isAdmin && cur.created_by !== context.userId) {
      throw new Error("Action réservée à l'agent de vente concerné.");
    }

    const { data: hist, error: hErr } = await sb
      .from("order_history")
      .select("id, justif_path")
      .eq("commande_id", data.id)
      .eq("new_status", "verre_commande")
      .order("changed_at", { ascending: false })
      .limit(1);
    if (hErr) throw new Error(hErr.message);
    const row = (hist ?? [])[0];
    if (!row?.justif_path) throw new Error("Aucun justificatif à supprimer.");

    // Au moins un justificatif doit rester : on promeut une photo
    // supplémentaire comme photo principale.
    const { data: extras, error: xErr } = await sb
      .from("order_history")
      .select("id, justif_path")
      .eq("commande_id", data.id)
      .eq("new_status", "verre_commande_justif")
      .not("justif_path", "is", null)
      .order("changed_at", { ascending: true });
    if (xErr) throw new Error(xErr.message);
    const nextExtra = (extras ?? [])[0];
    if (!nextExtra) {
      throw new Error(
        "Impossible de supprimer : au moins un justificatif « Verre commandé » est obligatoire.",
      );
    }

    await sb.storage.from("correction-annexes").remove([row.justif_path]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: dErr } = await (supabaseAdmin.from("order_history") as any)
      .delete()
      .eq("id", nextExtra.id);
    if (dErr) throw new Error(dErr.message);
    const { data: updated, error: uErr } = await supabaseAdmin
      .from("order_history")
      .update({ justif_path: nextExtra.justif_path } as any)
      .eq("id", row.id)
      .select("id");
    if (uErr) throw new Error(uErr.message);
    if (!updated || updated.length === 0) {
      throw new Error("Impossible de supprimer le justificatif.");
    }
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Correction admin : paiement non saisi à la livraison                */
/* ------------------------------------------------------------------ */

/** Liste les caisses ouvertes un jour donné (heure Casablanca) — admin. */
export const listCaissesForDate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin"],
      "Forbidden: réservé à l'admin",
    );
    const sb = context.supabase as any;
    const [y, m, d] = data.date.split("-").map(Number);
    // Journée heure Casablanca (UTC+1) exprimée en UTC.
    const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 3_600_000);
    const end = new Date(start.getTime() + 86_400_000);
    const { data: caisses, error } = await sb
      .from("caisses")
      .select("id, label, opened_at, status, agent_id, opened_by")
      .gte("opened_at", start.toISOString())
      .lt("opened_at", end.toISOString())
      .order("opened_at", { ascending: true });
    if (error) throw new Error(error.message);
    const ownerIds = Array.from(
      new Set(
        ((caisses ?? []) as any[])
          .map((c) => c.agent_id ?? c.opened_by)
          .filter(Boolean),
      ),
    ) as string[];
    const agents = await resolveAgentsMap(sb, ownerIds);
    return ((caisses ?? []) as any[]).map((c) => {
      const ownerId = c.agent_id ?? c.opened_by ?? null;
      return {
        id: c.id as string,
        label: (c.label as string | null) ?? null,
        opened_at: c.opened_at as string,
        status: c.status as string,
        agent_name: ownerId ? (agents[ownerId]?.name ?? null) : null,
      };
    });
  });

/**
 * Correction admin : enregistre un règlement oublié lors de la livraison.
 * - versement rattaché à la caisse choisie (jour de la livraison)
 * - entrée caisse correspondante
 * - reste de la commande recalculé + dette supprimée si soldée
 */
export const correctLivreeCommandePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        commande_id: z.string().uuid(),
        caisse_id: z.string().uuid(),
        amount: z.number().positive().max(99999999),
        note: z.string().trim().max(500).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin"],
      "Forbidden: correction réservée à l'admin",
    );
    const sb = context.supabase as any;

    const { data: cmd, error: cmdErr } = await sb
      .from("commandes")
      .select("id, numero_commande, status, montant, avance, client_id, clients(nom_complet)")
      .eq("id", data.commande_id)
      .maybeSingle();
    if (cmdErr) throw new Error(cmdErr.message);
    if (!cmd) throw new Error("Commande introuvable");
    if (cmd.status !== "livree")
      throw new Error("Correction possible uniquement sur une commande livrée");

    const { data: caisse, error: cErr } = await sb
      .from("caisses")
      .select("id, label")
      .eq("id", data.caisse_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!caisse) throw new Error("Caisse introuvable");

    const { data: vs, error: vErr } = await sb
      .from("versements")
      .select("amount")
      .eq("commande_id", data.commande_id);
    if (vErr) throw new Error(vErr.message);
    const sumVers = (vs ?? []).reduce(
      (s: number, v: any) => s + Number(v.amount),
      0,
    );
    const reste = Math.max(0, Number(cmd.montant) - Number(cmd.avance) - sumVers);
    if (reste <= 0) throw new Error("Cette commande est déjà entièrement payée");
    if (data.amount > reste + 0.001)
      throw new Error(
        `Le montant (${data.amount}) dépasse le reste à payer (${reste.toFixed(2)})`,
      );

    const clientNom = (cmd.clients?.nom_complet as string | null) ?? "Client";
    const cmdLabel = cmd.numero_commande ?? cmd.id;

    const { error: insErr } = await sb.from("versements").insert({
      commande_id: data.commande_id,
      client_id: cmd.client_id,
      caisse_id: data.caisse_id,
      amount: data.amount,
      note:
        data.note?.trim() ||
        "Correction — règlement non saisi à la livraison",
      created_by: context.userId,
    });
    if (insErr) throw new Error(insErr.message);

    await sb.from("transactions").insert({
      caisse_id: data.caisse_id,
      type: "entree",
      amount: data.amount,
      description: `Correction règlement récupération — ${cmdLabel} — ${clientNom}`,
      created_by: context.userId,
      is_manual: false,
    });

    const newReste = Math.max(0, reste - data.amount);
    await sb
      .from("commandes")
      .update({ reste: newReste })
      .eq("id", data.commande_id);

    // Supprimer l'éventuelle dette enregistrée si la commande est soldée.
    if (newReste <= 0) {
      try {
        await sb.from("dettes").delete().eq("commande_id", data.commande_id);
      } catch {
        // table absente ou RLS — la dette affichée est recalculée de toute façon
      }
    }

    await (sb.from("order_history") as any).insert({
      commande_id: data.commande_id,
      old_status: "correction_paiement",
      new_status: `reglement_${data.amount.toFixed(2)}`,
      changed_by: context.userId,
      device: getDeviceLabel(),
    });

    return { reste: newReste };
  });
