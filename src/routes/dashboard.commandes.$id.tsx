import { telHref, formatPhoneIntl } from "@/lib/phone";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, History as HistoryIcon, AlertTriangle, MessageCircle, User, ClipboardCopy, Check, CreditCard, QrCode, Hand } from "lucide-react";

import { getCarteByCommande } from "@/lib/cartes.functions";
import { getFinaliseWhatsappStatus } from "@/lib/whatsapp-auto.functions";
import { useAddon as useCarteAddon, useAddon } from "@/hooks/useAddon";
import { listCommandesForClient } from "@/lib/prescriptions.functions";

import { CommanderFournisseurDialog } from "@/components/CommanderFournisseurDialog";
import { DuplicateCommandeDialog } from "@/components/DuplicateCommandeDialog";
import { TransferCommandeDialog } from "@/components/TransferCommandeDialog";
import { Copy, ArrowLeftRight } from "lucide-react";
import { useT } from "@/lib/i18n";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { buildCorrectionClipboard } from "@/lib/correction-format";
import { hasActiveReclamation } from "@/lib/whatsapp-reclamation";
import { formatCorrectionDisplay } from "@/lib/correction-display";

import { CorrectionAnnexesList } from "@/components/CorrectionAnnexesList";
import { CreatedByChip } from "@/components/CreatedByChip";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";


import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useAuth } from "@/lib/auth";
import {
  getCommande,
  markMontureClientCalled,
  markMontureClientReceived,
  markReceptionClientCalled,
  listCommandeVersements,
  restoreCommande,
  resolveCasse,
  deleteCommande,
  getOrderCountsByPrescription,
  deleteVerreCommandeJustif,
  type CommandeStatus,
} from "@/lib/commandes.functions";
import { Checkbox } from "@/components/ui/checkbox";
import { PurgeCommandeButton } from "@/components/PurgeCommandeButton";
import {
  STATUS_LABELS,
  STATUS_COLORS,
  TYPE_LABELS,
  MONTURE_EVENT_LABELS,
  CASSE_EYE_LABELS,
  EYES_ORDERED_LABELS,
} from "@/lib/commande-labels";
import { Phone, PackageCheck, CheckCircle2, RefreshCw } from "lucide-react";
import { CommandeQuickActions } from "@/components/CommandeQuickActions";
import { ROLE_LABELS, type AppRole as AuthRole } from "@/lib/auth";

import { pickupWhatsappNumber, type WhatsappMessageKind } from "@/lib/whatsapp-pickup";
import { PickupWhatsappDialog } from "@/components/PickupWhatsappDialog";
import { CommandePaiementBlock } from "@/components/CommandePaiementBlock";
import { ReclamationBlock } from "@/components/ReclamationBlock";
import { WorkSheetDialog } from "@/components/WorkSheetDialog";
import { PrintWorkSheetDirect } from "@/components/PrintWorkSheetDirect";
import { EditCommandeInfosDialog } from "@/components/EditCommandeInfosDialog";
import { FileText, Pencil, Printer, Trash2, Undo2 } from "lucide-react";
import { PrintLabel } from "@/components/PrintLabel";
import { DeleteCommandeDialog } from "@/components/DeleteCommandeDialog";
import { useFrozen } from "@/hooks/useFrozen";
import { AnnexesLightbox } from "@/components/AnnexesLightbox";


function CopyCorrectionButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.error("Impossible de copier");
        }
      }}
    >
      {copied ? (
        <>
          <Check className="mr-1.5 h-3.5 w-3.5" /> Copié ✓
        </>
      ) : (
        <>
          <ClipboardCopy className="mr-1.5 h-3.5 w-3.5" /> Copier correction
        </>
      )}
    </Button>
  );
}

// Format de copie : voir src/lib/correction-format.ts


export const Route = createFileRoute("/dashboard/commandes/$id")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { print?: 1; livraison?: 1; via?: "qr" } => {
    const out: { print?: 1; livraison?: 1; via?: "qr" } = {};
    const p = s.print;
    if (p === 1 || p === "1" || p === true) out.print = 1;
    const l = s.livraison;
    if (l === 1 || l === "1" || l === true) out.livraison = 1;
    if (s.via === "qr") out.via = "qr";
    return out;
  },
  component: () => (
    <RoleGuard allow={["admin", "agent_vente", "agent_montage"]}>
      <CommandeDetailPage />
    </RoleGuard>
  ),
});

