import { supabase } from "@/integrations/supabase/client";

export type AddonKey =
  | "gestion_carte"
  | "saisie_historique"
  | "recherche_correction"
  | "maintenance"
  | "qr_scan"
  | "mode_gele"
  | "auto_ouverture_caisse"
  | "traductions"
  | "recu_groupe"
  | "stats_commandes"
  | "rendez_vous"
  | "calendrier_facture"
  | "autoriser_agent_montage"
  | "imprimer_recu_transaction"
  | "vision_loin_pres"
  | "transfert"
  | "a_verifier"
  | "campagnes_ophtalmo"
  | "switch_account"
  | "transfert_transactions"
  | "cacher_caisse"
  | "whatsapp_finalise_auto"
  | "date_facture_vide"
  | "selection_multiple_commandes";

export type AddonSetting = {
  addon_key: AddonKey;
  enabled: boolean;
  updated_at: string | null;
  updated_by: string | null;
  config?: Record<string, unknown> | null;
};

export const ADDON_DEFS: { key: AddonKey; name: string; description: string }[] = [
  {
    key: "gestion_carte",
    name: "Gestion carte",
    description:
      "Active la génération et la gestion des cartes d'authenticité (popup après livraison, section Cartes, envoi WhatsApp).",
  },
  {
    key: "saisie_historique",
    name: "Saisie historique (Anciennes commandes)",
    description:
      "Permet aux agents de vente de saisir des commandes antérieures enregistrées sur papier.",
  },
  {
    key: "recherche_correction",
    name: "Recherche par correction",
    description:
      "Active la page de recherche des commandes par valeurs de sphère et cylindre (avec transposition).",
  },
  {
    key: "maintenance",
    name: "Mode maintenance",
    description:
      "Déconnecte automatiquement tous les utilisateurs sauf les administrateurs et empêche leur connexion. Un message s'affiche sur la page de connexion.",
  },
  {
    key: "qr_scan",
    name: "QR Code Scan",
    description:
      "Affiche un code QR dans la fiche monture de chaque commande et ajoute un bouton scanner (mobile / tablette) dans l'en-tête. Le scan d'une commande ouvre directement la fiche, ou la pop-up de livraison si la commande est « En réception ».",
  },
  {
    key: "mode_gele",
    name: "Mode gelé",
    description:
      "Passe l'application entière en lecture seule pour tous les utilisateurs (y compris admin). Toutes les actions d'ajout, de modification et de suppression sont masquées côté interface ET bloquées côté serveur. Les formulaires de recherche, les filtres, le tri croissant/décroissant et le raccourci Ctrl+F sont également désactivés dans toute l'app. L'impression reste disponible.",
  },
  {
    key: "auto_ouverture_caisse",
    name: "Auto-ouverture caisse",
    description:
      "Ouvre automatiquement la caisse de chaque agent de vente à l'heure choisie ci-dessous (heure Maroc, UTC+00), du lundi au samedi, si elle n'a pas encore été ouverte. Une seule caisse par agent et par journée (00:00 → 23:59). Le solde de démarrage est 0 et l'auto-fermeture est planifiée à 23:59.",
  },
  {
    key: "traductions",
    name: "Traductions (Arabe)",
    description:
      "Active le sélecteur de langue Arabe / Français dans l'en-tête et applique les traductions aux libellés supportés. Désactivé : l'application reste en français.",
  },
  {
    key: "recu_groupe",
    name: "Reçu groupé",
    description:
      "Permet de générer un reçu unique agrégeant plusieurs commandes d'un même client. Frontend uniquement — aucune trace persistante du groupe. Le caissier choisit les commandes à regrouper au moment de l'impression, depuis la fiche client.",
  },
  {
    key: "stats_commandes",
    name: "Statistiques commandes",
    description:
      "Active la page « Stats commandes » dans le tableau de bord admin (volume, statuts, agents, types, sources de correction et de monture, exports CSV/PDF).",
  },
  {
    key: "rendez_vous",
    name: "Rendez-vous",
    description:
      "Ajoute un champ « Rendez-vous » (3/6/9/12 mois) au formulaire de commande, une colonne « Rendez-vous » à la liste des clients, une section dédiée pour rappeler les clients à l'approche de leur date, et un indicateur clignotant dans l'en-tête. Les données existantes sont conservées lorsque l'addon est désactivé.",
  },
  {
    key: "calendrier_facture",
    name: "Calendrier facture",
    description:
      "Affiche un calendrier flottant (2 semaines) dans la liste des demandes mutuelles indiquant le nombre de factures mutuelle générées par jour (basé sur la date de facture). Le même compteur s'affiche à côté du champ « Date facture » dans les dialogues Créer / Modifier facture. Cliquer sur un jour filtre la liste — les jours passés restent visibles mais non cliquables.",
  },
  {
    key: "autoriser_agent_montage",
    name: "Autoriser agent de montage",
    description:
      "Autorise l'agent de montage à envoyer la réclamation au fournisseur (WhatsApp + « Marquer la réclamation envoyée ») et à recommander suite à une casse au montage (« Marquer la casse envoyée »), exactement comme l'agent de vente propriétaire de la commande.",
  },
  {
    key: "imprimer_recu_transaction",
    name: "Imprimer reçu transaction",
    description:
      "Ajoute un bouton dans l'en-tête (à côté de la cloche de notifications) qui imprime directement un ticket « Transaction » vierge (Nature entrée/sortie, Montant, Descriptif) avec un QR code qui ouvre la pop-up « Ajouter une transaction ».",
  },
  {
    key: "vision_loin_pres",
    name: "Vision de loin + Vision de près",
    description:
      "Ajoute le type « Vision de loin + Vision de près » au formulaire de commande (deux commandes créées en une seule saisie, champs partagés) et ouvre automatiquement le reçu groupé des deux commandes sur la fiche client après création. Désactivé : l'option disparaît du formulaire.",
  },
  {
    key: "transfert",
    name: "Transfert",
    description:
      "Ajoute un bloc « Transférer / تحويل » dans la fiche commande (sous « Doubler ») permettant à un agent de vente de transférer la propriété d'une commande (commande, correction, client et avance) à un autre agent de vente actif. L'avance n'est transférée que si la caisse de l'agent émetteur ouverte à la création et la caisse correspondante du destinataire sont toujours ouvertes.",
  },
  {
    key: "a_verifier",
    name: "À vérifier",
    description:
      "Ajoute une carte de filtre « À vérifier » dans la liste des commandes : commandes dont la date de livraison est dépassée d'au moins 1 jour et qui n'ont pas encore été finalisées par l'agent de montage.",
  },
  {
    key: "campagnes_ophtalmo",
    name: "Campagnes Ophtalmo",
    description:
      "Gestion des campagnes de dépistage et consultation ophtalmologique : campagnes (nom, date, médecin, lieu, prix de consultation), inscription des patients (clients de l'application) avec montant, payé, confirmé/appelé et examiné. Une carte « Campagnes Ophtalmo » apparaît sur le tableau de bord.",
  },
  {
    key: "transfert_transactions",
    name: "Transfert de transactions entre caisses",
    description:
      "Ajoute un bouton « Transférer » sur chaque ligne du journal de caisse (admin uniquement) permettant de déplacer une transaction vers une caisse antérieure du même agent de vente. Confirmation par code à 4 chiffres, date choisie dans un calendrier limité aux jours passés disposant d'une caisse. Chaque transfert est tracé dans les journaux d'addons.",
  },
  {
    key: "switch_account",
    name: "Se connecter en tant que",
    description:
      "Permet à l'administrateur de prendre la vraie session authentifiée d'un membre de l'équipe (RLS et journalisation avec les droits réels du membre), sans se déconnecter, et de revenir à sa session admin en un clic depuis un bandeau sticky. Réservé au rôle admin ; impossible de basculer vers un autre admin.",
  },
  {
    key: "cacher_caisse",
    name: "Cacher caisse",
    description:
      "Masque entièrement la caisse aux agents de vente : le montant à côté de leur nom est caché et le bloc devient non cliquable, le menu « Caisses » et la carte « Caisses » du tableau de bord disparaissent, l'accès à la fiche caisse et au journal est bloqué, le bloc « État de caisse » de Mon compte est retiré, la fermeture de caisse n'affiche plus le récapitulatif, le solde attendu ni l'écart, et la page Transactions ne montre que les entrées/sorties de la caisse actuellement ouverte (les transactions passées sont masquées). Les administrateurs ne sont pas concernés.",
  },
  {
    key: "whatsapp_finalise_auto",
    name: "Envoi automatique WhatsApp (commande finalisée)",
    description:
      "Envoie automatiquement le message WhatsApp « commande prête » au client dès qu'une commande passe au statut « Finalisée », via un webhook Make.com configuré ci-dessous. Chaque tentative est tracée dans les journaux d'addons et le message n'est jamais renvoyé deux fois pour la même commande.",
  },
  {
    key: "date_facture_vide",
    name: "Date facture vide",
    description:
      "Ajoute un interrupteur (désactivé par défaut) juste avant le champ « Date » dans Créer / Modifier facture. Activé : la date n'est pas imprimée sur la facture, seuls les « / / » restent pour l'écrire à la main. Active aussi la sélection multiple (cases à cocher + actions groupées) dans la liste des mutuelles ; désactivé, la sélection multiple est masquée.",
  },
  {
    key: "selection_multiple_commandes",
    name: "Sélection multiple commandes",
    description:
      "Ajoute une colonne de sélection (avec « Tout sélectionner » limité à la page en cours) dans la liste des commandes. Dès qu'une commande est sélectionnée : Imprimer fiche, Imprimer reçu client, ou Imprimer reçu client + reçu compta, pour toutes les commandes sélectionnées.",
  },
];

