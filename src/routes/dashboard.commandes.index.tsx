import { PrintLabel } from "@/components/PrintLabel";
import { useT } from "@/lib/i18n";
import { useListReset } from "@/lib/list-reset";
import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate, Link, useRouterState } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, ShoppingCart, AlertCircle, AlertTriangle, RefreshCw, MessageCircle, Search, X, Phone, Eye, Trash2, Undo2, Printer, CreditCard, ListFilter, Download, Wallet, Calculator, QrCode, Hand, Upload, Glasses, Image as ImageIcon, Camera } from "lucide-react";
import { pickupTelHref, pickupWhatsappNumber } from "@/lib/whatsapp-pickup";
import { PHONE_MISSING_LABEL, isValidPhone } from "@/lib/phone";
import { CommanderFournisseurDialog } from "@/components/CommanderFournisseurDialog";
import { PickupWhatsappDialog } from "@/components/PickupWhatsappDialog";
import { ReclamationWhatsappDialog } from "@/components/ReclamationWhatsappDialog";
import { DuplicateCommandeDialog } from "@/components/DuplicateCommandeDialog";
import { Copy } from "lucide-react";
import { reclamationSummary } from "@/lib/whatsapp-reclamation";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { ClientSearchAutocomplete } from "@/components/ClientSearchAutocomplete";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { listCommandes, isCaisseOpen, deleteCommande, restoreCommande, getCurrentMonthlyCount, getReclamationJustifUrl, uploadProblemJustif, uploadVerreCommandeJustif } from "@/lib/commandes.functions";
import { JustifOnlyDialog } from "@/components/JustifOnlyDialog";
import { AnnexesLightbox } from "@/components/AnnexesLightbox";
import { PurgeCommandeButton } from "@/components/PurgeCommandeButton";

import { CommandeVersementsListDialog } from "@/components/CommandeVersementsListDialog";
import { CommandeVersementButton } from "@/components/CommandeVersementButton";
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS, TYPE_COLORS, CASSE_EYE_LABELS, EYES_ORDERED_SHORT } from "@/lib/commande-labels";
import { formatCorrectionDisplay } from "@/lib/correction-display";
import { listCorrectionAnnexes } from "@/lib/correction-annexes.functions";
import { getAnnexeSignedUrls } from "@/lib/correction-annexes";
import { CommandeQuickActions } from "@/components/CommandeQuickActions";
import { CarteRowIcon, useCartesByCommande } from "@/components/CarteRowIcon";
import { useAddon } from "@/hooks/useAddon";
import { useFrozen } from "@/hooks/useFrozen";
import { DeleteCommandeDialog } from "@/components/DeleteCommandeDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { CommandeStatus } from "@/lib/commandes.functions";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { DeliveryCalendar } from "@/components/DeliveryCalendar";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { useAgentFilter } from "@/hooks/useAgentFilter";
import { AgentFilterBadge } from "@/components/AgentFilterBadge";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";
import { ImprComptaButton } from "@/components/ImprComptaButton";
import { RecuWhatsappButton } from "@/components/RecuWhatsappButton";
import { PrintWorkSheetDirect } from "@/components/PrintWorkSheetDirect";
import { BulkPrintRunner, type BulkPrintMode, type BulkPrintItem } from "@/components/BulkPrintRunner";
import { Checkbox } from "@/components/ui/checkbox";
import { openBrowserPrint } from "@/lib/print/print";
import {
  SortableTableHead,
  sortByColumn,
  type ColumnSort,
} from "@/components/SortableTableHead";



export const Route = createFileRoute("/dashboard/commandes/")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente", "agent_montage", "imprimeur"]}>
      <CommandesListPage />
    </RoleGuard>
  ),
});

type CommandeRow = {
  id: string;
  numero_commande: string | null;
  monthly_position?: number | null;

  status: CommandeStatus;
  type: string;
  montant: number;
  avance: number;
  total_avance?: number;
  reste: number;
  urgent: boolean;
  eyes_ordered: "both" | "od" | "og" | null;
  created_at: string;
  date_livraison: string | null;
  date_commande?: string | null;
  delivered_at: string | null;
  finalized_at?: string | null;
  client_id: string;
  prescription_id?: string | null;
  monture_source: string | null;
  monture_marque: string | null;
  monture_client_provided: boolean | null;
  monture_client_called_at: string | null;
  monture_client_received_at: string | null;
  monture_demande_at?: string | null;
  reception_client_called_at: string | null;
  type_verres: string | null;
  od_sphere?: number | null;
  od_cylinder?: number | null;
  od_axe?: number | null;
  od_addition?: number | null;
  og_sphere?: number | null;
  og_cylinder?: number | null;
  og_axe?: number | null;
  og_addition?: number | null;
  casse_eye: string | null;
  casse_note: string | null;
  casse_at: string | null;
  casse_sent_at?: string | null;
  casse_resolved_at?: string | null;
  clients: {
    nom_complet: string;
    date_naissance?: string | null;
    telephone?: string | null;
    whatsapp?: string | null;
    mutuelle?: string | null;
    mutuelle_autre?: string | null;
    cin?: string | null;
    email?: string | null;
  } | null;
  prescriptions: { type: string; date_prescription: string } | null;
  reclamation_detail?: { od?: string | null; og?: string | null } | null;  // ← ajouter
  reclamation_resolved_at?: string | null;  // ← ajouter aussi (déjà utilisé ligne 115)
  reclamation_sent_at?: string | null;
  reclamation_justif_path?: string | null;
  fournisseurs?: { id: string; nom: string; telephone?: string | null; whatsapp?: string | null } | null;
  caisse_id?: string | null;
  deleted_at?: string | null;
  deleted_by?: string | null;
  deletion_reason?: string | null;
  deletion_caisse_id?: string | null;
  status_before_delete?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  verre_commande_par?: string | null;
  verre_commande_at?: string | null;
  verre_commande_justif_path?: string | null;
};

type FilterKey =
  | "problemes"
  | "today"
  | "late"
  | "en_cours"
  | "commande_creee"
  | "all"
  | "livree"
  | "a_traiter"
  | "en_montage"
  | "finalise"
  | "a_verifier"
  | "supprimees"
  | "gratuite";

type SortKey =
  | "livraison_asc"
  | "livraison_desc"
  | "livraison_effective_desc"
  | "finalisation_desc"
  | "suppression_desc"
  | "creation_asc"
  | "creation_desc"
  | "numero_desc"
  | "status"
  | "client";

// Tri par défaut appliqué quand on clique sur une carte filtre.
const FILTER_DEFAULT_SORT: Record<FilterKey, SortKey> = {
  problemes: "creation_desc",
  today: "creation_desc",
  late: "livraison_asc",
  en_cours: "creation_desc",
  commande_creee: "creation_desc",
  all: "creation_desc",
  livree: "livraison_effective_desc",
  a_traiter: "creation_desc",
  en_montage: "creation_desc",
  finalise: "finalisation_desc",
  a_verifier: "finalisation_desc",
  supprimees: "suppression_desc",
  gratuite: "creation_desc",
};

const FILTER_STORAGE_KEY = "commandes-filter-v2";
const SORT_STORAGE_KEY = "commandes-sort-v2";
const SEARCH_STORAGE_KEY = "commandes-search-v1";
const CHIPS_STORAGE_KEY = "commandes-active-chips-v1";

// Date à laquelle la commande a réellement été marquée livrée.
// Les enregistrements plus anciens n'ont pas d'entrée dans le journal des
// statuts : on retombe sur la livraison prévue pour garder un tri cohérent.
const deliveredAtOf = (c: CommandeRow): string | null =>
  c.delivered_at ?? (c.date_livraison ? `${c.date_livraison}T23:59:59` : null);


const fmtCorr = (n: number | null | undefined, withSign = true): string => {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  if (Number.isNaN(v)) return "—";
  return (withSign && v > 0 ? "+" : "") + v.toFixed(2);
};

function CorrectionLine({
  eye,
  c,
}: {
  eye: "od" | "og";
  c: CommandeRow;
}) {
  const sph = c[`${eye}_sphere` as const];
  const cyl = c[`${eye}_cylinder` as const];
  const axe = c[`${eye}_axe` as const];
  const add = c[`${eye}_addition` as const];
  if (sph == null && cyl == null && axe == null && add == null) return null;
  const showAddition = c.type === "double_foyer" || c.type === "progressif";
  return (
    <div className="font-mono text-xs text-foreground">
      <div>
        <span className="inline-block w-6 rounded bg-amber-500 px-1 py-0.5 text-center text-[10px] font-bold uppercase tracking-wide text-white">
          {eye}
        </span>
      </div>
      <div className="font-semibold">
        {formatCorrectionDisplay(sph as any, cyl as any, axe as any, add as any, showAddition)}
      </div>
    </div>
  );
}