function CommandeDetailPage() {
  const { id } = Route.useParams();
  const { role, user } = useAuth();
  const frozen = useFrozen();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchOne = useServerFn(getCommande);
  const doMarkCalled = useServerFn(markMontureClientCalled);
  const doMarkReceived = useServerFn(markMontureClientReceived);
  const doMarkReceptionCalled = useServerFn(markReceptionClientCalled);
  const doRestore = useServerFn(restoreCommande);
  const doResolveCasse = useServerFn(resolveCasse);

  const { data, isLoading } = useQuery({
    queryKey: ["commande", id],
    queryFn: () => fetchOne({ data: { id } }),
  });

  const cmd = data as any;

  const fetchVersements = useServerFn(listCommandeVersements);
  const { data: versements = [] } = useQuery({
    queryKey: ["commande-versements", id],
    queryFn: () => fetchVersements({ data: { id } }),
  });
  const sumVersements = useMemo(
    () => (versements as any[]).reduce((s, v) => s + Number(v.amount), 0),
    [versements],
  );
  const resteAffiche = cmd
    ? Math.max(0, Number(cmd.montant ?? 0) - Number(cmd.avance ?? 0) - sumVersements)
    : 0;
  const history = (cmd?.history as any[]) ?? [];
  const totalModified =
    history.find((h: any) => h.new_status === "paiement_montant_modifie")?.old_status ?? null;
  const avanceModified =
    history.find((h: any) => h.new_status === "paiement_avance_modifie")?.old_status ?? null;

  const isClientFrame = cmd?.monture_source === "donnee";
  const clientProvided = cmd?.monture_client_provided === true;
  const needsClientFrame = isClientFrame && !clientProvided;
  const montureCalled = Boolean(cmd?.monture_client_called_at);
  const montureReceived = Boolean(cmd?.monture_client_received_at);
  const showMontureAlert =
    needsClientFrame &&
    !montureReceived &&
    Boolean(cmd?.monture_demande_at) &&
    cmd?.status &&
    ["verre_commande", "verre_recu", "en_montage"].includes(cmd.status);
  const [workSheetOpen, setWorkSheetOpen] = useState(false);
  const [editInfosOpen, setEditInfosOpen] = useState(false);
  const [commanderFournisseurOpen, setCommanderFournisseurOpen] = useState(false);
  const [commanderFournisseurCopyOpen, setCommanderFournisseurCopyOpen] = useState(false);
  const [commanderCasseOpen, setCommanderCasseOpen] = useState(false);
  const [commanderCasseCopyOpen, setCommanderCasseCopyOpen] = useState(false);
  const [verreJustifGallery, setVerreJustifGallery] = useState<{
    items: { url: string; name: string }[];
    index: number;
  } | null>(null);

  const [directPrintId, setDirectPrintId] = useState<string | null>(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateAckOpen, setDuplicateAckOpen] = useState(false);
  const [duplicateAck, setDuplicateAck] = useState(false);
  const tt = useT();
  const fetchOrderCounts = useServerFn(getOrderCountsByPrescription);
  const { data: orderCountsMap } = useQuery({
    queryKey: ["order-counts-by-prescription", cmd?.client_id ?? null],
    queryFn: () => fetchOrderCounts({ data: { client_id: cmd!.client_id } }),
    enabled: Boolean(cmd?.client_id && cmd?.prescription_id),
  });
  const dupOrderCount = cmd?.prescription_id
    ? (orderCountsMap as any)?.[cmd.prescription_id] ?? 0
    : 0;

  // Reçu groupé : compter les commandes du client
  const { enabled: recuGroupeEnabled } = useAddon("recu_groupe");
  const { enabled: transfertEnabled } = useAddon("transfert");
  const [transferOpen, setTransferOpen] = useState(false);
  const fetchClientCommandes = useServerFn(listCommandesForClient);
  const { data: clientCmds } = useQuery({
    queryKey: ["client-commandes-count", cmd?.client_id ?? null],
    queryFn: () => fetchClientCommandes({ data: { client_id: cmd!.client_id } }),
    enabled: Boolean(recuGroupeEnabled && cmd?.client_id),
  });
  const clientCmdCount = Array.isArray(clientCmds) ? clientCmds.length : 0;

  const openDuplicateFlow = () => {
    if (cmd?.prescription_id && dupOrderCount > 0) {
      setDuplicateAck(false);
      setDuplicateAckOpen(true);
    } else {
      setDuplicateOpen(true);
    }
  };

  const search = Route.useSearch();
  useEffect(() => {
    if (search.print && cmd) {
      setWorkSheetOpen(true);
      navigate({
        to: "/dashboard/commandes/$id",
        params: { id },
        search: search.livraison ? { livraison: 1 } : {},
        replace: true,
      });
    }
  }, [search.print, cmd, id, navigate]);


  const calledMut = useMutation({
    mutationFn: (vars?: { via_app?: boolean }) =>
      doMarkCalled({ data: { id, via_app: vars?.via_app } }),
    onSuccess: () => {
      toast.success("Appel client enregistré");
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doDeleteVerreJustif = useServerFn(deleteVerreCommandeJustif);
  const deleteVerreJustifMut = useMutation({
    mutationFn: () => doDeleteVerreJustif({ data: { id } }),
    onSuccess: () => {
      toast.success("Photo justificative supprimée");
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });



  const receivedMut = useMutation({
    mutationFn: () => doMarkReceived({ data: { id } }),
    onSuccess: () => {
      toast.success("Monture client reçue");
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const receptionCalledMut = useMutation({
    mutationFn: (vars?: { via_app?: boolean }) =>
      doMarkReceptionCalled({ data: { id, via_app: vars?.via_app } }),
    onSuccess: () => {
      toast.success("Appel client enregistré");
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const restoreMut = useMutation({
    mutationFn: () => doRestore({ data: { id } }),
    onSuccess: () => {
      toast.success("Commande rétablie");
      setRestoreConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doDelete = useServerFn(deleteCommande);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMut = useMutation({
    mutationFn: (reason: string) => doDelete({ data: { id, reason } }),
    onSuccess: () => {
      toast.success("Commande supprimée");
      setDeleteOpen(false);
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resolveCasseMut = useMutation({
    mutationFn: () => doResolveCasse({ data: { id } }),
    onSuccess: () => {
      toast.success("Verre de remplacement reçu — casse résolue");
      qc.invalidateQueries({ queryKey: ["commande", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });



  const { enabled: montageBoost } = useAddon("autoriser_agent_montage");
  const isVenteWriter =
    role === "agent_vente" && cmd?.is_owner !== false;
  const canWriteVente = role === "admin" || isVenteWriter;
  const canRecommanderCasse =
    canWriteVente || (role === "agent_montage" && montageBoost);
  const readOnlyVente = role === "agent_vente" && !isVenteWriter;

  const guardRole =
    role === "agent_vente"
      ? "agent_vente"
      : role === "agent_montage"
      ? "agent_montage"
      : "admin";


  return (
    <DashboardShell
      role={guardRole}
      title="Détail commande"
      subtitle=""
      accent={
        guardRole === "admin"
          ? "bg-primary"
          : guardRole === "agent_vente"
          ? "bg-emerald-500"
          : "bg-amber-500"
      }
    >
      <div className="mb-4">
        <BackButton fallback="/dashboard/commandes" />
      </div>

      {isLoading || !cmd ? (
        <div className="text-muted-foreground">Chargement…</div>
      ) : (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Main column */}
          <div className="min-w-0 space-y-6">
            <Card className={cmd.urgent && cmd.status !== "livree" && cmd.status !== "en_reception" ? "border-red-500/60 bg-red-500/5" : ""}>
              <CardContent className="p-4 sm:p-6">
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 truncate font-mono text-sm text-muted-foreground">
                          {cmd.numero_commande ?? "—"}
                        </p>
                        <MonthlyPositionChip
                          position={(cmd as any).monthly_position ?? null}
                          createdAt={cmd.created_at}
                          size="md"
                        />
                        {cmd.urgent && cmd.status !== "livree" && cmd.status !== "en_reception" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Urgent
                          </span>
                        )}
                      </div>
                      {cmd.date_commande && (
                        <span className="text-sm font-bold text-foreground">
                          Date de commande : {fmtDate(cmd.date_commande)}
                        </span>
                      )}
                    </div>

                    {cmd.based_on && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate({
                            to: "/dashboard/commandes/$id",
                            params: { id: cmd.based_on.id },
                          })
                        }
                        className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Basée sur {cmd.based_on.numero_commande ?? "la commande d'origine"}
                      </button>
                    )}
                    <div className="mt-1 flex min-w-0 flex-col flex-wrap gap-2 sm:flex-row sm:items-center">
                      <h2 className="min-w-0 max-w-full break-words text-xl font-semibold sm:text-2xl">
                        {cmd.clients?.nom_complet ?? "—"}
                      </h2>
                      {cmd.client_id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            navigate({
                              to: "/dashboard/clients/$id",
                              params: { id: cmd.client_id },
                            })
                          }
                        >
                          <User className="mr-1.5 h-3.5 w-3.5" />
                          Voir fiche client
                        </Button>
                      )}
                      {cmd.clients?.mutuelle && (
                        <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                          {cmd.clients.mutuelle === "Autre"
                            ? cmd.clients.mutuelle_autre || "Autre"
                            : cmd.clients.mutuelle}
                        </span>
                      )}
                      {isClientFrame && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${
                            clientProvided
                              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          <PackageCheck className="h-3.5 w-3.5" />
                          Monture client — {clientProvided ? "Fournie" : "Non fournie"}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-primary">
                        {TYPE_LABELS[cmd.type] ?? cmd.type}
                      </span>
                      {cmd.prescriptions?.date_prescription && (
                        <button
                          type="button"
                          onClick={() => {
                            if (cmd.client_id && cmd.prescription_id) {
                              navigate({
                                to: "/dashboard/clients/$id",
                                params: { id: cmd.client_id },
                                hash: `prescription-${cmd.prescription_id}`,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Correction du{" "}
                          {new Date(
                            cmd.prescriptions.date_prescription,
                          ).toLocaleDateString("fr-FR")}
                        </button>
                      )}
                      {cmd.prescriptions?.type && (
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${
                            cmd.prescriptions.type === "interne"
                              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"
                          }`}
                        >
                          MDC : {cmd.prescriptions.type === "interne" ? "NON" : "OUI"}
                        </span>
                      )}
                    </div>
                    {cmd.created_by_personnel?.name && (
                      <div className="mt-2">
                        <CreatedByChip name={cmd.created_by_personnel.name} prefix="Créée par" />
                      </div>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col items-stretch gap-1.5 sm:items-end">
                    <span
                      className={`inline-flex rounded-full border px-3 py-1 text-sm font-medium ${STATUS_COLORS[cmd.status as CommandeStatus]}`}
                    >
                      {STATUS_LABELS[cmd.status as CommandeStatus]}
                      {cmd.status === "livree" && (
                        cmd.livraison_via_qr ? (
                          <span
                            className="ml-1.5 inline-flex items-center"
                            title="Livrée via scan QR"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <span
                            className="ml-1.5 inline-flex items-center"
                            title="Livrée manuellement"
                          >
                            <Hand className="h-3.5 w-3.5" />
                          </span>
                        )
                      )}
                    </span>
                    <WhatsappAutoBadge commandeId={cmd.id} />
                    {(cmd as any).verre_commande_par && (
                      <div className="flex flex-col gap-1.5 sm:items-end">
                        <span className="text-xs text-muted-foreground sm:text-right">
                          Commandé par : {(cmd as any).verre_commande_par}
                          {(() => {
                            const at = history.find(
                              (h: any) => h.new_status === "verre_commande",
                            )?.changed_at;
                            return at
                              ? ` à ${new Date(at).toLocaleTimeString("fr-FR", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}`
                              : "";
                          })()}
                        </span>
                        {(() => {
                          // Toutes les photos justificatives « verre commandé » :
                          // la principale + les supplémentaires (une ligne
                          // d'historique par photo).
                          const allJustifs = history.filter(
                            (h: any) =>
                              (h.new_status === "verre_commande" ||
                                h.new_status === "verre_commande_justif") &&
                              h.justif_url,
                          ) as any[];
                          if (allJustifs.length === 0) return null;
                          const lightboxItems = allJustifs.map((h: any) => ({
                            url: h.justif_url as string,
                            name:
                              (h.justif_path as string | undefined)
                                ?.split("/")
                                .pop() || "Justificatif verre commandé",
                          }));
                          const canDeleteJustif =
                            !frozen &&
                            (role === "admin" ||
                              Boolean(
                                user?.id &&
                                  (cmd as any).created_by === user.id,
                              ));
                          return (
                            <div className="flex items-center gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {lightboxItems.map((item, i) => (
                                  <Button
                                    key={i}
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                      setVerreJustifGallery({
                                        items: lightboxItems,
                                        index: i,
                                      })
                                    }
                                    title={`Voir la photo justificative${lightboxItems.length > 1 ? ` (${i + 1}/${lightboxItems.length})` : ""}`}
                                    aria-label="Voir la photo justificative"
                                    className="relative h-16 w-16 p-0"
                                  >
                                    <img
                                      src={item.url}
                                      alt="Justificatif verre commandé"
                                      className="h-16 w-16 rounded border border-border object-cover transition-opacity hover:opacity-80"
                                    />
                                  </Button>
                                ))}
                              </div>
                              {canDeleteJustif && lightboxItems.length > 1 && (
                                <button
                                  type="button"
                                  disabled={deleteVerreJustifMut.isPending}
                                  onClick={() => deleteVerreJustifMut.mutate()}
                                  title="Supprimer la photo justificative principale"
                                  className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300"
                                >
                                  <Trash2 className="h-3 w-3" /> Supprimer
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                    {!cmd.deleted_at && (
                      (cmd.status === "commande_creee" || cmd.status === "casse_montage") ? (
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
                          className="animate-blink-green-red border shadow-sm"
                          title="Imprimer fiche monture"
                          onClick={() => setDirectPrintId(cmd.id)}
                        >
                          <Printer className="mr-1.5 h-3.5 w-3.5" />
                          <PrintLabel /> fiche
                        </Button>
                      )
                    )}
                    {cmd.deleted_at && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimée
                      </span>
                    )}
                    {!cmd.deleted_at &&
                      role === "admin" &&
                      !frozen &&
                      Number(cmd.montant ?? 0) <= 0.005 &&
                      Number(cmd.avance ?? 0) <= 0.005 &&
                      cmd.status !== "livree" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Supprimer la commande"
                          className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                          onClick={() => setDeleteOpen(true)}
                        >
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Supprimer
                        </Button>
                      )}
                    <DeleteCommandeDialog
                      open={deleteOpen}
                      onOpenChange={setDeleteOpen}
                      numeroCommande={cmd.numero_commande ?? null}
                      avance={Number(cmd.avance ?? 0)}
                      sameCaisse={false}
                      isPending={deleteMut.isPending}
                      onConfirm={(reason) => deleteMut.mutate(reason)}
                    />
                    {cmd.status === "commande_creee" && canWriteVente && !cmd.deleted_at && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => setCommanderFournisseurOpen(true)}
                          className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                          Commander au fournisseur
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={() => setCommanderFournisseurCopyOpen(true)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {cmd.status === "verre_commande" && canWriteVente && !cmd.deleted_at && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-foreground"
                        title="Copier le message commander au fournisseur"
                        onClick={() => setCommanderFournisseurCopyOpen(true)}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    )}

                    {cmd.casse_eye && cmd.casse_at && !cmd.casse_resolved_at && !hasActiveReclamation(cmd as any) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Casse {CASSE_EYE_LABELS[cmd.casse_eye] ?? cmd.casse_eye}
                      </span>
                    )}
                    {!frozen && cmd.status === "livree" &&
                      canWriteVente && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            navigate({
                              to: "/dashboard/commandes/new",
                              search: { reorder_from: cmd.id },
                            })
                          }
                        >
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                          Commander à nouveau
                        </Button>
                      )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <ReclamationBlock commande={cmd} />


            {cmd.casse_eye && cmd.casse_at && !cmd.casse_resolved_at && !hasActiveReclamation(cmd as any) && (
              <Card className="border-red-500/60 bg-red-500/5">
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div className="flex-1 space-y-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">
                            Casse au montage
                          </h3>
                          {cmd.casse_sent_at && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                              <PackageCheck className="h-3 w-3" /> Envoyé
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm">
                          Œil(s) concerné(s) :{" "}
                          <span className="font-semibold">
                            {CASSE_EYE_LABELS[cmd.casse_eye] ?? cmd.casse_eye}
                          </span>
                        </p>
                        <p className="text-sm">
                          À recommander :{" "}
                          <span className="font-semibold text-red-700 dark:text-red-300">
                            {CASSE_EYE_LABELS[cmd.casse_eye] ?? cmd.casse_eye}
                          </span>
                        </p>
                        {cmd.casse_note && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            Note : {cmd.casse_note}
                          </p>
                        )}
                        {cmd.casse_at && (
                          <p className="text-xs text-muted-foreground">
                            Déclaré le{" "}
                            {new Date(cmd.casse_at).toLocaleString("fr-FR")}
                          </p>
                        )}
                        {cmd.casse_sent_at && (
                          <p className="text-xs text-emerald-700 dark:text-emerald-300">
                            Recommandé le{" "}
                            {new Date(cmd.casse_sent_at).toLocaleString("fr-FR")}
                          </p>
                        )}
                        {(cmd as any).casse_justif_url && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const { downloadUrlAsFile } = await import("@/lib/download-blob");
                                const url = (cmd as any).casse_justif_url as string;
                                const name =
                                  ((cmd as any).casse_justif_path as string | undefined)?.split("/").pop() ||
                                  "casse-justificatif.jpg";
                                await downloadUrlAsFile(url, name);
                              } catch (err) {
                                toast.error((err as Error).message);
                              }
                            }}
                            className="mt-1 inline-flex items-center gap-1 rounded-md border border-red-300 bg-white/70 px-2 py-0.5 text-[11px] font-medium text-red-800 hover:bg-white dark:bg-red-950/40 dark:text-red-200"
                          >
                            📎 Photo justificative — Télécharger
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canRecommanderCasse && (
                          <>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => setCommanderCasseOpen(true)}
                            >
                              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                              {cmd.casse_sent_at
                                ? "Renvoyer sur WhatsApp"
                                : "Recommander le verre cassé"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground hover:text-foreground"
                              title="Copier le message"
                              onClick={() => setCommanderCasseCopyOpen(true)}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          </>
                        )}

                        {cmd.casse_sent_at && role === "admin" && (
                          <Button
                            size="sm"
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                            disabled={resolveCasseMut.isPending}
                            onClick={() => resolveCasseMut.mutate()}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            Verre de remplacement reçu
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {showMontureAlert && (
              <Card className="border-amber-500/60 bg-amber-500/5">
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold text-amber-900 dark:text-amber-200">
                        {montureCalled
                          ? "✅ Client déjà appelé — en attente de la monture"
                          : "⚠️ En attente de la monture client — appel requis"}
                      </p>
                      <CallClientLink
                        name={cmd.clients?.nom_complet ?? null}
                        phone={cmd.clients?.telephone ?? null}
                        whatsapp={cmd.clients?.whatsapp ?? null}
                        type={cmd.type ?? null}
                        kind="frame_request"
                        disabled={montureCalled || calledMut.isPending}
                        onCall={() => {
                          if (!montureCalled) calledMut.mutate({ via_app: true } as any);
                        }}
                      />
                      {montureCalled && cmd.monture_client_called_at && (
                        <p className="text-xs text-muted-foreground">
                          Appelé le{" "}
                          {new Date(cmd.monture_client_called_at).toLocaleString("fr-FR")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={montureCalled ? "secondary" : "default"}
                      disabled={montureCalled || calledMut.isPending}
                      onClick={() => calledMut.mutate(undefined)}
                    >
                      <Phone className="mr-1.5 h-3.5 w-3.5" />
                      {montureCalled ? "Appel effectué" : "Marquer appelé"}
                    </Button>
                    <Button
                      size="sm"
                      variant="default"
                      disabled={receivedMut.isPending}
                      onClick={() => receivedMut.mutate()}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Monture reçue
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {(cmd.status === "en_reception" || cmd.status === "finalise") && (
              <Card
                className={
                  cmd.reception_client_called_at
                    ? "border-emerald-500/60 bg-emerald-500/5"
                    : "border-amber-500/60 bg-amber-500/5"
                }
              >
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        cmd.reception_client_called_at
                          ? "text-emerald-600"
                          : "text-amber-600"
                      }`}
                    />
                    <div>
                      <p
                        className={`font-semibold ${
                          cmd.reception_client_called_at
                            ? "text-emerald-900 dark:text-emerald-200"
                            : "text-amber-900 dark:text-amber-200"
                        }`}
                      >
                        {cmd.reception_client_called_at
                          ? "✅ Client appelé — en attente de récupération"
                          : "⚠️ Client à appeler — commande prête à récupérer"}
                      </p>
                      <CallClientLink
                        name={cmd.clients?.nom_complet ?? null}
                        phone={cmd.clients?.telephone ?? null}
                        whatsapp={cmd.clients?.whatsapp ?? null}
                        type={cmd.type ?? null}
                        disabled={
                          Boolean(cmd.reception_client_called_at) ||
                          receptionCalledMut.isPending
                        }
                        onCall={() => {
                          if (!cmd.reception_client_called_at)
                            receptionCalledMut.mutate({ via_app: true });
                        }}
                      />
                      {cmd.reception_client_called_at && (
                        <p className="text-xs text-muted-foreground">
                          Appelé le{" "}
                          {new Date(cmd.reception_client_called_at).toLocaleString("fr-FR")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={cmd.reception_client_called_at ? "secondary" : "default"}
                      disabled={
                        Boolean(cmd.reception_client_called_at) ||
                        receptionCalledMut.isPending
                      }
                      onClick={() => receptionCalledMut.mutate(undefined)}
                    >
                      <Phone className="mr-1.5 h-3.5 w-3.5" />
                      {cmd.reception_client_called_at
                        ? "Appel effectué"
                        : "Marquer appelé"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}


            <Card className="bg-muted/30">
              <CardContent className="grid min-w-0 gap-3 p-4 sm:gap-5 sm:p-6 md:grid-cols-2">
                <ProminentInfo label="Date de livraison" value={fmtDate(cmd.date_livraison)} />
                <ProminentInfo label="Fournisseur" value={cmd.fournisseurs?.nom ?? "—"} />
                {cmd.type === "lentilles" ? (
                  <ProminentInfo label="Lentilles" value={cmd.lentilles ?? "—"} />
                ) : (
                  <>
                    <ProminentInfo
                      label="Monture"
                      value={
                        cmd.monture_source === "boutique"
                          ? `Monture boutique${cmd.monture_marque ? ` — ${cmd.monture_marque}` : ""}`
                          : cmd.monture_source === "donnee"
                          ? `Monture client — ${cmd.monture_client_provided ? "Fournie" : "Non fournie"}`
                          : "—"
                      }
                    />
                    <ProminentInfo label="Type de verre" value={cmd.type_verres ?? "—"} />
                  </>
                )}
                <ProminentInfo label="Quantité" value={String(cmd.quantite ?? 1)} />
                {cmd.notes && (
                  <div className="md:col-span-2">
                    <ProminentInfo label="Notes" value={cmd.notes} />
                  </div>
                )}
              </CardContent>
            </Card>


            {(() => {
              const eyes = cmd.eyes_ordered as "both" | "od" | "og" | null | undefined;
              const hasEyes = eyes === "both" || eyes === "od" || eyes === "og";
              const showOD = eyes === "both" || eyes === "od";
              const showOG = eyes === "both" || eyes === "og";
              const showAddition = cmd.type === "progressif" || cmd.type === "double_foyer";
              return (
              <Card id="correction-snapshot">
                <CardContent className="p-4 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Correction (snapshot commande)
                    </h3>
                    <div className="flex items-center gap-2">
                      {hasEyes && (
                        <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                          Commande : {EYES_ORDERED_LABELS[eyes!] ?? eyes}
                        </span>
                      )}
                      {hasEyes && (
                        <CopyCorrectionButton
                          text={buildCorrectionClipboard({
                            clientName: cmd.clients?.nom_complet ?? null,
                            showOD,
                            showOG,
                            od: {
                              sphere: cmd.od_sphere,
                              cylinder: cmd.od_cylinder,
                              axe: cmd.od_axe,
                              addition: cmd.od_addition,
                            },
                            og: {
                              sphere: cmd.og_sphere,
                              cylinder: cmd.og_cylinder,
                              axe: cmd.og_axe,
                              addition: cmd.og_addition,
                            },
                          })}
                        />
                      )}
                    </div>
                  </div>
                  {!hasEyes ? (
                    <p className="text-sm text-muted-foreground">Yeux non renseignés</p>
                  ) : (
                    <div className={`grid gap-4 ${eyes === "both" ? "md:grid-cols-2" : "md:grid-cols-1"}`}>
                      {showOD && (
                        <div className="rounded-lg border border-border p-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Œil droit (OD)</p>
                          <p className="font-mono text-sm font-bold">
                            {formatCorrection(cmd.od_sphere, cmd.od_cylinder, cmd.od_axe, cmd.od_addition, showAddition)}
                          </p>
                        </div>
                      )}
                      {showOG && (
                        <div className="rounded-lg border border-border p-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Œil gauche (OG)</p>
                          <p className="font-mono text-sm font-bold">
                            {formatCorrection(cmd.og_sphere, cmd.og_cylinder, cmd.og_axe, cmd.og_addition, showAddition)}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="mt-4 flex justify-center">
                    <Button
                      size="sm"
                      onClick={() => setWorkSheetOpen(true)}
                      style={{ backgroundColor: "#6366F1", color: "#fff" }}
                      className="hover:opacity-90"
                    >
                      <FileText className="mr-1.5 h-3.5 w-3.5" />
                      📄 Générer fiche
                    </Button>
                  </div>
                </CardContent>
              </Card>
              );
            })()}





            {cmd.prescription_id && role !== "agent_montage" && (
              <CorrectionAnnexesList
                prescriptionId={cmd.prescription_id}
                canDelete={false}
                mode="snapshot"
                closable
              />
            )}

            {cmd.type === "progressif" && cmd.progressive && (
              <Card>
                <CardContent className="p-4 sm:p-6">
                  <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Mesures progressif
                  </h3>
                  <div className="flex flex-nowrap gap-4 overflow-x-auto pb-1 md:grid md:grid-cols-2">
                    <Info className="shrink-0" label="EP OD" value={fmtNum(cmd.progressive.ecart_pupillaire_od)} />
                    <Info className="shrink-0" label="EP OG" value={fmtNum(cmd.progressive.ecart_pupillaire_og)} />
                    <Info className="shrink-0" label="HP OD" value={fmtNum(cmd.progressive.hauteur_pupillaire_od)} />
                    <Info className="shrink-0" label="HP OG" value={fmtNum(cmd.progressive.hauteur_pupillaire_og)} />
                    <Info className="shrink-0" label="Grand diamètre" value={fmtNum(cmd.progressive.grand_diametre)} />
                    <Info className="shrink-0" label="Hauteur calibre" value={fmtNum(cmd.progressive.hauteur_calibre)} />
                    <Info className="shrink-0" label="Pont" value={fmtNum(cmd.progressive.pont)} />
                  </div>
                </CardContent>
              </Card>
            )}

            {(cmd.type === "vision_loin" ||
              cmd.type === "vision_pres" ||
              cmd.type === "double_foyer") &&
              cmd.progressive && (
                <Card>
                  <CardContent className="p-4 sm:p-6">
                    <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Écarts pupillaires
                    </h3>
                    <div className="flex flex-nowrap gap-4 overflow-x-auto pb-1 md:grid md:grid-cols-2">
                      <Info className="shrink-0" label="EP OD" value={fmtNum(cmd.progressive.ecart_pupillaire_od)} />
                      <Info className="shrink-0" label="EP OG" value={fmtNum(cmd.progressive.ecart_pupillaire_og)} />
                      <Info className="shrink-0" label="HP OD" value={fmtNum(cmd.progressive.hauteur_pupillaire_od)} />
                      <Info className="shrink-0" label="HP OG" value={fmtNum(cmd.progressive.hauteur_pupillaire_og)} />
                    </div>
                  </CardContent>
                </Card>
              )}

            {!frozen && canWriteVente && cmd.status !== "livree" && cmd.status !== "finalise" && cmd.status !== "finalisee" && !cmd.deleted_at && (
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-500 text-red-500 hover:bg-red-50 hover:text-red-600"
                  onClick={() => setEditInfosOpen(true)}
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  Modifier les infos de la commande
                </Button>
              </div>
            )}


            <Card>
              <CardContent className="p-4 sm:p-6">
                <h3 className="mb-4 flex items-center text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <HistoryIcon className="mr-2 h-4 w-4" /> Historique
                </h3>
                <div className="space-y-3">
                  {(cmd.history as any[]).length === 0 && (
                    <p className="text-sm text-muted-foreground">Aucun changement.</p>
                  )}
                  {(cmd.history as any[]).map((h) => {
                    const s = h.new_status as string;
                    const montureLabel = MONTURE_EVENT_LABELS[s];
                    const isCasseEvent = s?.startsWith("monture_casse_");

                    // Sub-line details for contextual entries
                    const detailLines: string[] = [];
                    let overrideTitle: string | null = null;
                    if (s === "monture_casse_od") {
                      overrideTitle = "Casse montage signalée";
                      detailLines.push("Casse OD");
                    } else if (s === "monture_casse_og") {
                      overrideTitle = "Casse montage signalée";
                      detailLines.push("Casse OG");
                    } else if (s === "monture_casse_both") {
                      overrideTitle = "Casse montage signalée";
                      detailLines.push("Casse OD + OG");
                    } else if (s === "reception_partielle_od") {
                      overrideTitle = "Réception partielle";
                      detailLines.push("OD reçu");
                    } else if (s === "reception_partielle_og") {
                      overrideTitle = "Réception partielle";
                      detailLines.push("OG reçu");
                    } else if (s === "reclamation_declaree") {
                      overrideTitle = "Réclamation déclarée";
                      const d = (cmd.reclamation_detail ?? {}) as {
                        od?: string | null;
                        og?: string | null;
                      };
                      if (d.od === "manquant") detailLines.push("OD manquant");
                      if (d.od === "errone")
                        detailLines.push("OD erroné — correction reçue incorrecte");
                      if (d.og === "manquant") detailLines.push("OG manquant");
                      if (d.og === "errone")
                        detailLines.push("OG erroné — correction reçue incorrecte");
                    } else if (
                      (s === "paiement_montant_modifie" || s === "paiement_avance_modifie") &&
                      h.old_status
                    ) {
                      detailLines.push(`Ancienne valeur → nouvelle : ${h.old_status}`);
                    } else if (s === "infos_modifiees") {
                      overrideTitle = "✏️ Infos commande modifiées";
                      if (h.old_status) {
                        for (const line of String(h.old_status).split("\n")) {
                          if (line.trim()) detailLines.push(line);
                        }
                      }
                    } else if (s === "commande_supprimee") {
                      overrideTitle = "🗑️ Commande supprimée";
                      if (h.old_status) {
                        detailLines.push(`Motif : ${h.old_status}`);
                      }
                    } else if (s === "commande_retablie") {
                      overrideTitle = "↩️ Commande rétablie";
                    } else if (s === "verre_commande_justif") {
                      overrideTitle = "📎 Justificatif « Commandé »";
                    } else if (s === "commande_transferee") {
                      overrideTitle = "🔁 Commande transférée";
                      if (h.old_status) {
                        for (const line of String(h.old_status).split("\n")) {
                          if (line.trim()) detailLines.push(line);
                        }
                      }
                    }



                    return (
                      <div
                        key={h.id}
                        className="flex items-center justify-between border-b border-border pb-3 last:border-b-0 last:pb-0"
                      >
                        <div className="text-sm">
                          {overrideTitle ? (
                            <span className="font-medium">{overrideTitle}</span>
                          ) : montureLabel ? (
                            <span className="font-medium">{montureLabel}</span>
                          ) : (
                            <>
                              <span className="font-medium">
                                {h.old_status
                                  ? STATUS_LABELS[h.old_status as CommandeStatus]
                                  : "Création"}
                              </span>{" "}
                              →{" "}
                              <span className="font-medium">
                                {STATUS_LABELS[h.new_status as CommandeStatus] ??
                                  h.new_status}
                                {h.new_status === "livree" && (
                                  cmd.livraison_via_qr ? (
                                    <span
                                      className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                      title="Livrée via scan QR"
                                    >
                                      <QrCode className="h-3 w-3" /> QR
                                    </span>
                                  ) : (
                                    <span
                                      className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-slate-500/40 bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300"
                                      title="Livrée manuellement"
                                    >
                                      <Hand className="h-3 w-3" /> Manuel
                                    </span>
                                  )
                                )}
                              </span>
                              {h.new_status === "verre_commande" &&
                                (cmd as any).verre_commande_par && (
                                  <span className="text-xs text-muted-foreground">
                                    {" "}
                                    (commandé par : {(cmd as any).verre_commande_par})
                                  </span>
                                )}
                            </>
                          )}
                          {detailLines.map((line, i) => (
                            <p key={i} className="text-xs text-muted-foreground">
                              ↳ {line}
                            </p>
                          ))}
                          {h.justif_url && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const { downloadUrlAsFile } = await import("@/lib/download-blob");
                                  await downloadUrlAsFile(h.justif_url as string, `justificatif-${h.id}.jpg`);
                                } catch (err) {
                                  toast.error((err as Error).message);
                                }
                              }}
                              className="mt-1 inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium hover:bg-muted"
                            >
                              📎 Photo justificative — Télécharger
                            </button>
                          )}
                          {h.new_status === "verre_commande" &&
                            h.justif_url &&
                            !frozen &&
                            (role === "admin" ||
                              (user?.id &&
                                (cmd as any).created_by === user.id)) && (
                              <button
                                type="button"
                                disabled={deleteVerreJustifMut.isPending}
                                onClick={() => deleteVerreJustifMut.mutate()}
                                className="ml-1 mt-1 inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300"
                              >
                                <Trash2 className="h-3 w-3" /> Supprimer la photo
                              </button>
                            )}
                          {isCasseEvent && h.old_status && (
                            <p className="text-xs italic text-muted-foreground">
                              Note : {h.old_status}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {h.personnel?.name ?? h.personnel?.email ?? "—"}
                            {h.device ? (
                              <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {h.device}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {new Date(h.changed_at).toLocaleString("fr-FR")}
                        </span>
                      </div>
                    );
                  })}

                </div>
              </CardContent>
            </Card>
          </div>

          {/* Side column */}
          <div className="min-w-0 space-y-6">
            {role !== "agent_montage" && (
              <Card>
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <CommandePaiementBlock
                    readOnly={readOnlyVente}
                    commandeId={cmd.id}
                    montant={Number(cmd.montant)}
                    avance={Number(cmd.avance)}
                    caisseLabel={cmd.caisses?.label ?? (cmd.caisse_id ? "Caisse" : "—")}
                    status={cmd.status}
                    isDeleted={Boolean(cmd.deleted_at)}
                    numeroCommande={cmd.numero_commande ?? null}
                    clientName={cmd.clients?.nom_complet ?? null}
                    clientPhone={cmd.clients?.telephone ?? null}
                    clientWhatsapp={cmd.clients?.whatsapp ?? null}
                    type={(cmd as any).type ?? null}
                    montureSource={(cmd as any).monture_source ?? null}
                    dateCreation={(cmd as any).date_commande ?? (cmd as any).created_at ?? null}
                    dateLivraison={(cmd as any).date_livraison ?? null}
                    commandeCaisseId={(cmd as any).caisse_id ?? null}
                    salesAgentName={cmd.created_by_personnel?.name ?? null}
                    montantModified={(cmd.history as any[]).some(
                      (h) => h.new_status === "paiement_montant_modifie",
                    )}
                    avanceModified={(cmd.history as any[]).some(
                      (h) => h.new_status === "paiement_avance_modifie",
                    )}
                  />
                </CardContent>
              </Card>
            )}

            {recuGroupeEnabled && role !== "agent_montage" && cmd.client_id && (
              <Card>
                <CardContent className="space-y-2 p-4 sm:p-6">
                  <h3 className="text-sm font-semibold">Reçu groupé</h3>
                  <p className="text-xs text-muted-foreground">
                    توصيل واحد لمجموعة من الطلبات
                  </p>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={clientCmdCount < 2}
                    onClick={() =>
                      navigate({
                        to: "/dashboard/clients/$id",
                        params: { id: cmd.client_id! },
                        search: { group: 1 } as never,
                        hash: "commandes",
                      })
                    }
                  >
                    <Printer className="mr-1.5 h-3.5 w-3.5" />
                    Générer reçu commandes groupés
                  </Button>
                  {clientCmdCount < 2 && (
                    <p className="text-xs text-muted-foreground">
                      Ce client n'a qu'une seule commande.
                    </p>
                  )}
                </CardContent>
              </Card>
            )}



            {cmd.deleted_at ? (
              <Card className="border-red-500/60 bg-red-500/5">
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">
                        Commande supprimée
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Impossible de changer le statut tant qu'elle n'est pas
                        rétablie.
                      </p>
                      {cmd.deletion_reason && (
                        <p className="text-xs text-muted-foreground">
                          Motif : {cmd.deletion_reason}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground italic">
                    Changement de statut désactivé
                  </p>
                  {!frozen && canWriteVente && !(cmd as any).purged_at && (
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => setRestoreConfirmOpen(true)}
                      disabled={restoreMut.isPending}
                    >
                      <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                      Rétablir la commande
                    </Button>
                  )}
                  {!(cmd as any).purged_at && (
                    <PurgeCommandeButton
                      commandeId={cmd.id}
                      numero={cmd.numero_commande}
                      className="w-full border-red-500/40 text-red-600 hover:bg-red-500/10 hover:text-red-700"
                      onDeleted={() => navigate({ to: "/dashboard/commandes" })}
                    />
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Actions
                  </h3>
                  <CommandeQuickActions
                    commande={cmd}
                    readOnly={readOnlyVente}
                    autoOpenLivraison={search.livraison === 1}
                    viaQr={search.via === "qr"}
                    onConsumeAutoOpen={() =>
                      navigate({
                        to: "/dashboard/commandes/$id",
                        params: { id },
                        search: {},
                        replace: true,
                      })
                    }
                  />

                  <CarteSection cmd={cmd} />
                </CardContent>
              </Card>
            )}
            {!frozen && role === "agent_vente" && canWriteVente && !cmd.deleted_at && (
              <Card>
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    {tt("dup.btn")}
                  </h3>
                  <Button
                    className="w-full border-indigo-500/50 text-indigo-600 hover:bg-indigo-500/10"
                    variant="outline"
                    onClick={openDuplicateFlow}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    {tt("dup.btn")}
                  </Button>
                </CardContent>
              </Card>
            )}
            {transfertEnabled &&
              !frozen &&
              role === "agent_vente" &&
              canWriteVente &&
              !cmd.deleted_at && (
                <Card>
                  <CardContent className="space-y-3 p-4 sm:p-6">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Transférer / تحويل
                    </h3>
                    <Button
                      className="w-full border-amber-500/50 text-amber-600 hover:bg-amber-500/10"
                      variant="outline"
                      onClick={() => setTransferOpen(true)}
                    >
                      <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                      Transférer
                    </Button>
                  </CardContent>
                </Card>
              )}
          </div>
        </div>
      )}


      <AlertDialog open={restoreConfirmOpen} onOpenChange={setRestoreConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rétablir la commande</AlertDialogTitle>
            <AlertDialogDescription>
              {cmd?.numero_commande ? `${cmd.numero_commande} — ` : ""}
              La commande sera rétablie à son dernier statut
              {cmd?.status_before_delete
                ? ` « ${STATUS_LABELS[cmd.status_before_delete as CommandeStatus] ?? cmd.status_before_delete} »`
                : ""}
              . Cette action sera enregistrée dans l'historique.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreMut.isPending}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                restoreMut.mutate();
              }}
            >
              {restoreMut.isPending ? "Rétablissement…" : "Rétablir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CommanderFournisseurDialog
        commandeId={commanderFournisseurOpen ? id : null}
        open={commanderFournisseurOpen}
        onOpenChange={setCommanderFournisseurOpen}
      />
      <CommanderFournisseurDialog
        commandeId={commanderFournisseurCopyOpen ? id : null}
        open={commanderFournisseurCopyOpen}
        onOpenChange={setCommanderFournisseurCopyOpen}
        mode="copy"
      />
      <CommanderFournisseurDialog
        commandeId={commanderCasseOpen ? id : null}
        open={commanderCasseOpen}
        onOpenChange={setCommanderCasseOpen}
        casseMode
      />
      <CommanderFournisseurDialog
        commandeId={commanderCasseCopyOpen ? id : null}
        open={commanderCasseCopyOpen}
        onOpenChange={setCommanderCasseCopyOpen}
        casseMode
        mode="copy"
      />


      {cmd && (
        <DuplicateCommandeDialog
          open={duplicateOpen}
          onOpenChange={setDuplicateOpen}
          commandeId={id}
          clientNom={cmd.clients?.nom_complet ?? null}
          onDuplicated={(newId) =>
            navigate({ to: "/dashboard/commandes/$id", params: { id: newId } })
          }
        />
      )}

      {cmd && transfertEnabled && (
        <TransferCommandeDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          commandeId={id}
          numeroCommande={cmd.numero_commande ?? null}
          clientNom={cmd.clients?.nom_complet ?? null}
          createdAt={cmd.created_at ?? null}
          currentOwnerId={(cmd as any).created_by ?? null}
        />
      )}

      <AlertDialog open={duplicateAckOpen} onOpenChange={setDuplicateAckOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tt("reminder.correction_ordered.title")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dupOrderCount > 1
                ? tt("reminder.correction_ordered.desc_many").replace(
                    "{n}",
                    String(dupOrderCount),
                  )
                : tt("reminder.correction_ordered.desc_one")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <Checkbox
              id="dup-ack"
              checked={duplicateAck}
              onCheckedChange={(v) => setDuplicateAck(v === true)}
            />
            <label
              htmlFor="dup-ack"
              className="cursor-pointer text-sm leading-snug"
            >
              {tt("reminder.correction_ordered.ack")}
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{tt("btn.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!duplicateAck}
              onClick={() => {
                setDuplicateAckOpen(false);
                setDuplicateOpen(true);
              }}
            >
              {tt("btn.continue")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {cmd && (
        <EditCommandeInfosDialog
          open={editInfosOpen}
          onOpenChange={setEditInfosOpen}
          commande={cmd}
        />
      )}

      {cmd && (

        <WorkSheetDialog
          open={workSheetOpen}
          onOpenChange={setWorkSheetOpen}
          commandeId={cmd.id ?? id}
          numeroCommande={cmd.numero_commande ?? null}
          clientName={cmd.clients?.nom_complet ?? null}
          dateNaissance={cmd.clients?.date_naissance ?? null}
          telephone={cmd.clients?.telephone ?? null}
          prescriptionType={cmd.prescriptions?.type ?? null}
          type={cmd.type ?? null}
          lentilleType={(cmd as any).lentille_type ?? null}

          od={{
            sphere: cmd.od_sphere,
            cylinder: cmd.od_cylinder,
            axe: cmd.od_axe,
            addition: cmd.od_addition,
          }}
          og={{
            sphere: cmd.og_sphere,
            cylinder: cmd.og_cylinder,
            axe: cmd.og_axe,
            addition: cmd.og_addition,
          }}
          eyesOrdered={cmd.eyes_ordered ?? null}
          typeVerres={cmd.type_verres ?? null}
          modeleLentilles={cmd.lentilles ?? null}
          notes={cmd.notes ?? null}
          montureSource={cmd.monture_source ?? null}
          montureMarque={cmd.monture_marque ?? null}
          montureClientProvided={cmd.monture_client_provided ?? null}
          progressive={cmd.progressive ?? null}
          clientEpOd={(cmd.clients as any)?.ep_od ?? null}
          clientEpOg={(cmd.clients as any)?.ep_og ?? null}
          total={Number(cmd.montant ?? 0)}
          avance={Number(cmd.avance ?? 0) + sumVersements}
          reste={resteAffiche}
          totalModified={totalModified}
          avanceModified={avanceModified}
          verreCommandeLe={
            history.find(
              (h: any) => h.new_status === "verre_commande",
            )?.changed_at ?? null
          }
          verreCommandePar={(cmd as any).verre_commande_par ?? null}
          dateLivraison={cmd.date_livraison ?? null}
          createdByName={cmd.created_by_personnel?.name ?? null}
          monthlyPosition={(cmd as any).monthly_position ?? null}
          createdAt={cmd.created_at ?? null}
          deleted={Boolean(cmd.deleted_at)}
          status={cmd.status ?? null}
          duplicated={Boolean((cmd as any).based_on_id || (cmd as any).based_on)}
          urgent={Boolean((cmd as any).urgent)}
          onPrint={() => {
            setWorkSheetOpen(false);
            setDirectPrintId(cmd.id);
          }}
        />
      )}
      <PrintWorkSheetDirect
        commandeId={directPrintId}
        onClose={() => setDirectPrintId(null)}
      />
      {verreJustifGallery && (
        <AnnexesLightbox
          items={verreJustifGallery.items}
          index={verreJustifGallery.index}
          onClose={() => setVerreJustifGallery(null)}
          onIndexChange={(i) => setVerreJustifGallery((g) => (g ? { ...g, index: i } : g))}
        />
      )}
    </DashboardShell>

  );
}

function Info({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm">{value}</p>
    </div>
  );
}

function ProminentInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-base font-medium text-foreground">{value}</p>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-semibold" : ""}>{value}</span>
    </div>
  );
}

function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR");
}
function fmtMoney(n: number | null | undefined) {
  return `${Number(n ?? 0).toFixed(2)}`;
}
function fmtNum(n: number | null | undefined) {
  return n == null ? "—" : String(n);
}
function fmtOptic(n: number | null | undefined) {
  if (n == null) return "—";
  const num = Number(n);
  if (num === 0) return "Plan";
  const txt = num.toFixed(2);
  return num > 0 ? `+${txt}` : txt;
}
function fmtSigned(n: number) {
  const txt = n.toFixed(2);
  return n > 0 ? `+${txt}` : txt;
}
const formatCorrection = formatCorrectionDisplay;

function CallClientLink({
  name,
  phone,
  whatsapp,
  type,
  disabled,
  onCall,
  kind = "pickup",
}: {
  name: string | null;
  phone: string | null;
  whatsapp?: string | null;
  type?: string | null;
  disabled?: boolean;
  onCall: () => void;
  kind?: WhatsappMessageKind;
}) {
  const { role } = useAuth();
  const displayName = name?.trim() || "Client";
  // Agent montage: pas d'accès aux liens de contact (tel / WhatsApp)
  if (role === "agent_montage") return null;
  if (!phone) {
    return (
      <p className="mt-1 text-xs text-muted-foreground italic">
        {displayName} — Aucun numéro enregistré pour ce client
      </p>
    );
  }
  const href = telHref(phone);
  const waNumber = pickupWhatsappNumber(phone, whatsapp ?? null);
  const [waOpen, setWaOpen] = useState(false);
  const [waCopyOpen, setWaCopyOpen] = useState(false);

  return (
    <div className="mt-1 flex min-w-0 flex-col items-start gap-2 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
      <a
        href={href}
        onClick={() => {
          if (!disabled) onCall();
        }}
        className="inline-flex min-w-0 max-w-full items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
        aria-disabled={disabled}
      >
        <Phone className="h-3 w-3 shrink-0" />
        <span className="break-words">Appeler {displayName} — {formatPhoneIntl(phone)}</span>
      </a>
      {waNumber && (
        <button
          type="button"
          onClick={() => setWaOpen(true)}
          className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300 underline-offset-2 hover:underline"
        >
          <MessageCircle className="h-3 w-3" />
          Envoyer sur WhatsApp
        </button>
      )}
      {waNumber && (
        <button
          type="button"
          onClick={() => setWaCopyOpen(true)}
          className="inline-flex items-center gap-1 font-medium text-muted-foreground underline-offset-2 hover:underline"
          title="Copier le message"
        >
          <Copy className="h-3 w-3" />
          Copier
        </button>
      )}
      <PickupWhatsappDialog
        open={waOpen}
        onOpenChange={setWaOpen}
        clientName={name}
        telephone={phone}
        whatsapp={whatsapp ?? null}
        type={type ?? null}
        kind={kind}
      />
      <PickupWhatsappDialog
        open={waCopyOpen}
        onOpenChange={setWaCopyOpen}
        clientName={name}
        telephone={phone}
        whatsapp={whatsapp ?? null}
        type={type ?? null}
        kind={kind}
        mode="copy"
      />
    </div>
  );
}


function CarteSection({ cmd }: { cmd: any }) {
  const { role } = useAuth();
  const { enabled } = useCarteAddon("gestion_carte");
  const navigate = useNavigate();
  const existingQ = useQuery({
    queryKey: ["carte", cmd?.id],
    queryFn: () => (cmd?.id ? getCarteByCommande(cmd.id) : Promise.resolve(null)),
    enabled: !!cmd?.id && enabled && role !== "agent_montage",
  });
  if (role === "agent_montage") return null;
  if (!enabled || !cmd?.id) return null;
  if (cmd.status !== "livree") return null;
  const existing = existingQ.data;
  return (
    <Button
      size="sm"
      variant={existing ? "outline" : "default"}
      onClick={() => navigate({ to: "/dashboard/commandes/carte/$id", params: { id: cmd.id } })}
    >
      <CreditCard className="mr-1.5 h-3.5 w-3.5" />
      {existing ? "Carte d'authenticité" : "Générer carte d'authenticité"}
    </Button>
  );
}




function WhatsappAutoBadge({ commandeId }: { commandeId: string }) {
  const { enabled } = useAddon("whatsapp_finalise_auto");
  const fetchStatus = useServerFn(getFinaliseWhatsappStatus);
  const { data } = useQuery({
    queryKey: ["whatsapp-finalise-status", commandeId],
    queryFn: () => fetchStatus({ data: { commande_id: commandeId } }),
    enabled,
    staleTime: 30_000,
  });
  if (!enabled || !data) return null;
  const when = new Date(data.triggered_at).toLocaleString("fr-FR");
  if (data.status === "success") {
    return (
      <span className="text-xs font-medium text-emerald-600 sm:text-right">
        WhatsApp envoyé le {when}
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-destructive sm:text-right">
      Échec de l'envoi WhatsApp{data.message ? ` — ${data.message}` : ""}
    </span>
  );
}