const sb = () => supabase as any;

const WITH_CONFIG = "addon_key, enabled, updated_at, updated_by, config";
const NO_CONFIG = "addon_key, enabled, updated_at, updated_by";

export async function listAddons(): Promise<AddonSetting[]> {
  let { data, error } = await sb().from("addons_settings").select(WITH_CONFIG);
  if (error && (error as any).code === "42703") {
    ({ data, error } = await sb().from("addons_settings").select(NO_CONFIG));
  }
  if (error) {
    if ((error as any).code === "42P01") return [];
    throw new Error(error.message);
  }
  return (data as AddonSetting[]) ?? [];
}

export async function getAddon(key: AddonKey): Promise<AddonSetting | null> {
  let { data, error } = await sb()
    .from("addons_settings")
    .select(WITH_CONFIG)
    .eq("addon_key", key)
    .maybeSingle();
  if (error && (error as any).code === "42703") {
    ({ data, error } = await sb()
      .from("addons_settings")
      .select(NO_CONFIG)
      .eq("addon_key", key)
      .maybeSingle());
  }
  if (error) {
    if ((error as any).code === "42P01") return null;
    throw new Error(error.message);
  }
  return (data as AddonSetting) ?? null;
}

export async function setAddonEnabled(key: AddonKey, enabled: boolean): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;
  const { error } = await sb()
    .from("addons_settings")
    .upsert(
      { addon_key: key, enabled, updated_by: uid, updated_at: new Date().toISOString() },
      { onConflict: "addon_key" },
    );
  if (error) throw new Error(error.message);
}

// Fusionne une config partielle (jsonb) sur un addon.
export async function setAddonConfig(
  key: AddonKey,
  patch: Record<string, unknown>,
): Promise<void> {
  const current = await getAddon(key);
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;
  const { error } = await sb()
    .from("addons_settings")
    .upsert(
      {
        addon_key: key,
        enabled: current?.enabled ?? false,
        config: { ...(current?.config ?? {}), ...patch },
        updated_by: uid,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "addon_key" },
    );
  if (error) throw new Error(error.message);
}