function CorrectionBlock({
  c,
  annexes,
  onOpenJustifs,
}: {
  c: CommandeRow;
  annexes?: { path: string; name: string }[];
  onOpenJustifs?: (paths: string[]) => void;
}) {
  const eyes = c.eyes_ordered ?? "both";
  const showOD = eyes === "both" || eyes === "od";
  const showOG = eyes === "both" || eyes === "og";
  const paths = (annexes ?? []).map((a) => a.path);
  return (
    <div className="flex flex-col gap-0.5 rounded-md border border-border/60 bg-muted/30 p-1.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        Correction
      </p>
      {showOD && <CorrectionLine eye="od" c={c} />}
      {showOG && <CorrectionLine eye="og" c={c} />}
      {paths.length > 0 && onOpenJustifs && (
        <div className="mt-1 flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="icon"
            title={
              paths.length > 1
                ? `Voir les ${paths.length} photos justificatives`
                : "Voir la photo justificative"
            }
            aria-label="Voir les photos justificatives de la correction"
            onClick={(e) => {
              e.stopPropagation();
              onOpenJustifs(paths);
            }}
            className="relative h-7 w-7 border-primary/50 text-primary shadow-sm hover:bg-primary/10"
          >
            <Camera className="h-4 w-4" />
            {paths.length > 1 && (
              <span className="pointer-events-none absolute -right-1.5 -top-1.5 rounded-full bg-primary px-1 text-[9px] font-bold leading-[14px] text-primary-foreground">
                {paths.length}
              </span>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

function MontureChips({ c }: { c: CommandeRow }) {
  if (c.monture_source === "boutique") {
    return (
      <span className="inline-flex w-fit items-center gap-1 rounded-full border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
        <Glasses className="h-3 w-3" />
        Monture boutique
      </span>
    );
  }
  if (c.monture_source === "donnee") {
    return (
      <span className="inline-flex w-fit items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
        <Glasses className="h-3 w-3" />
        Monture client
      </span>
    );
  }
  return null;
}


const hasVersements = (c: CommandeRow) =>
  Number(c.montant) - Number((c as any).avance ?? 0) - Number(c.reste) > 0.005;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const todayISO = () => {
  const d = new Date();
  const tz = d.getTimezoneOffset();
  return new Date(d.getTime() - tz * 60000).toISOString().slice(0, 10);
};

const PROBLEM_CLEARED_STATUSES = new Set<CommandeStatus>([
  "finalise",
  "en_reception",
  "livree",
]);

const isProblemClearedByStatus = (c: { status?: string | null }) =>
  PROBLEM_CLEARED_STATUSES.has(c.status as CommandeStatus);

const isReclamationActive = (c: CommandeRow) =>
  Boolean(
    c.reclamation_detail &&
      !c.reclamation_resolved_at &&
      !isProblemClearedByStatus(c),
  );

const isCasseActive = (c: {
  status?: string | null;
  casse_eye?: string | null;
  casse_at?: string | null;
  casse_resolved_at?: string | null;
}) =>
  Boolean(
    c.casse_eye &&
      c.casse_at &&
      !c.casse_resolved_at &&
      !isProblemClearedByStatus(c),
  );

const A_TRAITER_STATUSES = [
  "verre_commande",
  "reception_partielle",
  "verre_recu",
  "en_montage",
  "casse_montage",
];

function matchesFilter(
  c: CommandeRow,
  filter: FilterKey,
  today: string,
  isMontage = false,
): boolean {
  if (filter === "supprimees") return Boolean(c.deleted_at);
  // "Commande créée" exclut les commandes supprimées
  if (filter === "commande_creee") {
    if (c.deleted_at) return false;
    return c.status === "commande_creee";
  }
  // Exclude deleted from all other filters
  if (c.deleted_at) return false;
  switch (filter) {
    case "all":
      return true;
    case "problemes":
      return isReclamationActive(c) || isCasseActive(c);
    case "today":
      if (isMontage) {
        return (
          A_TRAITER_STATUSES.includes(c.status as string) &&
          c.date_livraison === today
        );
      }
      return c.status !== "livree" && c.date_livraison === today;
    case "late":
      return Boolean(
        (c.finalized_at || c.status === "finalise") &&
          c.status !== "livree" &&
          c.date_livraison &&
          c.date_livraison < today,
      );

    case "en_cours":
      // Toutes les commandes non livrées
      return c.status !== "livree";
    case "livree":
      return c.status === "livree";
    case "a_traiter":
      return A_TRAITER_STATUSES.includes(c.status as string);
    case "en_montage":
      return c.status === "en_montage";
    case "a_verifier": {
      if (c.status === "livree") return false;
      if (c.finalized_at || c.status === "finalise") return false;
      if (!c.date_livraison) return false;
      return c.date_livraison < today;
    }
    case "finalise":
      if (isMontage) {
        return Boolean(c.finalized_at) || c.status === "finalise";
      }
      return c.status === "finalise";
    case "gratuite":
      return Number(c.montant ?? 0) <= 0.005 && Number(c.avance ?? 0) <= 0.005;
  }
  return false;
}

type Tone = "red" | "orange" | "amber" | "blue" | "gray" | "emerald";
type FilterCard = { key: FilterKey; label: string; tone: Tone };

const CARD_LABELS_AR: Record<FilterKey, string> = {
  problemes: "مشكل",
  today: "يجب تسليمها اليوم",
  late: "متأخرة",
  a_verifier: "المرجو التحقق",
  commande_creee: "لم يتم طلبها بعد",
  en_cours: "جاري العمل عليها",
  finalise: "تم إتمامها",
  all: "كل الطلبات",
  livree: "تم تسليمها",
  supprimees: "تم مسحها",
  a_traiter: "جاري العمل عليها",
  en_montage: "في التركيب",
  gratuite: "مجانا",
};

const SALES_CARDS: FilterCard[] = [
  { key: "problemes", label: "Problèmes", tone: "red" },
  { key: "today", label: "À livrer aujourd'hui", tone: "orange" },
  { key: "late", label: "En retard", tone: "amber" },
  { key: "commande_creee", label: "Commande créée", tone: "blue" },
  { key: "en_cours", label: "En cours", tone: "blue" },
  { key: "finalise", label: "Finalisées", tone: "emerald" },
  { key: "gratuite", label: "Gratuite", tone: "emerald" },
  { key: "all", label: "Toutes", tone: "gray" },
  { key: "livree", label: "Livrées", tone: "emerald" },
  { key: "supprimees", label: "Supprimées", tone: "gray" },
];


const MONTAGE_CARDS: FilterCard[] = [
  { key: "problemes", label: "Problèmes", tone: "red" },
  { key: "a_traiter", label: "À traiter", tone: "orange" },
  { key: "today", label: "À livrer aujourd'hui", tone: "amber" },
  { key: "finalise", label: "Finalisées", tone: "emerald" },
  { key: "gratuite", label: "Gratuite", tone: "emerald" },
];

type VisionFilterDef = { id: string; label: string };

const VISION_FILTERS: VisionFilterDef[] = [
  { id: "all", label: "Tous" },
  { id: "vision_loin", label: "VL" },
  { id: "vision_pres", label: "VP" },
  { id: "double_foyer", label: "Double Foyer" },
  { id: "progressif", label: "Progressif" },
  { id: "lentilles", label: "Lentilles" },
];

type MontureFilter = "all" | "boutique" | "donnee";

const MONTURE_FILTERS: { id: MontureFilter; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "boutique", label: "Boutique" },
  { id: "donnee", label: "Client" },
];


type ChipDef = { id: string; label: string; match: (c: CommandeRow) => boolean };

const CHIP_VERRE_COMMANDE: ChipDef = {
  id: "verre_commande",
  label: "Verre commandé",
  match: (c) => c.status === "verre_commande",
};
const CHIP_VERRE_RECU: ChipDef = {
  id: "verre_recu",
  label: "Verre reçu",
  match: (c) => c.status === "verre_recu",
};
const CHIP_EN_MONTAGE: ChipDef = {
  id: "en_montage",
  label: "En montage",
  match: (c) => c.status === "en_montage",
};
const CHIP_RECLAMATION: ChipDef = {
  id: "reclamation",
  label: "Réclamation",
  match: (c) => isReclamationActive(c),
};
const CHIP_CASSE: ChipDef = {
  id: "casse_montage",
  label: "Casse montage",
  match: (c) => isCasseActive(c),
};
const CHIP_RECEPTION_PARTIELLE: ChipDef = {
  id: "reception_partielle",
  label: "Réception partielle",
  match: (c) => (c.status as string) === "reception_partielle",
};
const CHIP_FINALISE: ChipDef = {
  id: "finalise",
  label: "Finalisé",
  match: (c) => c.status === "finalise",
};
const CHIP_SOLDEE: ChipDef = {
  id: "soldee",
  label: "Payée",
  match: (c) => Number(c.reste ?? 0) <= 0.005,
};
const CHIP_EN_RECEPTION: ChipDef = {
  id: "en_reception",
  label: "En réception",
  match: (c) => (c.status as string) === "en_reception",
};
const CHIP_TEL_ABSENT: ChipDef = {
  id: "tel_absent",
  label: "Tél. absent",
  match: (c) =>
    !isValidPhone(c.clients?.telephone) && !isValidPhone(c.clients?.whatsapp),
};

const STATUS_CHIP_COLOR: Record<string, string> = {
  verre_commande: "bg-blue-500 text-white border-blue-500",
  reception_partielle: "bg-violet-500 text-white border-violet-500",
  reclamation: "bg-orange-500 text-white border-orange-500",
  verre_recu: "bg-cyan-500 text-white border-cyan-500",
  en_montage: "bg-indigo-500 text-white border-indigo-500",
  finalise: "bg-green-500 text-white border-green-500",
  en_reception: "bg-teal-500 text-white border-teal-500",
  casse_montage: "bg-red-500 text-white border-red-500",
  livree: "bg-gray-500 text-white border-gray-500",
};

function chipsForCard(card: FilterKey, isMontage: boolean): ChipDef[] {
  if (card === "problemes") return [CHIP_RECLAMATION, CHIP_CASSE];
  if (card === "en_cours") {
    return [
      CHIP_VERRE_COMMANDE,
      CHIP_RECEPTION_PARTIELLE,
      CHIP_RECLAMATION,
      CHIP_CASSE,
      CHIP_SOLDEE,
      CHIP_VERRE_RECU,
      CHIP_EN_MONTAGE,
      CHIP_FINALISE,
    ];
  }
  if (card === "today") {
    if (isMontage) {
      return [
        CHIP_VERRE_COMMANDE,
        CHIP_RECEPTION_PARTIELLE,
        CHIP_RECLAMATION,
        CHIP_CASSE,
      ];
    }
    return [
      CHIP_VERRE_COMMANDE,
      CHIP_VERRE_RECU,
      CHIP_EN_MONTAGE,
      CHIP_FINALISE,
    ];
  }
  if (card === "late") {
    if (isMontage) {
      return [
        CHIP_VERRE_COMMANDE,
        CHIP_RECEPTION_PARTIELLE,
        CHIP_RECLAMATION,
        CHIP_CASSE,
        CHIP_SOLDEE,
      ];
    }
    return [
      CHIP_VERRE_COMMANDE,
      CHIP_VERRE_RECU,
      CHIP_EN_MONTAGE,
      CHIP_FINALISE,
      CHIP_SOLDEE,
    ];
  }

  if (card === "a_traiter") {
    if (isMontage) {
      return [
        CHIP_VERRE_COMMANDE,
        CHIP_RECEPTION_PARTIELLE,
        CHIP_RECLAMATION,
        CHIP_CASSE,
      ];
    }
    return [
      CHIP_VERRE_COMMANDE,
      CHIP_RECEPTION_PARTIELLE,
      CHIP_RECLAMATION,
      CHIP_VERRE_RECU,
      CHIP_EN_MONTAGE,
      CHIP_CASSE,
    ];
  }
  if (card === "a_verifier") {
    return [
      CHIP_VERRE_COMMANDE,
      CHIP_RECEPTION_PARTIELLE,
      CHIP_RECLAMATION,
      CHIP_CASSE,
      CHIP_SOLDEE,
      CHIP_VERRE_RECU,
      CHIP_EN_MONTAGE,
      CHIP_EN_RECEPTION,
    ];
  }
  if (card === "en_montage") return [CHIP_EN_MONTAGE];
  if (card === "finalise") return [CHIP_SOLDEE, CHIP_TEL_ABSENT];
  return [];

}



const TONE_STYLES: Record<
  Tone,
  { active: string; idle: string; count: string }
> = {
  red: {
    active: "border-red-500 bg-red-500/10",
    idle: "border-border bg-card hover:border-red-500/40 hover:bg-red-500/5",
    count: "text-red-600 dark:text-red-400",
  },
  orange: {
    active: "border-orange-500 bg-orange-500/10",
    idle: "border-border bg-card hover:border-orange-500/40 hover:bg-orange-500/5",
    count: "text-orange-600 dark:text-orange-400",
  },
  amber: {
    active: "border-amber-500 bg-amber-500/10",
    idle: "border-border bg-card hover:border-amber-500/40 hover:bg-amber-500/5",
    count: "text-amber-600 dark:text-amber-400",
  },
  blue: {
    active: "border-blue-500 bg-blue-500/10",
    idle: "border-border bg-card hover:border-blue-500/40 hover:bg-blue-500/5",
    count: "text-blue-600 dark:text-blue-400",
  },
  gray: {
    active: "border-foreground/40 bg-muted",
    idle: "border-border bg-card hover:bg-muted",
    count: "text-foreground",
  },
  emerald: {
    active: "border-emerald-500 bg-emerald-500/10",
    idle: "border-border bg-card hover:border-emerald-500/40 hover:bg-emerald-500/5",
    count: "text-emerald-600 dark:text-emerald-400",
  },
};

function CommandesListPage() {
  const t = useT();
  const { role, user } = useAuth();
  const navigate = useNavigate();

  const fetchList = useServerFn(listCommandes);
  const fetchCaisse = useServerFn(isCaisseOpen);
  const doDelete = useServerFn(deleteCommande);
  const doRestore = useServerFn(restoreCommande);
  const fetchMonthlyCount = useServerFn(getCurrentMonthlyCount);

  const qc = useQueryClient();

  const [deleteTarget, setDeleteTarget] = useState<CommandeRow | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<CommandeRow | null>(null);
  const [printCommandeId, setPrintCommandeId] = useState<string | null>(null);
  const { enabled: multiSelectEnabled } = useAddon("selection_multiple_commandes");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkJob, setBulkJob] = useState<{ mode: BulkPrintMode; items: BulkPrintItem[] } | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (vars: { id: string; reason: string }) =>
      doDelete({ data: vars }),
    onSuccess: () => {
      toast.success("Commande supprimée");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
      qc.invalidateQueries({ queryKey: ["caisse-open-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => doRestore({ data: { id } }),
    onSuccess: () => {
      toast.success("Commande rétablie");
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doUploadJustif = useServerFn(uploadProblemJustif);
  const [justifTarget, setJustifTarget] = useState<{
    id: string;
    numero: string;
    kind: "casse" | "reclamation";
  } | null>(null);
  const justifMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      kind: "casse" | "reclamation";
      file: File;
    }) => {
      const arrayBuf = await vars.file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      return doUploadJustif({
        data: {
          id: vars.id,
          kind: vars.kind,
          justif: {
            name: vars.file.name,
            type: vars.file.type,
            size: vars.file.size,
            base64,
          },
        },
      });
    },
    onSuccess: () => {
      toast.success("Justificatif ajouté");
      setJustifTarget(null);
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ---- Justificatif « Verre commandé » (ajout + visualisation) ----
  const doSignJustif = useServerFn(getReclamationJustifUrl);
  const doUploadVerreJustif = useServerFn(uploadVerreCommandeJustif);
  const [verreJustifTarget, setVerreJustifTarget] = useState<{
    id: string;
    numero: string;
  } | null>(null);
  const [verreJustifGallery, setVerreJustifGallery] = useState<{
    items: { url: string; name: string }[];
    index: number;
  } | null>(null);

  const openVerreJustifPhotos = async (paths: string[]) => {
    if (paths.length === 0) return;
    try {
      const items = await Promise.all(
        paths.map(async (path) => {
          const { url } = await doSignJustif({ data: { path } });
          return { url, name: path.split("/").pop() || "justificatif.jpg" };
        }),
      );
      const usable = items.filter((i) => i.url);
      if (usable.length === 0) throw new Error("Photo indisponible");
      setVerreJustifGallery({ items: usable, index: 0 });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  // Justificatifs de correction (annexes) — même carrousel que « verre commandé »
  const openCorrectionAnnexes = async (paths: string[]) => {
    if (paths.length === 0) return;
    try {
      const urls = await getAnnexeSignedUrls(paths);
      const usable = paths
        .map((path) => ({
          url: urls[path] ?? "",
          name: path.split("/").pop() || "justificatif.jpg",
        }))
        .filter((i) => i.url);
      if (usable.length === 0) throw new Error("Photo indisponible");
      setVerreJustifGallery({ items: usable, index: 0 });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const verreJustifMutation = useMutation({
    mutationFn: async (vars: { id: string; file: File }) => {
      const bytes = new Uint8Array(await vars.file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return doUploadVerreJustif({
        data: {
          id: vars.id,
          justif: {
            name: vars.file.name,
            type: vars.file.type,
            size: vars.file.size,
            base64: btoa(binary),
          },
        },
      });
    },
    onSuccess: () => {
      toast.success("Justificatif ajouté");
      setVerreJustifTarget(null);
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });




  const { data: rows, isLoading } = useQuery({
    queryKey: ["commandes-list"],
    queryFn: () => fetchList(),
    refetchInterval: role === "imprimeur" ? 15_000 : false,
    refetchOnWindowFocus: role === "imprimeur",
  });


  const { data: monthlyCount } = useQuery({
    queryKey: ["commandes-monthly-count"],
    queryFn: () => fetchMonthlyCount(),
  });


  const { data: openCaisse, isLoading: caisseStatusLoading } = useQuery({
    queryKey: ["caisse-open-status"],
    queryFn: () => fetchCaisse(),
  });

  const isMontageOnly = role === "agent_montage";
  // Snapshot QR (agent de montage / mobile) : affiche une seule ligne commande.
  const snapParam = useRouterState({
    select: (st) => (st.location.search as { snap?: string } | undefined)?.snap ?? null,
  });
  const [snapId, setSnapId] = useState<string | null>(null);
  useEffect(() => {
    if (snapParam) setSnapId(snapParam);
  }, [snapParam]);
  const isAdmin = role === "admin";
  const isImprimeur = role === "imprimeur";
  const showAgentControls = isAdmin || isMontageOnly;

  const { data: agentsList = [] } = useActiveAgents("agent_vente");
  const { selectedAgent, setSelectedAgent, clearFilter: clearAgentFilter } = useAgentFilter("commandes");
  const selectedAgentName =
    agentsList.find((a) => a.id === selectedAgent)?.name ?? null;

  // Agent montage : masque uniquement les commandes supprimées.
  const rawList = useMemo(() => {
    const all = (rows as CommandeRow[] | undefined) ?? [];
    let filtered = isMontageOnly
      ? all.filter((c) => !c.deleted_at)
      : all;
    if (showAgentControls && selectedAgent) {
      filtered = filtered.filter((c) => c.created_by === selectedAgent);
    }
    return filtered;
  }, [rows, isMontageOnly, showAgentControls, selectedAgent]);

  const { enabled: aVerifierEnabled } = useAddon("a_verifier");
  const cards = useMemo(() => {
    const base = isMontageOnly ? MONTAGE_CARDS : SALES_CARDS;
    if (!aVerifierEnabled) return base;
    const withCard = [...base];
    const at = withCard.findIndex((c) => c.key === "late");
    const card: FilterCard = { key: "a_verifier", label: "À vérifier", tone: "red" };
    if (at >= 0) withCard.splice(at + 1, 0, card);
    else withCard.push(card);
    return withCard;
  }, [isMontageOnly, aVerifierEnabled]);
  const defaultFallback: FilterKey = isMontageOnly ? "a_traiter" : "en_cours";

  // Filtre par défaut à chaque arrivée/refresh ; on ne consomme la valeur
  // stockée qu'une seule fois (deep-link depuis les bannières).
  const [filter, setFilter] = useState<FilterKey>(() => {
    if (typeof window === "undefined") return defaultFallback;
    const stored = sessionStorage.getItem(FILTER_STORAGE_KEY) as FilterKey | null;
    sessionStorage.removeItem(FILTER_STORAGE_KEY);
    return stored || defaultFallback;
  });
  const [sort, setSort] = useState<SortKey>(
    () => FILTER_DEFAULT_SORT[filter] ?? "creation_desc",
  );
  const prevFilterRef = useRef<FilterKey>(filter);
  useEffect(() => {
    if (prevFilterRef.current !== filter) {
      const def = FILTER_DEFAULT_SORT[filter] ?? "creation_desc";
      if (sort !== def) setSort(def);
    }
    prevFilterRef.current = filter;
  }, [filter, sort]);
  const [colSort, setColSort] = useState<
    ColumnSort<"numero" | "agent" | "client" | "creee" | "livraison" | "montant" | "avance" | "reste">
  >(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [desktopView, setDesktopView] = useDesktopView("commandes");
  const [search, setSearch] = useState<string>("");

  const [orderFournisseurId, setOrderFournisseurId] = useState<string | null>(null);
  const [orderFournisseurCopyId, setOrderFournisseurCopyId] = useState<string | null>(null);
  const [recommanderCasseId, setRecommanderCasseId] = useState<string | null>(null);
  const [recommanderCasseCopyId, setRecommanderCasseCopyId] = useState<string | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<{ id: string; nom: string | null } | null>(null);
  const [versementsTarget, setVersementsTarget] = useState<CommandeRow | null>(null);
  const [pickupWa, setPickupWa] = useState<CommandeRow | null>(null);
  const [pickupCopy, setPickupCopy] = useState<CommandeRow | null>(null);
  const [reclamWa, setReclamWa] = useState<CommandeRow | null>(null);
  const [reclamCopy, setReclamCopy] = useState<CommandeRow | null>(null);
  const [frameWa, setFrameWa] = useState<CommandeRow | null>(null);
  const [frameCopy, setFrameCopy] = useState<CommandeRow | null>(null);

  const [activeChips, setActiveChips] = useState<Set<string>>(new Set());
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [withCasse, setWithCasse] = useState(false);
  const [withReclam, setWithReclam] = useState(false);
  const [withDette, setWithDette] = useState(false);
  const [dupGrouped, setDupGrouped] = useState(false);
  const [vlvpGrouped, setVlvpGrouped] = useState(false);
  const [visionFilter, setVisionFilter] = useState<string[]>(["all"]);
  const [montureFilter, setMontureFilter] = useState<MontureFilter>("all");
  const [cardStatutFilter, setCardStatutFilter] = useState<"all" | "envoyee" | "non_envoyee">("all");
  const [onlyMissingPhone, setOnlyMissingPhone] = useState(false);
  const listTopRef = useRef<HTMLDivElement>(null);

  // Après un clic sur une carte filtre : scroller jusqu'à la 1re commande du filtre
  const scrollToFirstCommande = () => {
    if (typeof window === "undefined") return;
    requestAnimationFrame(() => {
      setTimeout(() => {
        listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  };


  const { enabled: carteAddonEnabled } = useAddon("gestion_carte");
  const { data: cartesMap } = useCartesByCommande();

  // Hydrate chips from sessionStorage once (e.g. banner deep-link), then reset on filter change
  const [chipsHydrated, setChipsHydrated] = useState(false);
  useEffect(() => {
    if (chipsHydrated) {
      setActiveChips(new Set());
      setWithCasse(false);
      setWithReclam(false);
      return;
    }
    if (typeof window !== "undefined") {
      const raw = sessionStorage.getItem(CHIPS_STORAGE_KEY);
      if (raw) {
        try {
          const ids = JSON.parse(raw) as string[];
          setActiveChips(new Set(ids));
        } catch {}
        sessionStorage.removeItem(CHIPS_STORAGE_KEY);
      }
    }
    setChipsHydrated(true);
  }, [filter, chipsHydrated]);



  useListReset(() => {
    setSearch("");
    setFilter(defaultFallback);
    setSort("creation_desc");
    setColSort(null);
    setActiveChips(new Set());
    setDateFrom("");
    setDateTo("");
    setWithCasse(false);
    setWithReclam(false);
    setWithDette(false);
    setDupGrouped(false);
    setVlvpGrouped(false);
    setVisionFilter(["all"]);
    setMontureFilter("all");
    setCardStatutFilter("all");
    setOnlyMissingPhone(false);
    setFiltersOpen(false);

  });

  const today = useMemo(() => todayISO(), []);

  useEffect(() => {
    if (!cards.some((c) => c.key === filter)) setFilter(defaultFallback);
  }, [cards, filter, defaultFallback]);

  const getFilterDate = (c: CommandeRow) =>
    filter === "livree"
      ? (deliveredAtOf(c)?.slice(0, 10) ?? null)
      : (c.date_commande ?? (c.created_at ?? "").slice(0, 10));

  const inDateRange = (c: CommandeRow) => {
    if (!dateFrom && !dateTo) return true;
    const dateField = getFilterDate(c);
    if (dateFrom && (!dateField || dateField < dateFrom)) return false;
    if (dateTo && (!dateField || dateField > dateTo)) return false;
    return true;
  };

  const counts = useMemo(() => {
    const map = {} as Record<FilterKey, number>;
    for (const card of cards) map[card.key] = 0;
    for (const c of rawList) {
      for (const card of cards) {
        if (matchesFilter(c, card.key, today, isMontageOnly) && inDateRange(c))
          map[card.key]++;
      }
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawList, today, cards, dateFrom, dateTo]);

  // Total des restes des commandes non livrées (hors supprimées) — Estimation
  const estimationRestes = useMemo(() => {
    if (isMontageOnly) return 0;
    return rawList
      .filter((c) => !c.deleted_at && c.status !== "livree")
      .reduce((s, c) => s + Number(c.reste ?? 0), 0);
  }, [rawList, isMontageOnly]);

  // Compteurs par chip (calculés sur la carte active)
  const chipsForActiveCard = useMemo(
    () => chipsForCard(filter, isMontageOnly),
    [filter, isMontageOnly],
  );
  const chipCounts = useMemo(() => {
    const map: Record<string, number> = {};
    const baseRows = rawList.filter(
      (c) => matchesFilter(c, filter, today, isMontageOnly) && inDateRange(c),
    );
    for (const chip of chipsForActiveCard) {
      map[chip.id] = baseRows.filter((c) => chip.match(c)).length;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawList, filter, today, chipsForActiveCard, isMontageOnly, dateFrom, dateTo]);

  // Hide carte button on VL commandes when a VP sibling exists (same client + même prescription)
  const vlIdsToHideCarte = useMemo(() => {
    const groups = new Map<string, { vp: boolean; vlIds: string[] }>();
    for (const c of rawList) {
      if (c.status !== "livree") continue;
      const key = `${c.client_id}::${c.prescription_id ?? "_"}`;
      const g = groups.get(key) ?? { vp: false, vlIds: [] };
      if (c.type === "vision_pres") g.vp = true;
      if (c.type === "vision_loin") g.vlIds.push(c.id);
      groups.set(key, g);
    }
    const hide = new Set<string>();
    for (const g of groups.values()) {
      if (g.vp) for (const id of g.vlIds) hide.add(id);
    }
    return hide;
  }, [rawList]);


  const list = useMemo(() => {
    const q = normalize(search.trim());
    // Quand une recherche est active, on cherche dans TOUTES les commandes
    // (on ignore la carte/les filtres en cours).
    const source = q
      ? ((rows as CommandeRow[] | undefined) ?? []).filter((c) =>
          isMontageOnly ? !c.deleted_at : true,
        )
      : rawList;
    const filtered = source.filter((c) => {
      if (!q) {
        if (!matchesFilter(c, filter, today, isMontageOnly)) return false;

        // Filtre par type de vision
        if (visionFilter.length > 0 && !visionFilter.includes("all") && !visionFilter.includes(c.type ?? "")) return false;

        // Filtre par source de monture
        if (montureFilter !== "all" && c.monture_source !== montureFilter) return false;


        // Chips : chaque chip sélectionné doit être vérifié (intersection)
        const chips = chipsForCard(filter, isMontageOnly);
        if (chips.length > 0 && activeChips.size > 0) {
          const active = chips.filter((chip) => activeChips.has(chip.id));
          if (active.length > 0 && !active.every((chip) => chip.match(c))) return false;
        }

        // Toggles "Avec casse montage" / "Avec réclamation" — disponibles sur toutes les cartes
        if (withCasse && !c.casse_at) return false;
        if (withReclam && !c.reclamation_detail) return false;
        if (withDette && filter === "livree" && Number(c.reste ?? 0) <= 0.005) return false;

        // Filtre statut carte (uniquement carte "Livrées" et addon actif)
        if (filter === "livree" && carteAddonEnabled && cardStatutFilter !== "all") {
          const carte = cartesMap?.get(c.id);
          if (!carte) return false;
          if (carte.statut_envoi !== cardStatutFilter) return false;
        }

        // Filtre : téléphone absent / erroné
        if (onlyMissingPhone) {
          const okTel = isValidPhone(c.clients?.telephone);
          const okWa = isValidPhone(c.clients?.whatsapp);
          if (okTel || okWa) return false;
        }

        // Date range (livraison pour la carte Livrées, création sinon)
        const dateField = getFilterDate(c);
        if (dateFrom && (!dateField || dateField < dateFrom)) return false;
        if (dateTo && (!dateField || dateField > dateTo)) return false;
        return true;
      }

      // Search
      const hay = [
        c.numero_commande,
        c.clients?.nom_complet,
        c.clients?.telephone,
        c.clients?.whatsapp,
        c.clients?.cin,
        c.clients?.mutuelle,
        c.clients?.mutuelle_autre,
        c.clients?.email,
      ]
        .filter(Boolean)
        .map((v) => normalize(String(v)))
        .join(" | ");
      if (!hay.includes(q)) {
        // Recherche par numéro de téléphone (chiffres uniquement, tolère
        // le "0" national et le préfixe international).
        const qDigits = search.replace(/\D/g, "").replace(/^0+/, "");
        if (!qDigits) return false;
        const telHay = [c.clients?.telephone, c.clients?.whatsapp]
          .filter(Boolean)
          .map((v) => String(v).replace(/\D/g, ""))
          .join(" | ");
        if (!telHay.includes(qDigits)) return false;
      }

      return true;
    });


    const cmpStr = (a: string, b: string) => a.localeCompare(b, "fr");
    let sorted = [...filtered].sort((a, b) => {
      switch (sort) {
        case "livraison_asc":
        case "livraison_desc": {
          const aNone = !a.date_livraison;
          const bNone = !b.date_livraison;
          if (aNone && bNone) return 0;
          if (aNone) return 1;
          if (bNone) return -1;
          return sort === "livraison_asc"
            ? cmpStr(a.date_livraison!, b.date_livraison!)
            : cmpStr(b.date_livraison!, a.date_livraison!);
        }
        case "livraison_effective_desc": {
          const aAt = deliveredAtOf(a);
          const bAt = deliveredAtOf(b);
          if (!aAt && !bAt) return cmpStr(b.created_at, a.created_at);
          if (!aAt) return 1;
          if (!bAt) return -1;
          const delta = cmpStr(bAt, aAt);
          return delta !== 0 ? delta : cmpStr(b.created_at, a.created_at);
        }
        case "finalisation_desc": {
          const aNone = !a.finalized_at;
          const bNone = !b.finalized_at;
          if (aNone && bNone) return cmpStr(b.created_at, a.created_at);
          if (aNone) return 1;
          if (bNone) return -1;
          return cmpStr(b.finalized_at!, a.finalized_at!);
        }
        case "suppression_desc": {
          const aNone = !a.deleted_at;
          const bNone = !b.deleted_at;
          if (aNone && bNone) return cmpStr(b.created_at, a.created_at);
          if (aNone) return 1;
          if (bNone) return -1;
          return cmpStr(b.deleted_at!, a.deleted_at!);
        }
        case "creation_asc":
          return cmpStr(a.created_at, b.created_at);
        case "creation_desc":
          return cmpStr(b.created_at, a.created_at);
        case "numero_desc": {
          const aNum = a.numero_commande ?? "";
          const bNum = b.numero_commande ?? "";
          return cmpStr(bNum, aNum);
        }
        case "status":
          return cmpStr(STATUS_LABELS[a.status] ?? a.status, STATUS_LABELS[b.status] ?? b.status);
        case "client":
          return cmpStr(a.clients?.nom_complet ?? "", b.clients?.nom_complet ?? "");
      }
      return 0;
    });

    if (colSort) {
      sorted = sortByColumn(sorted, colSort, (c, k) => {
        switch (k) {
          case "numero": return c.numero_commande ?? "";
          case "agent": return c.created_by_name ?? "";
          case "client": return c.clients?.nom_complet ?? "";
          case "creee": return c.created_at ?? "";
          case "livraison": return c.date_livraison ?? "";
          case "montant": return Number(c.montant ?? 0);
          case "avance": return Number((c as any).total_avance ?? c.avance ?? 0);
          case "reste": return Number(c.reste ?? 0);
        }
      });
    }

    // Always float urgent on top (except delivered)
    const urgentFirst = sorted.sort((a, b) => Number(b.urgent && b.status !== "livree" && b.status !== "en_reception" && b.status !== "finalise") - Number(a.urgent && a.status !== "livree" && a.status !== "en_reception" && a.status !== "finalise"));

    // VL+VP — regroupement visuel des paires créées ensemble (vision de loin + vision de près)
    const applyVlvpGrouping = <T extends CommandeRow>(arr: T[]) => {
      if (!vlvpGrouped) return arr;
      const WINDOW_MS = 5 * 60 * 1000;
      const used = new Set<string>();
      const out: (T & { _pairChild?: boolean })[] = [];
      for (const c of arr) {
        if (used.has(c.id)) continue;
        out.push(c);
        used.add(c.id);
        if (c.type !== "vision_loin" && c.type !== "vision_pres") continue;
        const otherType = c.type === "vision_loin" ? "vision_pres" : "vision_loin";
        const t = new Date(c.created_at).getTime();
        const mate = arr.find(
          (x) =>
            !used.has(x.id) &&
            x.id !== c.id &&
            (x as any).client_id === (c as any).client_id &&
            x.type === otherType &&
            Math.abs(new Date(x.created_at).getTime() - t) <= WINDOW_MS,
        );
        if (mate) {
          out.push(Object.assign({}, mate, { _pairChild: true }));
          used.add(mate.id);
        }
      }
      return out;
    };

    // Dupliqué — visual grouping (parent immediately followed by its duplicates)
    if (!dupGrouped) return applyVlvpGrouping(urgentFirst);


    const kids = urgentFirst.filter((c) => (c as any).based_on_id);
    const parentIds = new Set(kids.map((c) => (c as any).based_on_id as string));
    const rawById = new Map((rawList as CommandeRow[]).map((c) => [c.id, c]));
    const inList = new Set(urgentFirst.map((c) => c.id));
    const parents = urgentFirst.filter((c) => parentIds.has(c.id));
    // Order parents by creation desc for stability
    parents.sort((a, b) => cmpStr(b.created_at, a.created_at));

    const result: (CommandeRow & { _dupChild?: boolean })[] = [];
    const seen = new Set<string>();
    for (const p of parents) {
      if (seen.has(p.id)) continue;
      result.push(p);
      seen.add(p.id);
      const ks = kids
        .filter((k) => (k as any).based_on_id === p.id)
        .sort((a, b) => cmpStr(a.created_at, b.created_at));
      for (const k of ks) {
        result.push(Object.assign({}, k, { _dupChild: true }));
        seen.add(k.id);
      }
    }
    // Orphan children whose parent isn't in current filtered list — include parent from raw if available
    for (const k of kids) {
      if (seen.has(k.id)) continue;
      const parentId = (k as any).based_on_id as string;
      if (!inList.has(parentId)) {
        const parent = rawById.get(parentId);
        if (parent && !seen.has(parent.id)) {
          result.push(parent);
          seen.add(parent.id);
        }
      }
      result.push(Object.assign({}, k, { _dupChild: true }));
      seen.add(k.id);
    }
    return applyVlvpGrouping(result);
  }, [
    rows,
    rawList,
    filter,
    search,
    sort,
    colSort,
    today,
    isMontageOnly,
    activeChips,
    dateFrom,
    dateTo,
    withCasse,
    withReclam,
    withDette,
    dupGrouped,
    vlvpGrouped,
    visionFilter,
    cardStatutFilter,
    carteAddonEnabled,
    cartesMap,
    onlyMissingPhone,
    montureFilter,
  ]);


  // Recap pour la carte "Toutes" — montants, restes, net
  const recapToutes = useMemo(() => {
    const totalMontants = list.reduce((s, c) => s + Number(c.montant ?? 0), 0);
    const totalRestes = list.reduce((s, c) => s + Number(c.reste ?? 0), 0);
    return {
      montants: totalMontants,
      restes: totalRestes,
      net: totalMontants - totalRestes,
    };
  }, [list]);

  const { page, setPage, visible, total, pagerProps } = usePagination(list, [

    filter,
    search,
    sort,
    colSort,
    visionFilter,
    activeChips,
    dateFrom,
    dateTo,
    withCasse,
    withReclam,
    withDette,
    dupGrouped,
    cardStatutFilter,
    onlyMissingPhone,
    montureFilter,
  ], { pageSizeKey: "commandes" });

  // Annexes (justificatifs) des corrections des commandes affichées
  const visiblePrescriptionIds = useMemo(
    () =>
      Array.from(
        new Set(
          visible
            .map((c) => c.prescription_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ),
    [visible],
  );
  const { data: correctionAnnexes } = useQuery({
    queryKey: ["correction-annexes", visiblePrescriptionIds],
    queryFn: () =>
      listCorrectionAnnexes({ data: { prescriptionIds: visiblePrescriptionIds } }),
    enabled: visiblePrescriptionIds.length > 0,
  });




  const frozen = useFrozen();
  const canCreate = (role === "admin" || role === "agent_vente") && !frozen;
  const canCreateNew = role === "agent_vente" && !frozen;
  const hasOpen = Boolean(openCaisse);

  const guardRole =
    role === "agent_vente"
      ? "agent_vente"
      : role === "agent_montage"
      ? "agent_montage"
      : "admin";

  const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

  const fmtDate = (s: string | null) => {
    if (!s) return "—";
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  };

  const fmtDateTime = (s: string | null) => {
    if (!s) return "";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return "";
    return `${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
  };

  const renderVerreCommandeMeta = (c: CommandeRow) => {
    if (c.status !== "verre_commande" || !c.verre_commande_par) return null;
    const text = `par ${c.verre_commande_par}${c.verre_commande_at ? ` — ${fmtDateTime(c.verre_commande_at)}` : ""}`;
    const paths: string[] =
      (c as any).verre_commande_justif_paths ??
      (c.verre_commande_justif_path ? [c.verre_commande_justif_path] : []);
    return (
      <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
        <span>{text}</span>
        {paths.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            title={
              paths.length > 1
                ? `Voir les ${paths.length} photos justificatives`
                : "Voir la photo justificative"
            }
            aria-label="Voir les photos justificatives"
            onClick={(e) => {
              e.stopPropagation();
              openVerreJustifPhotos(paths);
            }}
            className="relative h-7 w-7 border-primary/50 text-primary shadow-sm hover:bg-primary/10"
          >
            <Camera className="h-4 w-4" />
            {paths.length > 1 && (
              <span className="pointer-events-none absolute -right-1.5 -top-1.5 rounded-full bg-primary px-1 text-[9px] font-bold leading-[14px] text-primary-foreground">
                {paths.length}
              </span>
            )}
          </Button>
        )}
      </div>
    );
  };

  /** Bouton « + Justif » (agents de vente) — statut Commandé, toujours visible. */
  const renderAddJustifButton = (c: CommandeRow) => {
    if ((role !== "agent_vente" && role !== "admin") || frozen || c.status !== "verre_commande" || c.deleted_at)
      return null;
    return (
      <Button
        size="sm"
        variant="outline"
        title="Ajouter la photo justificative (verre commandé)"
        className="border shadow-sm"
        onClick={(e) => {
          e.stopPropagation();
          setVerreJustifTarget({
            id: c.id,
            numero: c.numero_commande ?? "",
          });
        }}
      >
        <ImageIcon className="mr-1.5 h-4 w-4" /> + Justif
      </Button>
    );
  };

  const handlePrintList = () => {
    const currentCard = cards.find((c) => c.key === filter);
    const chipsActive = chipsForActiveCard.filter((ch) => activeChips.has(ch.id));
    const visionLabel = VISION_FILTERS.filter((v) => visionFilter.includes(v.id)).map((v) => v.label).join(", ") || "Tous";
    const sortLabels: Record<SortKey, string> = {
      livraison_asc: "Livraison — plus tôt d'abord",
      livraison_desc: "Livraison — plus tard d'abord",
      livraison_effective_desc: "Livraison effective — plus récent d'abord",
      finalisation_desc: "Finalisation — plus récent d'abord",
      suppression_desc: "Suppression — plus récent d'abord",
      creation_asc: "Création — plus ancien",
      creation_desc: "Création — plus récent",
      numero_desc: "N° Commande — plus récent",
      status: "Statut",
      client: "Nom client (A→Z)",
    };
    const criteria: string[] = [];
    if (currentCard) criteria.push(`<strong>Vue:</strong> ${currentCard.label}`);
    if (chipsActive.length > 0) criteria.push(`<strong>Statuts:</strong> ${chipsActive.map((c) => c.label).join(", ")}`);
    if (visionFilter.length > 0 && !visionFilter.includes("all")) criteria.push(`<strong>Type de vision:</strong> ${visionLabel}`);
    if (withCasse) criteria.push(`<strong>Avec casse montage</strong>`);
    if (withReclam) criteria.push(`<strong>Avec réclamation</strong>`);
    if (withDette) criteria.push(`<strong>Avec dette</strong>`);
    if (dupGrouped) criteria.push(`<strong>Groupé par duplicatas</strong>`);
    if (vlvpGrouped) criteria.push(`<strong>Groupé VL+VP</strong>`);
    if (dateFrom || dateTo) {
      criteria.push(`<strong>${filter === "livree" ? "Livraison" : "Création"}:</strong> ${dateFrom ? fmtDate(dateFrom) : "…"} → ${dateTo ? fmtDate(dateTo) : "…"}`);
    }
    if (selectedAgent) criteria.push(`<strong>Agent:</strong> ${selectedAgentName ?? selectedAgent}`);
    if (montureFilter !== "all") {
      const montureLabel = MONTURE_FILTERS.find((m) => m.id === montureFilter)?.label ?? montureFilter;
      criteria.push(`<strong>Monture:</strong> ${montureLabel}`);
    }
    if (search.trim()) criteria.push(`<strong>Recherche:</strong> ${escapeHtml(search.trim())}`);

    criteria.push(`<strong>Tri:</strong> ${sortLabels[sort]}`);

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const dateStr = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const fmtMoney = (n: number) =>
      Number(n ?? 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const rowsHtml = list
      .map((c) => {
        const reste = Number(c.reste ?? 0);
        const paid = reste <= 0.005;
        const resteCell = paid
          ? `<span class="stamp">Payée</span>`
          : fmtMoney(reste);
        return `<tr>
          <td>${escapeHtml(c.numero_commande ?? "—")}<br/><span class="muted">${fmtDate(c.date_commande ?? (c.created_at ?? "").slice(0, 10))}</span></td>
          <td>${escapeHtml(c.clients?.nom_complet ?? "—")}</td>
          <td>${escapeHtml(TYPE_LABELS[c.type] ?? c.type)}</td>
          <td>${fmtDate(c.date_livraison)}</td>
          <td class="num">${fmtMoney(Number(c.montant ?? 0))}</td>
          <td class="num">${fmtMoney(Number((c as any).total_avance ?? c.avance ?? 0))}</td>
          <td class="num">${resteCell}</td>
        </tr>`;
      })
      .join("");

    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/>
<title>Liste des commandes</title>
<style>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111; padding: 2mm 3mm; }
  h1 { font-size: 14px; margin: 0 0 2px; }
  .meta { font-size: 10px; color: #555; margin-bottom: 6px; }
  .criteria { font-size: 10px; border: 1px solid #ddd; padding: 4px 6px; border-radius: 4px; margin-bottom: 6px; background: #fafafa; }
  .criteria ul { margin: 0; padding-left: 14px; }
  .criteria li { margin: 1px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; table-layout: fixed; word-wrap: break-word; }
  th, td { border: 1px solid #ccc; padding: 2px 3px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; font-weight: 600; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .muted { color: #777; font-size: 9px; }
  .stamp { display: inline-block; border: 1px solid #0a7a3a; color: #0a7a3a; font-weight: 700; padding: 1px 4px; border-radius: 3px; transform: rotate(-6deg); font-size: 9px; letter-spacing: 1px; }
  .footer { margin-top: 6px; font-size: 9px; color: #666; text-align: right; }
  .total-reste { margin-top: 6px; display: flex; justify-content: space-between; align-items: center; border: 1.5px solid #b45309; background: #fff7ed; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; color: #b45309; }
  .total-reste-amount { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  @page { size: 80mm auto; margin: 8mm 3mm; }
  @media print { body { padding: 0; } }
</style></head><body>
<h1>Liste des commandes</h1>
<div class="meta">Édité le ${dateStr} · ${list.length} commande${list.length > 1 ? "s" : ""}</div>
<div class="criteria"><strong>Filtres appliqués</strong><ul>${criteria.map((c) => `<li>${c}</li>`).join("")}</ul></div>
<table>
  <thead><tr>
    <th>N° / Date commande</th>
    <th>Client</th>
    <th>Type</th>
    <th>Livraison</th>
    <th class="num">Montant</th>
    <th class="num">Avance</th>
    <th class="num">Reste</th>
  </tr></thead>
  <tbody>${rowsHtml || `<tr><td colspan="7" style="text-align:center;padding:16px;color:#777">Aucune commande</td></tr>`}</tbody>
</table>
<div class="total-reste">
  <span>${escapeHtml(t("print.total_reste"))}</span>
  <span class="total-reste-amount">${fmtMoney(recapToutes.restes)}</span>
</div>
</body></html>`;
    openBrowserPrint(html, { width: 1000, height: 1100 });
  };



  const renderMobileCard = (c: CommandeRow) => {
          const isLate = Boolean(c.date_livraison && c.date_livraison < today && c.status !== "livree");
          const isToday = c.date_livraison === today && c.status !== "livree";
          const isDeleted = Boolean(c.deleted_at);
          const canRestore =
            isDeleted &&
            canCreate &&
            Boolean(openCaisse) &&
            openCaisse?.id === c.deletion_caisse_id;
          const isGratuiteRow =
            Number((c as any).montant ?? 0) <= 0.005 &&
            Number((c as any).avance ?? 0) <= 0.005;
          const canDelete =
            !isDeleted &&
            ((canCreate && c.status === "commande_creee") ||
              (isAdmin && !frozen && isGratuiteRow && c.status !== "livree"));
          return (
            <div
              key={c.id}
              className={`rounded-xl border bg-card p-4 ${
                isDeleted
                  ? "border-l-4 border-l-red-500 bg-red-500/10"
                  : c.urgent && c.status !== "livree" && c.status !== "en_reception" && c.status !== "finalise"
                  ? "border-l-4 border-l-red-500 border-red-500/20"
                  : (c as any)._dupChild
                  ? "ml-4 border-l-4 border-l-red-400 border-red-500/20 bg-red-500/5"
                  : (c as any)._pairChild
                  ? "ml-4 border-l-4 border-l-indigo-400 border-indigo-500/20 bg-indigo-500/5"
                  : "border-border"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {(c as any)._pairChild && (
                      <span
                        className="text-indigo-500"
                        title="Commande liée (Vision de loin + Vision de près)"
                      >
                        ↳
                      </span>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">
                      {c.numero_commande ?? "—"}
                    </span>
                    <MonthlyPositionChip
                      position={c.monthly_position ?? null}
                      createdAt={c.created_at}
                    />
                    {c.urgent && c.status !== "livree" && c.status !== "en_reception" && c.status !== "finalise" && (

                      <span className="text-base" title="Urgent">🔥</span>
                    )}
                    <CarteRowIcon
                      commandeId={c.id}
                      onClick={() => navigate({ to: "/dashboard/commandes/$id", params: { id: c.id } })}
                    />
                    {isDeleted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <Trash2 className="h-3 w-3" />
                        Supprimée
                      </span>
                    )}
                    {isCasseActive(c) && !isReclamationActive(c) && (
                      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <AlertTriangle className="h-3 w-3" />
                        Casse {CASSE_EYE_LABELS[c.casse_eye!] ?? c.casse_eye}
                      </span>
                    )}
                    {isReclamationActive(c) && (
                      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <AlertTriangle className="h-3 w-3" />
                        {reclamationSummary(c.reclamation_detail as any)}
                      </span>
                    )}
                  </div>
                  {(() => {
                    const mdc =
                      c.prescriptions?.type === "externe"
                        ? "OUI"
                        : c.prescriptions?.type === "interne"
                          ? "NON"
                          : null;
                    if (!mdc) return null;
                    return (
                      <div className={mdc === "OUI" ? "font-medium text-red-600 text-xs" : "font-medium text-emerald-600 text-xs"}>
                        MDC:{mdc}
                      </div>
                    );
                  })()}
                  <p className="mt-2 truncate text-sm font-bold text-foreground">
                    {c.clients?.nom_complet ?? "—"}
                  </p>
                  {(isMontageOnly || isAdmin) && (
                    <p className="mt-1 text-xs font-bold text-primary motion-safe:animate-pulse sm:animate-none">
                      Agent de vente : {c.created_by_name ?? "Non renseigné"}
                    </p>
                  )}
                  {(() => {
                    const dn = c.clients?.date_naissance;
                    if (!dn) return null;
                    const b = new Date(dn);
                    if (isNaN(b.getTime())) return null;
                    const now = new Date();
                    let age = now.getFullYear() - b.getFullYear();
                    const m = now.getMonth() - b.getMonth();
                    if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
                    if (age < 0 || age > 130) return null;
                    return (
                      <p className="text-[11px] text-muted-foreground">{age} ans</p>
                    );
                  })()}
                  {(c as any).based_on_id && (
                    <span className="mt-1 inline-flex items-center rounded border-2 border-red-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-red-600 -rotate-6">
                      Doublé
                    </span>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${TYPE_COLORS[c.type] ?? "bg-violet-500 text-white"}`}>{TYPE_LABELS[c.type] ?? c.type}</span>
                    <span className="inline-flex items-center rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {c.eyes_ordered ? EYES_ORDERED_SHORT[c.eyes_ordered] ?? c.eyes_ordered : "—"}
                    </span>
                    <MontureChips c={c} />
                    {c.clients?.mutuelle && (
                      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">
                        {c.clients.mutuelle === "Autre"
                          ? c.clients.mutuelle_autre || "Autre"
                          : c.clients.mutuelle}
                      </span>
                    )}
                  </div>
                  {c.type_verres && (
                    <div className="mt-1 text-sm font-bold uppercase tracking-wide text-black dark:text-white">
                      {c.type_verres}
                    </div>
                  )}
                </div>
                <div className="shrink-0 max-w-[45%] text-left">
                  <span
                    className={`inline-flex rounded-sm border px-2 py-0.5 text-[11px] font-medium ${STATUS_COLORS[c.status]}`}
                  >
                    {STATUS_LABELS[c.status]}
                    {c.status === "livree" && (
                      (c as any).livraison_via_qr ? (
                        <QrCode className="ml-1 inline h-3 w-3" aria-label="Livrée via scan QR" />
                      ) : (
                        <Hand className="ml-1 inline h-3 w-3" aria-label="Livrée manuellement" />
                      )
                    )}
                  </span>
                  {renderVerreCommandeMeta(c)}
                  <CorrectionBlock
                    c={c}
                    annexes={c.prescription_id ? correctionAnnexes?.[c.prescription_id] : undefined}
                    onOpenJustifs={openCorrectionAnnexes}
                  />
                </div>
              </div>

              <div className={`mt-3 grid ${isImprimeur ? "grid-cols-2" : "grid-cols-3"} gap-2 text-xs`}>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Créée</p>
                  <span className="text-muted-foreground">
                    {fmtDate(c.date_commande ?? (c.created_at ?? "").slice(0, 10))}
                  </span>
                </div>
                {!isImprimeur && (<div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Livraison</p>
                  {c.status === "livree" && c.delivered_at ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      {fmtDate(c.delivered_at.slice(0, 10))}
                    </span>
                  ) : c.date_livraison ? (
                    <span
                      className={
                        isLate
                          ? "inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 font-semibold text-red-700 dark:text-red-300"
                          : isToday
                          ? "inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300"
                          : "text-muted-foreground"
                      }
                    >
                      {fmtDate(c.date_livraison)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>)}
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Montant / Avance / Reste</p>
                  <p className="tabular-nums">
                    <span className="font-semibold">{Number(c.montant).toFixed(2)}</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{" / "}{Number((c as any).total_avance ?? c.avance ?? 0).toFixed(2)}</span>
                    {Number(c.reste) <= 0.005 ? (
                      <>
                        {" / "}
                        <span className="inline-block -rotate-12 rounded border-2 border-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-emerald-600 align-middle">
                          Payée
                        </span>
                      </>
                    ) : hasVersements(c) ? (
                      <button
                        type="button"
                        onClick={() => setVersementsTarget(c)}
                        className="font-bold text-red-600 underline decoration-dotted underline-offset-2 dark:text-red-400"
                        title="Voir les versements"
                      >
                        {" / "}{Number(c.reste).toFixed(2)}
                      </button>
                    ) : (
                      <span className="font-bold text-red-600 dark:text-red-400"> / {Number(c.reste).toFixed(2)}</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {c.status === "commande_creee" && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-emerald-600 hover:bg-emerald-500/10"
                      onClick={(e) => { e.stopPropagation(); setOrderFournisseurId(c.id); }}
                    >
                      <MessageCircle className="mr-1 h-4 w-4" />
                      Commander
                    </Button>
                    {!isMontageOnly && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-foreground"
                      title="Copier le message"
                      onClick={(e) => { e.stopPropagation(); setOrderFournisseurCopyId(c.id); }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    )}
                  </>
                )}
                {c.status === "verre_commande" && !isMontageOnly && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-foreground"
                    title="Copier le message commander au fournisseur"
                    onClick={(e) => { e.stopPropagation(); setOrderFournisseurCopyId(c.id); }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                )}
                {isCasseActive(c) && canCreate && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-500/10"
                      onClick={(e) => { e.stopPropagation(); setRecommanderCasseId(c.id); }}
                    >
                      <RefreshCw className="mr-1 h-4 w-4" />
                      Recommander
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-foreground"
                      title="Copier le message"
                      onClick={(e) => { e.stopPropagation(); setRecommanderCasseCopyId(c.id); }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </>
                )}
                {isReclamationActive(c) && canCreate && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-orange-600 hover:bg-orange-500/10"
                      onClick={(e) => { e.stopPropagation(); setReclamWa(c); }}
                    >
                      <RefreshCw className="mr-1 h-4 w-4" />
                      Réclamer
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-foreground"
                      title="Copier le message"
                      onClick={(e) => { e.stopPropagation(); setReclamCopy(c); }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </>
                )}
                {isMontageOnly && isCasseActive(c) && !(c as any).casse_sent_at && !(c as any).casse_justif_path && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-500/10"
                    onClick={(e) => {
                      e.stopPropagation();
                      setJustifTarget({ id: c.id, numero: c.numero_commande ?? "", kind: "casse" });
                    }}
                  >
                    <Upload className="mr-1 h-4 w-4" />
                    Justificatif casse
                  </Button>
                )}
                {isMontageOnly && isReclamationActive(c) && !(c as any).reclamation_sent_at && !(c as any).reclamation_justif_path && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-orange-600 hover:bg-orange-500/10"
                    onClick={(e) => {
                      e.stopPropagation();
                      setJustifTarget({ id: c.id, numero: c.numero_commande ?? "", kind: "reclamation" });
                    }}
                  >
                    <Upload className="mr-1 h-4 w-4" />
                    Justificatif réclamation
                  </Button>
                )}
                {(c.status === "en_reception" || c.status === "finalise") && !isMontageOnly && !c.reception_client_called_at && (() => {
                  const tel = pickupTelHref(c.clients?.telephone ?? null);
                  const waNumber = pickupWhatsappNumber(
                    c.clients?.telephone ?? null,
                    c.clients?.whatsapp ?? null,
                  );
                  if (!tel && !waNumber) {
                    return (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground"
                        title="Numéro de téléphone du client manquant ou invalide"
                      >
                        <AlertCircle className="h-3.5 w-3.5" /> {PHONE_MISSING_LABEL}
                      </span>
                    );
                  }
                  return (
                    <>
                      {tel && (
                        <Button
                          asChild
                          size="sm"
                          variant="ghost"
                          className="text-primary hover:bg-primary/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <a href={tel}>
                            <Phone className="mr-1 h-4 w-4" /> Appeler
                          </a>
                        </Button>
                      )}
                      {waNumber && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-emerald-600 hover:bg-emerald-500/10"
                          onClick={(e) => { e.stopPropagation(); setPickupWa(c); }}
                        >
                          <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-foreground"
                        title="Copier le message"
                        onClick={(e) => { e.stopPropagation(); setPickupCopy(c); }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </>
                  );
                })()}
                {!isMontageOnly &&
                  c.monture_source === "donnee" &&
                  c.monture_client_provided !== true &&
                  !c.monture_client_received_at &&
                  Boolean(c.monture_demande_at) &&
                  (() => {
                    const tel = pickupTelHref(c.clients?.telephone ?? null);
                    const waNumber = pickupWhatsappNumber(
                      c.clients?.telephone ?? null,
                      c.clients?.whatsapp ?? null,
                    );
                    if (!tel && !waNumber) {
                      return (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground"
                          title="Numéro de téléphone du client manquant ou invalide"
                        >
                          <AlertCircle className="h-3.5 w-3.5" /> {PHONE_MISSING_LABEL}
                        </span>
                      );
                    }
                    return (
                      <>
                        {tel && (
                          <Button
                            asChild
                            size="sm"
                            variant="ghost"
                            className="text-primary hover:bg-primary/10"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <a href={tel}>
                              <Phone className="mr-1 h-4 w-4" /> Appeler
                            </a>
                          </Button>
                        )}
                        {waNumber && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-emerald-600 hover:bg-emerald-500/10"
                            onClick={(e) => { e.stopPropagation(); setFrameWa(c); }}
                          >
                            <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={(e) => { e.stopPropagation(); setFrameCopy(c); }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </>
                    );
                  })()}
                {!isDeleted && <CommandeQuickActions commande={c} />}
                {!isDeleted &&
                  !isMontageOnly &&
                  c.status === "livree" &&
                  carteAddonEnabled &&
                  !vlIdsToHideCarte.has(c.id) && (() => {
                    const hasCarte = cartesMap?.has(c.id);
                    return (
                      <Button
                        size="sm"
                        variant={hasCarte ? "outline" : "secondary"}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate({
                            to: "/dashboard/commandes/carte/$id",
                            params: { id: c.id },
                          });
                        }}
                      >
                        <CreditCard className="mr-1 h-4 w-4" />
                        {hasCarte ? "Carte" : "Générer carte"}
                      </Button>
                    );
                  })()}
                {canRestore && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-amber-700 border-amber-500/40 hover:bg-amber-500/10"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRestoreTarget(c);
                    }}
                    disabled={restoreMutation.isPending}
                  >
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Rétablir
                  </Button>
                )}
                {isDeleted && (
                  <PurgeCommandeButton
                    commandeId={c.id}
                    numero={c.numero_commande}
                  />
                )}
                {!isImprimeur && (
                <Button
                  size="sm"
                  variant="outline"
                  title={t("btn.details")}
                  className="border-primary/50 text-primary shadow-sm hover:bg-primary/10 hover:text-primary"
                  onClick={() =>
                    navigate({ to: "/dashboard/commandes/$id", params: { id: c.id } })
                  }
                >
                  <Eye className="mr-1.5 h-4 w-4" /> {t("btn.details")}
                </Button>
                )}
                {!isMontageOnly && ((c.status === "commande_creee" || c.status === "casse_montage") ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-muted-foreground/30 bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
                    title="Commander d'abord au fournisseur avant d'imprimer la fiche"
                  >
                    <Printer className="h-3.5 w-3.5 opacity-60" />
                    Commander d'abord
                  </span>
                ) : (
                  <Button
                    size="sm"
                    title="Imprimer fiche monture"
                    className="border shadow-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPrintCommandeId(c.id);
                    }}
                  >
                    <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
                  </Button>
                ))}
                <CommandeVersementButton
                  commandeId={c.id}
                  reste={c.reste}
                  status={c.status}
                  isDeleted={isDeleted}
                />
                {!isMontageOnly &&
                  !isDeleted &&
                  (c.status === "commande_creee" || c.status === "verre_commande") &&
                  c.caisse_id != null &&
                  openCaisse?.id === c.caisse_id && (
                    <ImprComptaButton
                      commandeId={c.id}
                      numeroCommande={c.numero_commande ?? null}
                      clientName={c.clients?.nom_complet ?? null}
                      type={c.type ?? null}
                      dateCreation={c.created_at ?? null}
                      avance={Number((c as any).avance ?? 0)}
                      caisseId={c.caisse_id ?? null}
                      salesAgentName={c.created_by_name ?? null}
                    />
                  )}
                {!isMontageOnly &&
                  !isDeleted &&
                  (c.status === "commande_creee" || c.status === "verre_commande") && (
                    <RecuWhatsappButton
                      commandeId={c.id}
                      numeroCommande={c.numero_commande ?? null}
                      clientName={c.clients?.nom_complet ?? null}
                      telephone={c.clients?.whatsapp || c.clients?.telephone || null}
                      total={Number(c.montant ?? 0)}
                      verse={Number((c as any).total_avance ?? c.avance ?? 0)}
                      reste={Number(c.reste ?? 0)}
                      type={c.type ?? null}
                      montureSource={(c.monture_source as any) ?? null}
                      dateCreation={c.created_at ?? null}
                      dateLivraison={c.date_livraison ?? null}
                      salesAgentName={c.created_by_name ?? null}
                    />
                  )}
                {renderAddJustifButton(c)}
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Supprimer"
                    className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(c);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          );
  };

  return (
    <DashboardShell
      role={guardRole}
      title={isAdmin ? "Commandes" : role === "agent_vente" ? "Mes commandes" : "Commandes"}
      subtitle="Liste de toutes les commandes."
      accent={
        guardRole === "admin"
          ? "bg-primary"
          : guardRole === "agent_vente"
          ? "bg-emerald-500"
          : "bg-amber-500"
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm text-muted-foreground">
            {list.length} commande{list.length > 1 ? "s" : ""} affichée{list.length > 1 ? "s" : ""}
          </div>
          {showAgentControls && (
            <>
              <select
                value={selectedAgent ?? ""}
                onChange={(e) => setSelectedAgent(e.target.value || null)}
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              >
                <option value="">Tous les agents</option>
                {agentsList.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <AgentFilterBadge agentName={selectedAgentName} onClear={clearAgentFilter} />
            </>
          )}
        </div>
        {canCreateNew && (
          <Button
            className="btn-add-accent"
            disabled={!caisseStatusLoading && !hasOpen}
            title={!caisseStatusLoading && !hasOpen ? "Impossible de créer une commande sans caisse ouverte" : undefined}
            onClick={() => navigate({ to: "/dashboard/clients" })}
          >
            <Plus className="mr-2 h-4 w-4" /> {t("btn.new_commande")}
            {monthlyCount && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                🔢 {monthlyCount.count}/{monthlyCount.month}
              </span>
            )}
          </Button>
        )}

      </div>

      {canCreateNew && !caisseStatusLoading && !hasOpen && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Impossible de créer une commande sans caisse ouverte.</span>
        </div>
      )}

      {/* Filter cards + search + sort */}
      <div className="mb-4 space-y-3">
        {!isImprimeur && (
        <div
          className={`grid gap-2 ${
            cards.length >= 6
              ? "grid-cols-4 sm:grid-cols-4 lg:grid-cols-9"
              : "grid-cols-4 sm:grid-cols-5"
          }`}
        
        >
          {cards.map((card) => {
            const active = filter === card.key;
            const count = counts[card.key] ?? 0;
            const tone = TONE_STYLES[card.tone];
            const blink = card.key === "problemes" && count > 0;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => {
                  setFilter(card.key);
                  scrollToFirstCommande();
                }}
                className={`flex flex-col items-start gap-0.5 rounded-lg border-2 p-2 text-left transition-all ${
                  active ? tone.active : tone.idle
                } ${blink ? "animate-pulse ring-2 ring-red-500/60" : ""}`}
              >
                <span className={`text-xl font-bold tabular-nums ${tone.count}`}>
                  {count}
                </span>
                <span className="text-[11px] font-medium text-foreground leading-tight">
                  {card.key === "problemes" ? t("filter.problemes") : card.label}
                </span>
                <span dir="rtl" className="text-[11px] font-extrabold leading-tight text-foreground">
                  {CARD_LABELS_AR[card.key] ?? ""}
                </span>

              </button>
            );
          })}
          {!isMontageOnly && (
            <div
              title={
                isAdmin
                  ? "Total des restes (avances) des commandes non livrées — tous agents"
                  : "Total des restes de vos commandes non livrées"
              }
              className="flex flex-col items-start gap-0.5 rounded-lg border-2 border-indigo-500/40 bg-indigo-500/5 p-2 text-left"
            >
              <span className="text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {estimationRestes.toLocaleString("fr-FR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-[11px] font-medium text-foreground leading-tight">
                Estimation
              </span>
              <span dir="rtl" className="text-[11px] font-extrabold leading-tight text-foreground">
                المبلغ المنتظر بعد التسليم
              </span>

            </div>
          )}
        </div>
        )}


        <div className="flex flex-wrap items-center gap-2">
          {!isImprimeur && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFiltersOpen(true)}
            className="w-full sm:w-auto"
          >
            <ListFilter className="mr-2 h-4 w-4" />
            Filtres & tri
          </Button>
          )}


          <ClientSearchAutocomplete
            className="flex-1 min-w-[220px] max-w-md"
            value={search}
            onChange={setSearch}
            suggestions={((rows as CommandeRow[] | undefined) ?? []).map((c) => ({
              label: c.clients?.nom_complet ?? "",
              sub: c.clients?.telephone ?? null,
            }))}
            placeholder="Rechercher par n° commande, nom, téléphone, CIN, mutuelle…"
          />
        </div>

        <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
          <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Filtres & tri</DialogTitle>
            </DialogHeader>
          <div className="flex flex-col gap-4">
        <div className="min-w-0 space-y-3 w-full">



        {/* Chips contextuels par carte (cartes actives) — desktop */}
        {(() => {
          const chips = chipsForActiveCard;
          if (chips.length === 0) return null;
          return (
            <div className="hidden md:flex flex-wrap items-center gap-2">
              {chips.map((chip) => {
                const active = activeChips.has(chip.id);
                const count = chipCounts[chip.id] ?? 0;
                const colorActive =
                  STATUS_CHIP_COLOR[chip.id] ?? "bg-primary text-primary-foreground border-primary";
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setActiveChips((prev) => {
                        const next = new Set(prev);
                        if (next.has(chip.id)) next.delete(chip.id);
                        else next.add(chip.id);
                        return next;
                      });
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? colorActive
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {chip.label} ({count})
                  </button>
                );
              })}
              {activeChips.size > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveChips(new Set())}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  Effacer
                </button>
              )}
            </div>
          );
        })()}

        {/* Chips contextuels — mobile dropdown */}
        {(() => {
          const chips = chipsForActiveCard;
          if (chips.length === 0) return null;
          const selectedCount = activeChips.size;
          return (
            <div className="md:hidden">
              <Select
                value={selectedCount === 1 ? Array.from(activeChips)[0] : selectedCount > 1 ? "__multiple__" : "__all__"}
                onValueChange={(value) => {
                  if (value === "__all__" || value === "__multiple__") {
                    setActiveChips(new Set());
                  } else {
                    setActiveChips(new Set([value]));
                  }
                }}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="Filtrer par statut" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">
                    Tous les statuts ({chips.reduce((sum, c) => sum + (chipCounts[c.id] ?? 0), 0)})
                  </SelectItem>
                  {chips.map((chip) => {
                    const count = chipCounts[chip.id] ?? 0;
                    return (
                      <SelectItem key={chip.id} value={chip.id}>
                        {chip.label} ({count})
                      </SelectItem>
                    );
                  })}
                  {selectedCount > 1 && (
                    <SelectItem value="__multiple__">
                      {selectedCount} filtres actifs
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          );
        })()}

        {/* Toggles "Avec casse montage" / "Avec réclamation" — disponibles sur toutes les cartes */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWithCasse((v) => !v)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              withCasse
                ? "border-red-500 bg-red-500/10 text-red-700 dark:text-red-300"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Avec casse montage
          </button>
          <button
            type="button"
            onClick={() => setWithReclam((v) => !v)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              withReclam
                ? "border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Avec réclamation
          </button>
          {filter === "livree" && (
            <button
              type="button"
              onClick={() => setWithDette((v) => !v)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                withDette
                  ? "border-red-600 bg-red-600/10 text-red-700 dark:text-red-300"
                  : "border-border bg-card hover:bg-muted"
              }`}
            >
              Dette
            </button>
          )}
          <button
            type="button"
            onClick={() => setDupGrouped((v) => !v)}
            title="Grouper chaque commande originale avec sa/ses commande(s) dupliquée(s)"
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              dupGrouped
                ? "border-red-500 bg-red-500/10 text-red-700 dark:text-red-300"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Doublés
          </button>
          <button
            type="button"
            onClick={() => setVlvpGrouped((v) => !v)}
            title="Grouper les commandes créées ensemble en Vision de loin + Vision de près"
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              vlvpGrouped
                ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            VL+VP
          </button>
          <button
            type="button"
            onClick={() => setOnlyMissingPhone((v) => !v)}
            title="Afficher uniquement les commandes dont le n° de téléphone client est absent ou erroné"
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              onlyMissingPhone
                ? "border-amber-500 bg-amber-500 text-white"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            <AlertCircle className="h-3 w-3" /> Tél. absent
          </button>
        </div>


        {/* Filtre par type de vision */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Type de vision —</span>
          {VISION_FILTERS.map((v) => {
            const noneSelected = visionFilter.length === 0 || visionFilter.includes("all");
            const active = v.id === "all" ? noneSelected : visionFilter.includes(v.id);
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  // "Tous" = aucune sélection ; les autres options se cumulent
                  // et se désélectionnent au second clic.
                  if (v.id === "all") {
                    setVisionFilter(["all"]);
                    return;
                  }
                  setVisionFilter((prev) => {
                    const base = prev.filter((id) => id !== "all");
                    const next = base.includes(v.id)
                      ? base.filter((id) => id !== v.id)
                      : [...base, v.id];
                    return next.length > 0 ? next : ["all"];
                  });
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                }`}
              >
                {v.label}
              </button>
            );
          })}

        </div>

        {/* Filtre par source de monture */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Monture —</span>
          {MONTURE_FILTERS.map((m) => {
            const active = montureFilter === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMontureFilter(m.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Filtre par date (toujours visible) */}

        {/* Filtre statut carte (uniquement pour la carte "Livrées" + addon actif) */}
        {filter === "livree" && carteAddonEnabled && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Carte d'authenticité —</span>
            {([
              { id: "non_envoyee" as const, label: "Pas encore envoyée", activeCls: "border-amber-500 bg-amber-500 text-white" },
              { id: "envoyee" as const, label: "Envoyée", activeCls: "border-emerald-500 bg-emerald-500 text-white" },
              { id: "all" as const, label: "Toutes", activeCls: "border-primary bg-primary text-primary-foreground" },
            ]).map((opt) => {
              const active = cardStatutFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCardStatutFilter(opt.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active ? opt.activeCls : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Filtre par date (toujours visible) */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">{filter === "livree" ? "Livraison" : "Création"} —</span>
          {(() => {
            const t = new Date();
            const pad = (n: number) => String(n).padStart(2, "0");
            const iso = (d: Date) =>
              `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            const todayIso = iso(t);
            const startOfWeek = new Date(t);
            const dow = (startOfWeek.getDay() + 6) % 7; // Monday=0
            startOfWeek.setDate(startOfWeek.getDate() - dow);
            const endOfWeek = new Date(startOfWeek);
            endOfWeek.setDate(endOfWeek.getDate() + 6);
            const startOfMonth = new Date(t.getFullYear(), t.getMonth(), 1);
            const endOfMonth = new Date(t.getFullYear(), t.getMonth() + 1, 0);
            const presets: { label: string; from: string; to: string }[] = [
              { label: "Aujourd'hui", from: todayIso, to: todayIso },
              { label: "Cette semaine", from: iso(startOfWeek), to: iso(endOfWeek) },
              { label: "Ce mois", from: iso(startOfMonth), to: iso(endOfMonth) },
            ];
            return presets.map((p) => {
              const active = dateFrom === p.from && dateTo === p.to;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    if (active) {
                      setDateFrom("");
                      setDateTo("");
                    } else {
                      setDateFrom(p.from);
                      setDateTo(p.to);
                    }
                  }}
                  className={`h-8 rounded-md border px-3 transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-accent"
                  }`}
                >
                  {p.label}
                </button>
              );
            });
          })()}
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground">Du</span>
            <DateField
              value={dateFrom}
              onChange={setDateFrom}
              className="w-44"
              allowClear={false}
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground">Au</span>
            <DateField
              value={dateTo}
              onChange={setDateTo}
              className="w-44"
              allowClear={false}
            />
          </div>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" /> Réinitialiser
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="w-[260px]">
              <SelectValue placeholder="Trier par" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="livraison_asc">Livraison — plus tôt d'abord</SelectItem>
              <SelectItem value="livraison_desc">Livraison — plus tard d'abord</SelectItem>
              <SelectItem value="livraison_effective_desc">Livraison effective — plus récent d'abord</SelectItem>
              <SelectItem value="finalisation_desc">Finalisation — plus récent d'abord</SelectItem>
              <SelectItem value="suppression_desc">Suppression — plus récent d'abord</SelectItem>
              <SelectItem value="numero_desc">N° Commande — plus récent d'abord</SelectItem>
              <SelectItem value="creation_desc">Création — plus récent</SelectItem>
              <SelectItem value="creation_asc">Création — plus ancien</SelectItem>
              <SelectItem value="status">Statut</SelectItem>
              <SelectItem value="client">Nom client (A→Z)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        </div>

        {/* Calendrier livraisons — à côté du bloc filtres, sous la carte "Livrées" */}
        <DeliveryCalendar
          excludeStatuses={isMontageOnly ? ["finalise", "livree"] : ["livree"]}
          items={rawList
            .filter((c) => !c.deleted_at)
            .map((c) => ({
              date_livraison: c.date_livraison,
              status: c.status as string,
            }))}
          onPick={(iso) => {
            setFiltersOpen(false);
            setFilter("en_cours");
            setActiveChips(new Set());
            setVisionFilter(["all"]);
            setDateFrom(iso);
            setDateTo(iso);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={handlePrintList}>
          <Printer className="mr-2 h-4 w-4" />
          <PrintLabel /> la liste
        </Button>
      </div>


      <Pagination
        {...pagerProps}
      />

      {filter === "all" && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Somme des montants</p>
                <p className="text-lg font-bold tabular-nums text-foreground">
                  {recapToutes.montants.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Somme des restes</p>
                <p className="text-lg font-bold tabular-nums text-foreground">
                  {recapToutes.restes.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-3">
              <div className={`rounded-lg p-2 ${recapToutes.net >= 0 ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-red-500/10 text-red-600 dark:text-red-400"}`}>
                <Calculator className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Net</p>
                <p className={`text-lg font-bold tabular-nums ${recapToutes.net >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                  {recapToutes.net.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Total reste du résultat filtré */}
      <div className="mb-3 flex items-center justify-between rounded-lg border border-border bg-card px-4 py-2">
        <span className="text-sm font-medium text-muted-foreground">{t("list.total_reste")}</span>
        <span className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
          {recapToutes.restes.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      </div>

      {multiSelectEnabled && selectedIds.size > 0 && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card p-3 shadow-md">
          <span className="text-sm font-medium">{selectedIds.size} sélectionnée(s)</span>
          {(["fiche", "recu", "recu_compta", "compta"] as BulkPrintMode[]).map((m) => (
            <Button
              key={m}
              size="sm"
              variant={m === "fiche" ? "default" : "outline"}
              disabled={Boolean(bulkJob)}
              onClick={() => {
                const items: BulkPrintItem[] = list
                  .filter((c) => selectedIds.has(c.id))
                  .map((c) => ({
                    id: c.id,
                    numero_commande: c.numero_commande ?? null,
                    client_nom: c.clients?.nom_complet ?? null,
                    telephone: c.clients?.whatsapp || c.clients?.telephone || null,
                    montant: Number(c.montant ?? 0),
                    verse: Number((c as any).total_avance ?? c.avance ?? 0),
                    avance: Number((c as any).avance ?? 0),
                    reste: Number(c.reste ?? 0),
                    type: c.type ?? null,
                    monture_source: (c.monture_source as any) ?? null,
                    created_at: c.created_at ?? null,
                    date_livraison: c.date_livraison ?? null,
                    deleted: Boolean(c.deleted_at),
                    caisse_id: c.caisse_id ?? null,
                    sales_agent_name: c.created_by_name ?? null,
                  }));
                if (items.length) setBulkJob({ mode: m, items });
              }}
            >
              <Printer className="mr-1.5 h-4 w-4" />
              {m === "fiche" ? "Imprimer fiche" : m === "recu" ? "Imprimer reçu client" : m === "recu_compta" ? "Reçu client + reçu compta" : "Imprimer reçu compta"}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
            Désélectionner
          </Button>
        </div>
      )}

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div ref={listTopRef} className="scroll-mt-16" aria-hidden="true" />
      {/* Desktop: full table */}

      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "lg:block" : ""}`}>
        <Table>
          <TableHeader>
            <TableRow>
              {multiSelectEnabled && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Tout sélectionner (page)"
                    checked={visible.length > 0 && visible.every((c) => selectedIds.has(c.id))}
                    onCheckedChange={(v) =>
                      setSelectedIds((prev) => {
                        const n = new Set(prev);
                        visible.forEach((c) => (v ? n.add(c.id) : n.delete(c.id)));
                        return n;
                      })
                    }
                  />
                </TableHead>
              )}
              <SortableTableHead className="whitespace-nowrap" sortKey="numero" currentSort={colSort} onSortChange={setColSort}>N° Commande</SortableTableHead>
              {showAgentControls && (
                <SortableTableHead className="whitespace-nowrap" sortKey="agent" currentSort={colSort} onSortChange={setColSort}>Agent</SortableTableHead>
              )}
              <SortableTableHead className="whitespace-nowrap" sortKey="client" currentSort={colSort} onSortChange={setColSort}>Client</SortableTableHead>
              <TableHead className="whitespace-nowrap">Type</TableHead>
              <SortableTableHead className="whitespace-nowrap" sortKey="creee" currentSort={colSort} onSortChange={setColSort}>Créée</SortableTableHead>
              {!isImprimeur && (
                <SortableTableHead className="whitespace-nowrap" sortKey="livraison" currentSort={colSort} onSortChange={setColSort}>Livraison</SortableTableHead>
              )}
              <SortableTableHead className="whitespace-nowrap" sortKey="montant" currentSort={colSort} onSortChange={setColSort} align="right">Montant</SortableTableHead>
              <SortableTableHead className="whitespace-nowrap" sortKey="avance" currentSort={colSort} onSortChange={setColSort} align="right">Avance</SortableTableHead>
              <SortableTableHead className="whitespace-nowrap" sortKey="reste" currentSort={colSort} onSortChange={setColSort} align="right">Reste</SortableTableHead>
              <TableHead className="w-[190px] min-w-[190px] whitespace-nowrap text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={(showAgentControls ? 11 : 10) + (multiSelectEnabled ? 1 : 0)} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && list.length === 0 && (
              <TableRow>
                <TableCell colSpan={(showAgentControls ? 11 : 10) + (multiSelectEnabled ? 1 : 0)} className="text-center text-muted-foreground">
                  Aucune commande.
                </TableCell>
              </TableRow>
            )}
            {visible.map((c) => {
              const isLate = Boolean(c.date_livraison && c.date_livraison < today && c.status !== "livree");
              const isToday = c.date_livraison === today && c.status !== "livree";
              const isDeleted = Boolean(c.deleted_at);
              const canRestore =
                isDeleted &&
                canCreate &&
                Boolean(openCaisse) &&
                openCaisse?.id === c.deletion_caisse_id;
              const isGratuiteRow =
                Number((c as any).montant ?? 0) <= 0.005 &&
                Number((c as any).avance ?? 0) <= 0.005;
              const canDelete =
                !isDeleted &&
                ((canCreate && c.status === "commande_creee") ||
                  (isAdmin && !frozen && isGratuiteRow && c.status !== "livree"));
              return (
              <TableRow
                key={c.id}
                className={`hover:bg-muted/50 ${
                  isDeleted
                    ? "bg-red-500/10 border-l-4 border-l-red-500"
                    : c.urgent && c.status !== "livree" && c.status !== "en_reception" && c.status !== "finalise"
                    ? "bg-red-500/5 border-l-4 border-l-red-500"
                    : (c as any)._dupChild
                    ? "bg-red-500/5 border-l-4 border-l-red-400"
                    : (c as any)._pairChild
                    ? "bg-indigo-500/5 border-l-4 border-l-indigo-400"
                    : ""
                }`}
              >
                {multiSelectEnabled && (
                  <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Sélectionner ${c.numero_commande ?? ""}`}
                      checked={selectedIds.has(c.id)}
                      onCheckedChange={(v) =>
                        setSelectedIds((prev) => {
                          const n = new Set(prev);
                          v ? n.add(c.id) : n.delete(c.id);
                          return n;
                        })
                      }
                    />
                  </TableCell>
                )}
                <TableCell className={`font-mono text-xs ${(c as any)._dupChild || (c as any)._pairChild ? "pl-6" : ""}`}>
                  <div className="flex flex-col gap-1">
                    <span
                      className={`inline-flex w-fit rounded-sm border px-2 py-0.5 text-[11px] font-medium ${STATUS_COLORS[c.status]}`}
                    >
                      {STATUS_LABELS[c.status]}
                      {c.status === "livree" && (
                        (c as any).livraison_via_qr ? (
                          <QrCode className="ml-1 inline h-3 w-3" aria-label="Livrée via scan QR" />
                        ) : (
                          <Hand className="ml-1 inline h-3 w-3" aria-label="Livrée manuellement" />
                        )
                      )}
                    </span>
                    {renderVerreCommandeMeta(c)}
                    <MontureChips c={c} />
                    {isCasseActive(c) && !isReclamationActive(c) && (
                      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <AlertTriangle className="h-3 w-3" />
                        Casse {CASSE_EYE_LABELS[c.casse_eye!] ?? c.casse_eye}
                      </span>
                    )}
                    {isReclamationActive(c) && (
                      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <AlertTriangle className="h-3 w-3" />
                        {reclamationSummary(c.reclamation_detail as any)}
                        {c.reclamation_justif_path && (
                          <ReclamationJustifDownload path={c.reclamation_justif_path} />
                        )}
                      </span>
                    )}
                    {c.monture_source === "donnee" &&
                      c.monture_client_provided !== true &&
                      !c.monture_client_received_at &&
                      ["verre_recu", "en_montage"].includes(c.status) && (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          {c.monture_client_called_at
                            ? "✅ Client appelé — monture attendue"
                            : "⚠️ Monture client — appel requis"}
                        </span>
                      )}
                    {(c.status === "en_reception" ||
                      (c.status === "finalise" && !isMontageOnly)) && (
                      <span
                        className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          c.reception_client_called_at
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {c.reception_client_called_at
                          ? "✅ Client appelé — en attente"
                          : "⚠️ Client à appeler — prête"}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    {(c as any)._dupChild && (
                      <span className="text-red-500" title="Commande dupliquée">↳</span>
                    )}
                    {(c as any)._pairChild && (
                      <span
                        className="text-indigo-500"
                        title="Commande liée (Vision de loin + Vision de près)"
                      >
                        ↳
                      </span>
                    )}
                    {c.numero_commande ?? "—"}
                    <MonthlyPositionChip
                      position={c.monthly_position ?? null}
                      createdAt={c.created_at}
                    />
                    {c.urgent && c.status !== "livree" && c.status !== "en_reception" && c.status !== "finalise" && (
                      <span className="text-base" title="Urgent">🔥</span>
                    )}
                    <CarteRowIcon
                      commandeId={c.id}
                      onClick={() => navigate({ to: "/dashboard/commandes/$id", params: { id: c.id } })}
                    />
                    {isDeleted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <Trash2 className="h-3 w-3" />
                        Supprimée
                      </span>
                    )}
                  </div>

                  {(() => {
                    const mdc =
                      c.prescriptions?.type === "externe"
                        ? "OUI"
                        : c.prescriptions?.type === "interne"
                          ? "NON"
                          : "";
                    if (!mdc) return null;
                    return (
                      <div
                        className={
                          mdc === "OUI"
                            ? "font-medium text-red-600"
                            : "font-medium text-emerald-600"
                        }
                      >
                        MDC:{mdc}
                      </div>
                    );
                  })()}
                </TableCell>
                {showAgentControls && (
                  <TableCell className="text-xs text-muted-foreground">
                    {c.created_by_name ?? "—"}
                  </TableCell>
                )}

                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      {c.clients?.nom_complet ? (
                        isImprimeur ? (
                          <span className="font-bold">{c.clients.nom_complet}</span>
                        ) : (
                        <Link
                          to="/dashboard/clients/$id"
                          params={{ id: c.client_id }}
                          onClick={(e: React.MouseEvent) => e.stopPropagation()}
                          className="font-bold hover:underline"
                        >
                          {c.clients.nom_complet}
                        </Link>
                        )
                      ) : (
                        <span className="font-bold">—</span>
                      )}
                      {c.clients?.mutuelle && (
                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {c.clients.mutuelle === "Autre"
                            ? c.clients.mutuelle_autre || "Autre"
                            : c.clients.mutuelle}
                        </span>
                      )}
                      {(c as any).based_on_id && (
                        <span className="inline-flex items-center rounded border-2 border-red-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-red-600 -rotate-6">
                          Doublé
                        </span>
                      )}
                    </div>
                    {(() => {
                      const dn = c.clients?.date_naissance;
                      if (!dn) return null;
                      const b = new Date(dn);
                      if (isNaN(b.getTime())) return null;
                      const now = new Date();
                      let age = now.getFullYear() - b.getFullYear();
                      const m = now.getMonth() - b.getMonth();
                      if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
                      if (age < 0 || age > 130) return null;
                      return <span className="text-[11px] text-muted-foreground">{age} ans</span>;
                    })()}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${TYPE_COLORS[c.type] ?? "bg-violet-500 text-white"}`}>{TYPE_LABELS[c.type] ?? c.type}</span>
                      <span className="inline-flex items-center rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {c.eyes_ordered ? EYES_ORDERED_SHORT[c.eyes_ordered] ?? c.eyes_ordered : "—"}
                      </span>
                    </div>
                    <CorrectionBlock
                      c={c}
                      annexes={c.prescription_id ? correctionAnnexes?.[c.prescription_id] : undefined}
                      onOpenJustifs={openCorrectionAnnexes}
                    />
                    {c.type_verres && (
                      <span className="text-sm font-bold uppercase tracking-wide text-black dark:text-white">
                        {c.type_verres}
                      </span>
                    )}
                  </div>
                </TableCell>


                <TableCell className="whitespace-nowrap text-xs">
                  <span className="text-muted-foreground">
                    {fmtDate(c.date_commande ?? (c.created_at ?? "").slice(0, 10))}
                  </span>
                </TableCell>

                {!isImprimeur && (<TableCell className="whitespace-nowrap text-xs">
                  {c.status === "livree" && c.delivered_at ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      Livrée le {fmtDate(c.delivered_at.slice(0, 10))}
                    </span>
                  ) : c.date_livraison ? (
                    <span
                      className={
                        isLate
                          ? "inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 font-semibold text-red-700 dark:text-red-300"
                          : isToday
                          ? "inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300"
                          : "text-muted-foreground"
                      }
                    >
                      {fmtDate(c.date_livraison)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>)}

                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {Number(c.montant).toFixed(2)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {Number((c as any).total_avance ?? c.avance ?? 0).toFixed(2)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {Number(c.reste) <= 0.005 ? (
                    <span className="inline-block -rotate-12 rounded border-2 border-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-600">
                      Payée
                    </span>
                  ) : hasVersements(c) ? (
                    <button
                      type="button"
                      onClick={() => setVersementsTarget(c)}
                      className="font-bold text-red-600 underline decoration-dotted underline-offset-2 hover:opacity-80 dark:text-red-400"
                      title="Voir les versements"
                    >
                      {Number(c.reste).toFixed(2)}
                    </button>
                  ) : (
                    <span className="font-bold text-red-600 dark:text-red-400">
                      {Number(c.reste).toFixed(2)}
                    </span>
                  )}
                </TableCell>


                <TableCell className="w-[190px] min-w-[190px] text-right align-top">
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    {c.status === "commande_creee" && !isDeleted && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                          title="Commander au fournisseur (WhatsApp)"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOrderFournisseurId(c.id);
                          }}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </Button>
                        {!isMontageOnly && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={(e) => { e.stopPropagation(); setOrderFournisseurCopyId(c.id); }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        )}
                      </>
                    )}
                    {c.status === "verre_commande" && !isDeleted && !isMontageOnly && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-foreground"
                        title="Copier le message commander au fournisseur"
                        onClick={(e) => { e.stopPropagation(); setOrderFournisseurCopyId(c.id); }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    )}
                    {isCasseActive(c) && canCreate && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
                          title="Recommander le verre cassé (WhatsApp)"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRecommanderCasseId(c.id);
                          }}
                        >
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={(e) => { e.stopPropagation(); setRecommanderCasseCopyId(c.id); }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {isReclamationActive(c) && canCreate && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-orange-600 hover:text-orange-700 hover:bg-orange-500/10"
                          title="Envoyer la réclamation (WhatsApp)"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReclamWa(c);
                          }}
                        >
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={(e) => { e.stopPropagation(); setReclamCopy(c); }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {isMontageOnly && isCasseActive(c) && !(c as any).casse_sent_at && !(c as any).casse_justif_path && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-500/10"
                        title="Ajouter un justificatif de casse"
                        onClick={(e) => {
                          e.stopPropagation();
                          setJustifTarget({ id: c.id, numero: c.numero_commande ?? "", kind: "casse" });
                        }}
                      >
                        <Upload className="h-4 w-4" />
                      </Button>
                    )}
                    {isMontageOnly && isReclamationActive(c) && !(c as any).reclamation_sent_at && !(c as any).reclamation_justif_path && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-orange-600 hover:bg-orange-500/10"
                        title="Ajouter un justificatif de réclamation"
                        onClick={(e) => {
                          e.stopPropagation();
                          setJustifTarget({ id: c.id, numero: c.numero_commande ?? "", kind: "reclamation" });
                        }}
                      >
                        <Upload className="h-4 w-4" />
                      </Button>
                    )}
                    {(c.status === "en_reception" || c.status === "finalise") && !isMontageOnly && !c.reception_client_called_at && (() => {

                      const tel = pickupTelHref(c.clients?.telephone ?? null);
                      const waNumber = pickupWhatsappNumber(
                        c.clients?.telephone ?? null,
                        c.clients?.whatsapp ?? null,
                      );
                      if (!tel && !waNumber) {
                        return (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                            title="Numéro de téléphone du client manquant ou invalide"
                          >
                            <AlertCircle className="h-3 w-3" /> {PHONE_MISSING_LABEL}
                          </span>
                        );
                      }
                      return (
                        <>
                          {tel && (
                            <Button
                              asChild
                              size="sm"
                              variant="ghost"
                              className="text-primary hover:bg-primary/10"
                              title="Appeler le client"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <a href={tel}>
                                <Phone className="h-4 w-4" />
                              </a>
                            </Button>
                          )}
                          {waNumber && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                              title="Envoyer sur WhatsApp"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPickupWa(c);
                              }}
                            >
                              <MessageCircle className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-foreground"
                            title="Copier le message"
                            onClick={(e) => { e.stopPropagation(); setPickupCopy(c); }}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        </>
                      );
                    })()}
                    {!isMontageOnly &&
                      c.monture_source === "donnee" &&
                      c.monture_client_provided !== true &&
                      !c.monture_client_received_at &&
                      Boolean(c.monture_demande_at) &&
                      (() => {
                        const tel = pickupTelHref(c.clients?.telephone ?? null);
                        const waNumber = pickupWhatsappNumber(
                          c.clients?.telephone ?? null,
                          c.clients?.whatsapp ?? null,
                        );
                        if (!tel && !waNumber) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                              title="Numéro de téléphone du client manquant ou invalide"
                            >
                              <AlertCircle className="h-3 w-3" /> {PHONE_MISSING_LABEL}
                            </span>
                          );
                        }
                        return (
                          <>
                            {tel && (
                              <Button
                                asChild
                                size="sm"
                                variant="ghost"
                                className="text-primary hover:bg-primary/10"
                                title="Appeler le client (monture à fournir)"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <a href={tel}>
                                  <Phone className="h-4 w-4" />
                                </a>
                              </Button>
                            )}
                            {waNumber && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                                title="Demander la monture (WhatsApp)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFrameWa(c);
                                }}
                              >
                                <MessageCircle className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground hover:text-foreground"
                              title="Copier le message"
                              onClick={(e) => { e.stopPropagation(); setFrameCopy(c); }}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          </>
                        );
                      })()}
                    {!isDeleted && <CommandeQuickActions commande={c} />}
                    {canRestore && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-amber-700 border-amber-500/40 hover:bg-amber-500/10"
                        title="Rétablir la commande"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRestoreTarget(c);
                        }}
                        disabled={restoreMutation.isPending}
                      >
                        <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Rétablir
                      </Button>
                    )}
                    {isDeleted && (
                      <PurgeCommandeButton
                        commandeId={c.id}
                        numero={c.numero_commande}
                      />
                    )}
                    {!isDeleted &&
                      !isMontageOnly &&
                      c.status === "livree" &&
                      carteAddonEnabled &&
                      !vlIdsToHideCarte.has(c.id) && (() => {
                        const hasCarte = cartesMap?.has(c.id);
                        return (
                          <Button
                            size="sm"
                            variant={hasCarte ? "outline" : "secondary"}
                            title={hasCarte ? "Carte d'authenticité" : "Générer carte d'authenticité"}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate({
                                to: "/dashboard/commandes/carte/$id",
                                params: { id: c.id },
                              });
                            }}
                          >
                            <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                            {hasCarte ? "Carte d'authenticité" : "Générer carte d'authenticité"}
                          </Button>
                        );
                      })()}
                    {!isImprimeur && (<Button
                      size="sm"
                      variant="outline"
                      title="Voir la commande"
                      className="border-primary/50 text-primary shadow-sm hover:bg-primary/10 hover:text-primary"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/commandes/$id",
                          params: { id: c.id },
                        })
                      }
                    >
                      <Eye className="mr-1.5 h-4 w-4" /> {t("btn.details")}
                    </Button>)}
                    {!isMontageOnly && ((c.status === "commande_creee" || c.status === "casse_montage") ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border border-muted-foreground/30 bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
                        title="Commander d'abord au fournisseur avant d'imprimer la fiche"
                      >
                        <Printer className="h-3.5 w-3.5 opacity-60" />
                        Commander d'abord
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        title="Imprimer fiche monture"
                        className="border shadow-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPrintCommandeId(c.id);
                        }}
                      >
                        <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
                      </Button>
                    ))}
                    <CommandeVersementButton
                      commandeId={c.id}
                      reste={c.reste}
                      status={c.status}
                      isDeleted={isDeleted}
                    />
                    {!isMontageOnly &&
                      !isDeleted &&
                      (c.status === "commande_creee" || c.status === "verre_commande") &&
                      c.caisse_id != null &&
                      openCaisse?.id === c.caisse_id && (
                        <ImprComptaButton
                          commandeId={c.id}
                          numeroCommande={c.numero_commande ?? null}
                          clientName={c.clients?.nom_complet ?? null}
                          type={c.type ?? null}
                          dateCreation={c.created_at ?? null}
                          avance={Number((c as any).avance ?? 0)}
                          caisseId={c.caisse_id ?? null}
                          salesAgentName={c.created_by_name ?? null}
                        />
                      )}
                    {!isMontageOnly &&
                      !isDeleted &&
                      (c.status === "commande_creee" || c.status === "verre_commande") && (
                        <RecuWhatsappButton
                          commandeId={c.id}
                          numeroCommande={c.numero_commande ?? null}
                          clientName={c.clients?.nom_complet ?? null}
                          telephone={c.clients?.whatsapp || c.clients?.telephone || null}
                          total={Number(c.montant ?? 0)}
                          verse={Number((c as any).total_avance ?? c.avance ?? 0)}
                          reste={Number(c.reste ?? 0)}
                          type={c.type ?? null}
                          montureSource={(c.monture_source as any) ?? null}
                          dateCreation={c.created_at ?? null}
                          dateLivraison={c.date_livraison ?? null}
                          salesAgentName={c.created_by_name ?? null}
                        />
                      )}
                    {renderAddJustifButton(c)}
                    {canDelete && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Supprimer la commande"
                        className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(c);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Mobile / tablet: stacked cards */}
      <div className={`space-y-3 ${desktopView === "grid" ? "lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "lg:hidden"}`}>
        {isLoading && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}
        {!isLoading && list.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune commande.
          </div>
        )}
          {visible.map((c) => renderMobileCard(c))}
      </div>

      <Pagination
        {...pagerProps}
      />


      {versementsTarget && (
        <CommandeVersementsListDialog
          open
          onOpenChange={(o) => {
            if (!o) setVersementsTarget(null);
          }}
          commandeId={versementsTarget.id}
          numero={versementsTarget.numero_commande}
          montant={Number(versementsTarget.montant)}
          avance={Number((versementsTarget as any).avance ?? 0)}
          reste={Number(versementsTarget.reste)}
        />
      )}

      <CommanderFournisseurDialog
        commandeId={orderFournisseurId}
        open={orderFournisseurId !== null}
        onOpenChange={(o) => {
          if (!o) setOrderFournisseurId(null);
        }}
      />
      <CommanderFournisseurDialog
        commandeId={orderFournisseurCopyId}
        open={orderFournisseurCopyId !== null}
        onOpenChange={(o) => { if (!o) setOrderFournisseurCopyId(null); }}
        mode="copy"
      />
      <CommanderFournisseurDialog
        commandeId={recommanderCasseId}
        open={recommanderCasseId !== null}
        onOpenChange={(o) => {
          if (!o) setRecommanderCasseId(null);
        }}
        casseMode
      />
      <CommanderFournisseurDialog
        commandeId={recommanderCasseCopyId}
        open={recommanderCasseCopyId !== null}
        onOpenChange={(o) => { if (!o) setRecommanderCasseCopyId(null); }}
        casseMode
        mode="copy"
      />
      <DuplicateCommandeDialog
        open={duplicateSource !== null}
        onOpenChange={(o) => {
          if (!o) setDuplicateSource(null);
        }}
        commandeId={duplicateSource?.id ?? null}
        clientNom={duplicateSource?.nom ?? null}
        onDuplicated={(id) => navigate({ to: "/dashboard/commandes/$id", params: { id } })}
      />
      <PickupWhatsappDialog
        open={pickupWa !== null}
        onOpenChange={(o) => { if (!o) setPickupWa(null); }}
        clientName={pickupWa?.clients?.nom_complet ?? null}
        telephone={pickupWa?.clients?.telephone ?? null}
        whatsapp={pickupWa?.clients?.whatsapp ?? null}
        type={pickupWa?.type ?? null}
      />
      <PickupWhatsappDialog
        open={pickupCopy !== null}
        onOpenChange={(o) => { if (!o) setPickupCopy(null); }}
        clientName={pickupCopy?.clients?.nom_complet ?? null}
        telephone={pickupCopy?.clients?.telephone ?? null}
        whatsapp={pickupCopy?.clients?.whatsapp ?? null}
        type={pickupCopy?.type ?? null}
        mode="copy"
      />
      <PickupWhatsappDialog
        open={frameWa !== null}
        onOpenChange={(o) => { if (!o) setFrameWa(null); }}
        clientName={frameWa?.clients?.nom_complet ?? null}
        telephone={frameWa?.clients?.telephone ?? null}
        whatsapp={frameWa?.clients?.whatsapp ?? null}
        type={frameWa?.type ?? null}
        kind="frame_request"
      />
      <PickupWhatsappDialog
        open={frameCopy !== null}
        onOpenChange={(o) => { if (!o) setFrameCopy(null); }}
        clientName={frameCopy?.clients?.nom_complet ?? null}
        telephone={frameCopy?.clients?.telephone ?? null}
        whatsapp={frameCopy?.clients?.whatsapp ?? null}
        type={frameCopy?.type ?? null}
        kind="frame_request"
        mode="copy"
      />
      <ReclamationWhatsappDialog
        open={reclamWa !== null}
        onOpenChange={(o) => { if (!o) setReclamWa(null); }}
        commande={reclamWa}
      />
      <ReclamationWhatsappDialog
        open={reclamCopy !== null}
        onOpenChange={(o) => { if (!o) setReclamCopy(null); }}
        commande={reclamCopy}
        mode="copy"
      />

      <DeleteCommandeDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        numeroCommande={deleteTarget?.numero_commande ?? null}
        avance={Number((deleteTarget as any)?.avance ?? 0)}
        sameCaisse={
          Boolean(openCaisse) &&
          deleteTarget?.caisse_id === openCaisse?.id
        }
        isPending={deleteMutation.isPending}
        onConfirm={(reason) => {
          if (!deleteTarget) return;
          deleteMutation.mutate({ id: deleteTarget.id, reason });
        }}
      />

      <JustifOnlyDialog
        open={justifTarget !== null}
        onOpenChange={(o) => { if (!o) setJustifTarget(null); }}
        kind={justifTarget?.kind ?? "casse"}
        numeroCommande={justifTarget?.numero ?? null}
        isPending={justifMutation.isPending}
        onConfirm={(file) => {
          if (!justifTarget) return;
          justifMutation.mutate({ id: justifTarget.id, kind: justifTarget.kind, file });
        }}
      />

      <JustifOnlyDialog
        open={verreJustifTarget !== null}
        onOpenChange={(o) => { if (!o) setVerreJustifTarget(null); }}
        kind="verre_commande"
        numeroCommande={verreJustifTarget?.numero ?? null}
        isPending={verreJustifMutation.isPending}
        onConfirm={(file) => {
          if (!verreJustifTarget) return;
          verreJustifMutation.mutate({ id: verreJustifTarget.id, file });
        }}
      />

      {verreJustifGallery && (
        <AnnexesLightbox
          items={verreJustifGallery.items}
          index={verreJustifGallery.index}
          onClose={() => setVerreJustifGallery(null)}
          onIndexChange={(i) =>
            setVerreJustifGallery((g) => (g ? { ...g, index: i } : g))
          }
        />
      )}



      <AlertDialog
        open={restoreTarget !== null}
        onOpenChange={(o) => { if (!o) setRestoreTarget(null); }}
      >
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Rétablir la commande</AlertDialogTitle>
            <AlertDialogDescription>
              {restoreTarget?.numero_commande
                ? `${restoreTarget.numero_commande} — `
                : ""}
              La commande sera rétablie à son dernier statut
              {restoreTarget?.status_before_delete
                ? ` « ${STATUS_LABELS[restoreTarget.status_before_delete as CommandeStatus] ?? restoreTarget.status_before_delete} »`
                : ""}
              . Cette action sera enregistrée dans l'historique.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreMutation.isPending}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!restoreTarget) return;
                restoreMutation.mutate(restoreTarget.id, {
                  onSuccess: () => setRestoreTarget(null),
                });
              }}
            >
              {restoreMutation.isPending ? "Rétablissement…" : "Rétablir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={snapId !== null}
        onOpenChange={(o) => {
          if (!o) {
            setSnapId(null);
            navigate({ to: "/dashboard/commandes", search: {} as never, replace: true });
          }
        }}
      >
        <DialogContent className="max-w-lg p-0 gap-0 overflow-hidden">
          <DialogHeader className="border-b px-4 py-3">
            <DialogTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-5 w-5" />
              Commande scannée
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-[75vh] overflow-y-auto p-3">
            {(() => {
              const snapRow = snapId
                ? (rawList as CommandeRow[]).find((c) => c.id === snapId)
                : null;
              if (!snapRow)
                return (
                  <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                    Commande introuvable.
                  </div>
                );
              return renderMobileCard(snapRow);
            })()}
          </div>
        </DialogContent>
      </Dialog>

      <PrintWorkSheetDirect
        commandeId={printCommandeId}
        onClose={() => setPrintCommandeId(null)}
      />
      {bulkJob && (
        <BulkPrintRunner
          items={bulkJob.items}
          mode={bulkJob.mode}
          onDone={() => setBulkJob(null)}
        />
      )}

    </DashboardShell>
  );
}

function ReclamationJustifDownload({ path }: { path: string }) {
  const doSign = useServerFn(getReclamationJustifUrl);
  const [loading, setLoading] = useState(false);
  return (
    <button
      type="button"
      title="Télécharger la photo justificative"
      onClick={async (e) => {
        e.stopPropagation();
        if (loading) return;
        try {
          setLoading(true);
          const { url } = await doSign({ data: { path } });
          if (!url) throw new Error("URL indisponible");
          const { downloadUrlAsFile } = await import("@/lib/download-blob");
          const name = path.split("/").pop() || "justificatif.jpg";
          await downloadUrlAsFile(url, name);
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setLoading(false);
        }
      }}
      className="ml-1 inline-flex items-center rounded-full bg-white/25 p-0.5 hover:bg-white/40"
    >
      <Download className="h-3 w-3" />
    </button>
  );
}
