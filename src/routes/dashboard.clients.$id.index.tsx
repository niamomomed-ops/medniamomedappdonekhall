import { PrintLabel } from "@/components/PrintLabel";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Pencil,
  Plus,
  ShoppingCart,
  Phone,
  Cake,
  MapPin,
  Mail,
  Wallet,
  RefreshCw,
  ClipboardCopy,
  Check,
  ChevronRight,
  FileText,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { buildCorrectionClipboard } from "@/lib/correction-format";
import { printCorrection } from "@/lib/print-correction";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { deleteClient } from "@/lib/clients.functions";
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS } from "@/lib/commande-labels";
import { formatPhoneDisplay, telHref, isValidPhone, digitsOnly } from "@/lib/phone";
import type { CommandeStatus } from "@/lib/commandes.functions";
import {
  getClient,
  listPrescriptions,
  deletePrescription,
  listCommandesForClient,
} from "@/lib/prescriptions.functions";
import { getClientDebt, type ClientDebtDetail } from "@/lib/dettes.functions";
import { getCurrentMonthlyCount, getOrderCountsByPrescription, deleteCommande } from "@/lib/commandes.functions";
import { DeleteCommandeDialog } from "@/components/DeleteCommandeDialog";
import { listDemandesMutuellesForClient } from "@/lib/mutuelles.functions";
import { countMutuelleJustificatifsByDemandes } from "@/lib/mutuelle-justificatifs.functions";
import { MutuelleJustifsLightboxButton } from "@/components/MutuelleJustifsBlock";
import { MutuelleLivraisonToggle } from "@/components/MutuelleLivraisonToggle";
import { MutuellePrintAuto } from "@/components/MutuellePrintAuto";

import { Printer } from "lucide-react";
import {
  DetteVersementDialog,
  type DetteTarget,
} from "@/components/DetteVersementDialog";
import { CorrectionAnnexesList } from "@/components/CorrectionAnnexesList";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { isBirthdayToday } from "@/lib/birthday";
import { FeliciterButton } from "@/components/FeliciterButton";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InscrireCampagneButton } from "@/components/campagnes/InscrireCampagneButton";
import { Trash2 } from "lucide-react";
import { useFrozen } from "@/hooks/useFrozen";
import { useAddon } from "@/hooks/useAddon";
import { CreatedByChip } from "@/components/CreatedByChip";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";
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
import { Checkbox } from "@/components/ui/checkbox";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { useEntreprise } from "@/hooks/useEntreprise";
import { listCommandesGroup } from "@/lib/commandes-group.functions";
import { PurgeCommandeButton } from "@/components/PurgeCommandeButton";




export const Route = createFileRoute("/dashboard/clients/$id/")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente", "agent_montage"]}>
      <ClientDetailPage />
    </RoleGuard>
  ),
});

type Client = {
  id: string;
  nom_complet: string;
  civilite?: string | null;
  nom?: string | null;
  prenom?: string | null;
  date_naissance: string;
  email: string;
  telephone: string;
  adresse: string;
  created_at: string;
  cin?: string | null;
  mutuelle?: string | null;
  mutuelle_autre?: string | null;
  campagne_id?: string | null;
  whatsapp?: string | null;
  ep_od?: number | null;
  ep_og?: number | null;
  created_by?: string | null;
  created_by_name?: string | null;
};

type Prescription = {
  id: string;
  client_id: string;
  type: "interne" | "externe";
  date_prescription: string;
  od_sphere: number;
  od_cylinder: number;
  od_axe: number;
  od_addition: number;
  og_sphere: number;
  og_cylinder: number;
  og_axe: number;
  og_addition: number;
  correction_par?: string | null;
  note?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  is_owner?: boolean;
};

type Commande = {
  id: string;
  numero_commande: string | null;
  monthly_position: number | null;
  status: string;
  type: string | null;
  type_verres: string | null;
  montant: number | null;
  avance: number | null;
  reste: number | null;
  created_at: string;
  date_commande?: string | null;
  verre_commande_par?: string | null;
  verre_commande_at?: string | null;
  prescription_id: string | null;
  created_by?: string | null;
  is_owner?: boolean;
  prescriptions: { date_prescription: string; type: string } | null;
};


type MutuelleDemande = {
  id: string;
  numero_demande: string;
  organisme: string | null;
  source_correction: "interne" | "externe" | "mixte";
  statut: "en_attente" | "remplie" | "livree";
  created_at: string;
  remplie_at: string | null;
  livree: boolean | null;
  livree_at: string | null;
  prix_monture?: number | null;
  prix_verre?: number | null;
  total_remboursement?: number | null;
  demande_mutuelle_commandes?: Array<{
    commande_id: string;
    commandes?: { montant: number; numero_commande?: string | null; type?: string; monture_source?: string | null } | null;
  }>;
};

function ClientDetailPage() {
  const { id } = Route.useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const t = useT();

  const fetchClient = useServerFn(getClient);
  const fetchPrescriptions = useServerFn(listPrescriptions);
  const fetchCommandes = useServerFn(listCommandesForClient);
  const doDeleteClient = useServerFn(deleteClient);
  const doDeletePrescription = useServerFn(deletePrescription);

  const frozen = useFrozen();
  const canWrite = (role === "admin" || role === "agent_vente") && !frozen;
  const isAdmin = role === "admin";

  const { data: client, isLoading: loadingClient } = useQuery({
    queryKey: ["client", id],
    queryFn: () => fetchClient({ data: { id } }),
  });

  const { data: prescriptions } = useQuery({
    queryKey: ["prescriptions", id],
    queryFn: () => fetchPrescriptions({ data: { client_id: id } }),
  });

  const { data: commandes } = useQuery({
    queryKey: ["commandes", id],
    queryFn: () => fetchCommandes({ data: { client_id: id } }),
  });

  const fetchDebt = useServerFn(getClientDebt);
  const { data: debtData } = useQuery({
    queryKey: ["client-debt", id],
    queryFn: () => fetchDebt({ data: { client_id: id } }),
  });

  const fetchMonthlyCount = useServerFn(getCurrentMonthlyCount);
  const { data: monthlyCount } = useQuery({
    queryKey: ["commandes-monthly-count"],
    queryFn: () => fetchMonthlyCount(),
  });

  const fetchOrderCountsByPresc = useServerFn(getOrderCountsByPrescription);
  const { data: orderCountsByPresc } = useQuery({
    queryKey: ["order-counts-by-presc", id],
    queryFn: () => fetchOrderCountsByPresc({ data: { client_id: id } }),
  });

  const fetchDemandesMutuelles = useServerFn(listDemandesMutuellesForClient);
  const { data: demandesMutuelles } = useQuery({
    queryKey: ["mutuelles-client", id],
    queryFn: () => fetchDemandesMutuelles({ data: { client_id: id } }),
  });

  const fetchJustifsCounts = useServerFn(countMutuelleJustificatifsByDemandes);
  const mutuelleIds = ((demandesMutuelles as MutuelleDemande[] | undefined) ?? []).map((d) => d.id);
  const { data: justifsCountsRaw } = useQuery({
    queryKey: ["mutuelles-client-justifs-counts", id, mutuelleIds.join(",")],
    queryFn: () => fetchJustifsCounts({ data: { demande_ids: mutuelleIds } }),
    enabled: mutuelleIds.length > 0,
  });
  const justifsCountsMap = (justifsCountsRaw as Record<string, number> | undefined) ?? {};

  const [payingDette, setPayingDette] = useState<DetteTarget | null>(null);
  const [printMutuelle, setPrintMutuelle] = useState<MutuelleDemande | null>(null);
  const [confirmDelClient, setConfirmDelClient] = useState(false);

  const doDeleteCommande = useServerFn(deleteCommande);
  const [deleteCmdTarget, setDeleteCmdTarget] = useState<any | null>(null);
  const deleteCommandeMut = useMutation({
    mutationFn: (reason: string) =>
      doDeleteCommande({ data: { id: deleteCmdTarget!.id, reason } }),
    onSuccess: () => {
      toast.success("Commande supprimée");
      setDeleteCmdTarget(null);
      qc.invalidateQueries({ queryKey: ["commandes", id] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteClientMut = useMutation({
    mutationFn: () => doDeleteClient({ data: { id } }),
    onSuccess: () => {
      toast.success("Client supprimé");
      qc.invalidateQueries({ queryKey: ["clients"] });
      navigate({ to: "/dashboard/clients" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { user } = useAuth();

  const deletePrescMut = useMutation({
    mutationFn: (presId: string) =>
      doDeletePrescription({ data: { id: presId } }),
    onSuccess: () => {
      toast.success("Correction supprimée");
      qc.invalidateQueries({ queryKey: ["prescriptions", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // (Commande creation now lives in /dashboard/commandes/new)

  const backTo = role ? ROLE_HOME[role] : "/dashboard/admin";
  const guardRole =
    role === "agent_vente"
      ? "agent_vente"
      : role === "agent_montage"
      ? "agent_montage"
      : "admin";

  const c = client as Client | undefined;
  const list = (prescriptions as Prescription[] | undefined) ?? [];
  const {
    page: corrPage,
    setPage: setCorrPage,
    visible: corrVisible,
    total: corrTotal,
  } = usePagination(list, [list.length], { pageSize: 5, syncUrl: false });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace("#", "");
    if (!hash.startsWith("prescription-") || list.length === 0) return;
    const presId = hash.slice("prescription-".length);
    const idx = list.findIndex((p) => p.id === presId);
    if (idx < 0) return;
    const targetPage = Math.floor(idx / 5) + 1;
    setCorrPage(targetPage);
    const t = setTimeout(() => {
      document
        .getElementById(hash)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  const commandesList = (commandes as Commande[] | undefined) ?? [];
  const debt = debtData as ClientDebtDetail | undefined;
  const dette = debt?.dette ?? 0;

  // Reçu groupé — mode sélection multi-commandes
  const { enabled: recuGroupeEnabled } = useAddon("recu_groupe");
  const [groupMode, setGroupMode] = useState(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [groupReceiptOpen, setGroupReceiptOpen] = useState(false);
  const [groupReceiptIds, setGroupReceiptIds] = useState<string[]>([]);
  const { entreprise } = useEntreprise();
  const fetchGroup = useServerFn(listCommandesGroup);
  const { data: groupData, isLoading: groupLoading } = useQuery({
    queryKey: ["commandes-group", groupReceiptIds],
    queryFn: () => fetchGroup({ data: { ids: groupReceiptIds } }),
    enabled: groupReceiptOpen && groupReceiptIds.length >= 2,
  });
  const groupQrValue = useMemo(() => {
    if (typeof window === "undefined" || groupReceiptIds.length === 0) return null;
    return `${window.location.origin}/dashboard/commandes/group?ids=${groupReceiptIds.join(",")}`;
  }, [groupReceiptIds]);
  const toggleGroupId = (cmdId: string) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(cmdId)) next.delete(cmdId);
      else next.add(cmdId);
      return next;
    });
  };
  const openGroupReceipt = () => {
    if (selectedGroupIds.size < 2) return;
    setGroupReceiptIds(Array.from(selectedGroupIds));
    setGroupReceiptOpen(true);
  };

  const [activeTab, setActiveTab] = useState<string>("corrections");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace("#", "");
    const params = new URLSearchParams(window.location.search);
    if (hash === "commandes") setActiveTab("commandes");
    if (params.get("group") === "1" && recuGroupeEnabled) {
      setActiveTab("commandes");
      setGroupMode(true);
    }
    const gr = params.get("group_receipt");
    if (gr) {
      const ids = gr.split(",").filter(Boolean);
      if (ids.length >= 2) {
        setActiveTab("commandes");
        setGroupMode(true);
        setSelectedGroupIds(new Set(ids));
        setGroupReceiptIds(ids);
        setGroupReceiptOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recuGroupeEnabled]);





  return (
    <DashboardShell
      role={guardRole}
      title={t("fiche.title")}
      subtitle={t("fiche.infos")}
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback="/dashboard/clients" />
      </div>

      {loadingClient || !c ? (
        <div className="text-muted-foreground">…</div>
      ) : (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Left panel */}
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="break-words text-xl font-semibold leading-tight sm:text-2xl">
                    {c.nom_complet}
                  </h2>
                  {c.campagne_id && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/campagnes/$id",
                          params: { id: c.campagne_id as string },
                        })
                      }
                      className="inline-flex items-center rounded-full bg-cyan-600 px-2 py-0.5 text-[10px] font-medium text-white hover:opacity-85"
                    >
                      Campagne
                    </button>
                  )}
                </div>
                <div className="mt-2">
                  <InscrireCampagneButton clientId={c.id} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Client depuis{" "}
                  {new Date(c.created_at).toLocaleDateString("fr-FR")}
                </p>
                {c.created_by_name && (
                  <div className="mt-1.5">
                    <CreatedByChip name={c.created_by_name} prefix="Créé par" />
                  </div>
                )}
              </div>

              <div className="space-y-3 text-base font-bold">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Phone className="h-5 w-5 shrink-0 text-muted-foreground" />
                  {(() => {
                    const mainTel = c.telephone || c.whatsapp || "";
                    const telOk = digitsOnly(mainTel).length >= 7;
                    const waTarget =
                      c.whatsapp && isValidPhone(c.whatsapp)
                        ? c.whatsapp
                        : c.telephone && isValidPhone(c.telephone)
                          ? c.telephone
                          : "";
                    return (
                      <>
                        {telOk ? (
                          <a
                            href={telHref(mainTel)}
                            className="break-all underline-offset-2 hover:underline"
                            title="Appeler"
                          >
                            {formatPhoneDisplay(mainTel) || "—"}
                          </a>
                        ) : (
                          <span className="break-all">
                            {formatPhoneDisplay(mainTel) || "—"}
                          </span>
                        )}
                        {c.whatsapp && c.whatsapp !== c.telephone && waTarget && (
                          <a
                            href={`https://wa.me/${digitsOnly(waTarget)}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Ouvrir la conversation WhatsApp"
                            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300"
                          >
                            WA {formatPhoneDisplay(c.whatsapp)}
                          </a>
                        )}
                        {c.whatsapp && c.whatsapp === (c.telephone || c.whatsapp) && waTarget && (
                          <a
                            href={`https://wa.me/${digitsOnly(waTarget)}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Ouvrir la conversation WhatsApp"
                            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300"
                          >
                            WhatsApp
                          </a>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <Mail className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <span className="break-all">{c.email}</span>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Cake className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <span>
                    {new Date(c.date_naissance).toLocaleDateString("fr-FR")}
                  </span>
                  {(() => {
                    const birth = new Date(c.date_naissance);
                    const today = new Date();
                    let age = today.getFullYear() - birth.getFullYear();
                    const m = today.getMonth() - birth.getMonth();
                    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
                    return (
                      <span className="text-sm text-muted-foreground">
                        · {age} ans
                      </span>
                    );
                  })()}
                  {role !== "agent_montage" && isBirthdayToday(c.date_naissance) && (
                    <FeliciterButton
                      clientId={c.id}
                      nomComplet={c.nom_complet}
                      telephone={c.telephone}
                      whatsapp={c.whatsapp ?? null}
                    />
                  )}
                </div>
                <div className="flex min-w-0 items-start gap-2">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 break-words">{c.adresse}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-muted-foreground">EP</span>
                  <span>
                    OD {c.ep_od != null ? c.ep_od : "—"} / OG {c.ep_og != null ? c.ep_og : "—"}
                  </span>
                </div>
                {c.cin && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-muted-foreground">CIN</span>
                    <span>{c.cin}</span>
                  </div>
                )}
                {c.mutuelle && (
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="text-sm font-semibold text-muted-foreground">Mutuelle</span>
                    <span className="min-w-0 break-words">
                      {c.mutuelle === "Autre"
                        ? c.mutuelle_autre || "Autre"
                        : c.mutuelle}
                    </span>
                  </div>
                )}
              </div>

              {canWrite && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    navigate({ to: "/dashboard/clients/$id/modifier", params: { id } })
                  }
                >
                  <Pencil className="mr-2 h-4 w-4" /> {t("fiche.modifier")}
                </Button>
              )}
              {canWrite &&
                (isAdmin || (!!user?.id && c.created_by === user.id)) && (() => {
                  const hasDeps =
                    commandesList.length > 0 ||
                    ((demandesMutuelles as MutuelleDemande[] | undefined)?.length ?? 0) > 0 ||
                    (debt?.versements.length ?? 0) > 0 ||
                    dette > 0;
                  if (hasDeps) return null;
                  return (
                    <Button
                      variant="destructive"
                      size="sm"
                      className="w-full"
                      disabled={deleteClientMut.isPending}
                      onClick={() => setConfirmDelClient(true)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> {t("fiche.supprimer")}
                    </Button>
                  );
                })()}
              <DeleteConfirmDialog
                open={confirmDelClient}
                onOpenChange={setConfirmDelClient}
                title="Supprimer ce client ?"
                description="Cette action est irréversible. Le client sera supprimé définitivement."
                onConfirm={async () => {
                  try {
                    await deleteClientMut.mutateAsync();
                    setConfirmDelClient(false);
                  } catch {
                    /* toast handled */
                  }
                }}
              />
            </CardContent>
          </Card>

          {/* Right panel */}
          <div className="min-w-0">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="grid h-auto w-full grid-cols-2 gap-1 overflow-x-auto sm:inline-flex sm:w-auto sm:grid-cols-none">
                <TabsTrigger value="corrections" className="min-w-0 px-2 text-xs sm:px-3 sm:text-sm">
                  {t("fiche.corrections")} ({list.length})
                </TabsTrigger>
                <TabsTrigger value="commandes" className="min-w-0 px-2 text-xs sm:px-3 sm:text-sm">
                  {t("fiche.commandes")} ({commandesList.length})
                </TabsTrigger>
                <TabsTrigger value="dettes" className="min-w-0 px-2 text-xs sm:px-3 sm:text-sm">
                  {t("fiche.dettes")}{dette > 0 ? ` (${dette.toFixed(2)})` : ""}
                </TabsTrigger>
                <TabsTrigger value="mutuelles" className="min-w-0 px-2 text-xs sm:px-3 sm:text-sm">
                  {t("fiche.mutuelles")} ({(demandesMutuelles as MutuelleDemande[] | undefined)?.length ?? 0})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="corrections" className="space-y-4">
                {canWrite && (
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/clients/$id/corrections/nouvelle",
                          params: { id },
                        })
                      }
                    >
                      <Plus className="mr-2 h-4 w-4" /> {t("fiche.nouvelle_correction")}
                    </Button>
                  </div>
                )}

                {list.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    {t("fiche.aucune_correction")}
                  </div>
                )}

                {corrVisible.map((p) => {
                  const localCount = commandesList.filter(
                    (cmd) => cmd.prescription_id === p.id,
                  ).length;
                  const globalCount = (orderCountsByPresc as Record<string, number> | undefined)?.[p.id] ?? 0;
                  const orderCount = Math.max(localCount, globalCount);
                  return (
                    <PrescriptionCard
                      key={p.id}
                      p={p}
                      canWrite={canWrite}
                      clientName={c?.nom_complet ?? null}
                      currentUserId={user?.id ?? null}
                      isAdmin={isAdmin}
                      onDelete={() => deletePrescMut.mutateAsync(p.id)}
                      onEdit={() =>
                        navigate({
                          to: "/dashboard/clients/$id/corrections/$prescriptionId/modifier",
                          params: { id, prescriptionId: p.id },
                        })
                      }
                      onCreateOrder={() =>
                        navigate({
                          to: "/dashboard/commandes/new",
                          search: { client_id: id, prescription_id: p.id },
                        })
                      }
                      creatingOrder={false}
                      monthlyCount={monthlyCount as any}
                      hasCommande={orderCount > 0}
                      orderCount={orderCount}
                    />
                  );
                })}

                <Pagination
                  currentPage={corrPage}
                  totalItems={corrTotal}
                  pageSize={5}
                  onPageChange={setCorrPage}
                />
              </TabsContent>

              <TabsContent value="commandes">
                <div className="space-y-3">
                  {recuGroupeEnabled && commandesList.length >= 2 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-2.5">
                      <div className="text-xs text-muted-foreground">
                        {groupMode
                          ? `${selectedGroupIds.size} commande(s) sélectionnée(s)`
                          : "Reçu groupé disponible"}
                      </div>
                      <div className="flex gap-2">
                        {groupMode && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setGroupMode(false);
                                setSelectedGroupIds(new Set());
                              }}
                            >
                              Annuler
                            </Button>
                            <Button
                              size="sm"
                              disabled={selectedGroupIds.size < 2}
                              onClick={openGroupReceipt}
                            >
                              <Printer className="mr-1.5 h-3.5 w-3.5" />
                              Générer reçu groupé
                            </Button>
                          </>
                        )}
                        {!groupMode && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setGroupMode(true)}
                          >
                            Sélectionner plusieurs
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  {commandesList.length === 0 && (
                    <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                      {t("fiche.aucune_commande")}
                    </div>
                  )}
                  {commandesList.map((cmd) => {
                    const status = cmd.status as CommandeStatus;
                    const isSelected = selectedGroupIds.has(cmd.id);
                    return (
                      <div
                        key={cmd.id}
                        className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                          groupMode && isSelected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card hover:bg-muted/30"
                        }`}
                        onClick={() => {
                          if (groupMode) {
                            toggleGroupId(cmd.id);
                          } else {
                            navigate({
                              to: "/dashboard/commandes/$id",
                              params: { id: cmd.id },
                            });
                          }
                        }}
                      >
                        {groupMode && (
                          <div
                            className="mb-2 flex items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleGroupId(cmd.id)}
                              id={`grp-${cmd.id}`}
                            />
                            <label
                              htmlFor={`grp-${cmd.id}`}
                              className="text-xs text-muted-foreground"
                            >
                              Inclure dans le reçu groupé
                            </label>
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-muted-foreground">
                                {cmd.numero_commande ?? "—"}
                              </span>
                              <MonthlyPositionChip
                                position={cmd.monthly_position ?? null}
                                createdAt={cmd.created_at}
                              />
                              <span
                                className={`inline-flex rounded-sm border px-2 py-0.5 text-[11px] font-medium ${STATUS_COLORS[status] ?? ""}`}
                              >
                                {STATUS_LABELS[status] ?? cmd.status}
                                {status === "verre_commande" &&
                                  (cmd as any).verre_commande_par && (
                                    <>
                                      {" "}
                                      par : {(cmd as any).verre_commande_par}
                                      {(cmd as any).verre_commande_at
                                        ? ` - le ${new Date(
                                            (cmd as any).verre_commande_at,
                                          ).toLocaleDateString("fr-FR")} à ${new Date(
                                            (cmd as any).verre_commande_at,
                                          ).toLocaleTimeString("fr-FR", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })}`
                                        : ""}
                                    </>
                                  )}
                              </span>
                              {cmd.is_owner === false && (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 bg-amber-500/10 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                                >
                                  Autre agent
                                </Badge>
                              )}

                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              {cmd.type && (
                                <span className="inline-flex items-center rounded bg-black px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                                  {TYPE_LABELS[cmd.type] ?? cmd.type}
                                </span>
                              )}
                              {cmd.type_verres && (
                                <span className="text-sm font-bold uppercase tracking-wide text-black dark:text-white">
                                  {cmd.type_verres}
                                </span>
                              )}
                              <span>
                                Créée le{" "}
                                {new Date(
                                  cmd.date_commande ?? cmd.created_at,
                                ).toLocaleDateString("fr-FR")}
                              </span>
                              {cmd.prescriptions && (
                                <span>
                                  Presc. {cmd.prescriptions.type} —{" "}
                                  {new Date(
                                    cmd.prescriptions.date_prescription,
                                  ).toLocaleDateString("fr-FR")}
                                  {(() => {
                                    const presc = list.find((p) => p.id === cmd.prescription_id);
                                    return presc?.correction_par ? ` (${presc.correction_par})` : "";
                                  })()}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              Total
                            </p>
                            <p className="tabular-nums font-semibold">
                              {cmd.montant != null
                                ? `${Number(cmd.montant).toLocaleString("fr-FR")} DH`
                                : "—"}
                            </p>
                          </div>
                        </div>

                        <div
                          className="mt-3 flex flex-wrap items-center justify-end gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {canWrite && role !== "admin" && cmd.status === "livree" && (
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
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              navigate({
                                to: "/dashboard/commandes/$id",
                                params: { id: cmd.id },
                              })
                            }
                          >
                            <ShoppingCart className="mr-1.5 h-3.5 w-3.5" /> Ouvrir
                          </Button>
                          {role === "admin" &&
                            !frozen &&
                            !(cmd as any).deleted_at &&
                            Number(cmd.montant ?? 0) <= 0.005 &&
                            Number((cmd as any).avance ?? 0) <= 0.005 &&
                            cmd.status !== "livree" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Supprimer la commande"
                                className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                                onClick={() => setDeleteCmdTarget(cmd)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          {Boolean((cmd as any).deleted_at) && (
                            <PurgeCommandeButton
                              commandeId={cmd.id}
                              numero={cmd.numero_commande}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </TabsContent>


              <TabsContent value="dettes" className="space-y-4">
                {dette > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-center">
                      <p className="text-xs uppercase tracking-wider text-red-700 dark:text-red-300">
                        Reste à payer
                      </p>
                      <p
                        className="mt-1 font-bold tabular-nums text-red-600 dark:text-red-400"
                        style={{ fontSize: "1.5rem", fontWeight: 700 }}
                      >
                        {dette.toFixed(2)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
                      <p className="text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Total versé
                      </p>
                      <p
                        className="mt-1 tabular-nums text-emerald-600 dark:text-emerald-400"
                        style={{ fontSize: "1.25rem", fontWeight: 600 }}
                      >
                        {(debt?.total_versements ?? 0).toFixed(2)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-4 text-center">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        Reste initial
                      </p>
                      <p
                        className="mt-1 tabular-nums text-muted-foreground"
                        style={{ fontSize: "1.25rem", fontWeight: 600 }}
                      >
                        {(debt?.total_restes_livrees ?? 0).toFixed(2)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    Ce client n'a aucune dette.
                  </div>
                )}

                {canWrite && dette > 0 && (
                  <Button
                    onClick={() =>
                      setPayingDette({
                        client_id: id,
                        client_nom: c?.nom_complet ?? "",
                        dette,
                      })
                    }
                  >
                    <Wallet className="mr-1.5 h-3.5 w-3.5" />
                    Enregistrer un remboursement
                  </Button>
                )}

                {(debt?.commandes_livrees.length ?? 0) > 0 && (
                  <Card>
                    <CardContent className="space-y-2 p-5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Commandes livrées avec reste à payer
                      </p>

                      {/* Mobile cards */}
                      <div className="md:hidden grid gap-3">
                        {debt?.commandes_livrees.map((cmd) => (
                          <Card
                            key={cmd.id}
                            className="cursor-pointer hover:bg-muted/40"
                            onClick={() =>
                              navigate({
                                to: "/dashboard/commandes/$id",
                                params: { id: cmd.id },
                              })
                            }
                          >
                            <CardContent className="p-4 space-y-3">
                              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                                <div className="min-w-0">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    N° commande
                                  </p>
                                  <p className="font-mono text-sm">
                                    {cmd.numero_commande ?? "—"}
                                  </p>
                                </div>
                                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-sm">
                                <div className="rounded-md bg-muted/40 p-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Livrée le
                                  </p>
                                  <p className="tabular-nums">
                                    {new Date(cmd.created_at).toLocaleDateString("fr-FR")}
                                  </p>
                                </div>
                                <div className="rounded-md bg-muted/40 p-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Montant
                                  </p>
                                  <p className="tabular-nums">{cmd.montant.toFixed(2)}</p>
                                </div>
                                <div className="rounded-md bg-muted/40 p-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Avance
                                  </p>
                                  <p className="tabular-nums">{cmd.avance.toFixed(2)}</p>
                                </div>
                                <div className="rounded-md bg-muted/40 p-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Reste initial
                                  </p>
                                  <p className="font-semibold tabular-nums">
                                    {cmd.reste.toFixed(2)}
                                  </p>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>

                      {/* Desktop table */}
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-border bg-card">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>N° commande</TableHead>
                              <TableHead>Livrée le</TableHead>
                              <TableHead className="text-right">Montant</TableHead>
                              <TableHead className="text-right">Avance</TableHead>
                              <TableHead className="text-right">Reste initial</TableHead>
                              <TableHead className="w-10" />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {debt?.commandes_livrees.map((cmd) => (
                              <TableRow
                                key={cmd.id}
                                className="cursor-pointer hover:bg-muted/40"
                                onClick={() =>
                                  navigate({
                                    to: "/dashboard/commandes/$id",
                                    params: { id: cmd.id },
                                  })
                                }
                              >
                                <TableCell className="font-mono text-xs">
                                  {cmd.numero_commande ?? "—"}
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                  {new Date(cmd.created_at).toLocaleDateString("fr-FR")}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {cmd.montant.toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {cmd.avance.toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right font-semibold tabular-nums">
                                  {cmd.reste.toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right">
                                  <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {(debt?.versements.length ?? 0) > 0 && (
                  <Card>
                    <CardContent className="space-y-2 p-5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Historique des remboursements ({debt?.versements.length})
                      </p>
                      <div className="divide-y divide-border">
                        {debt?.versements.map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                          >
                            <div className="flex flex-col">
                              <span className="text-xs text-muted-foreground">
                                {new Date(v.created_at).toLocaleString("fr-FR")}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                Agent : {v.created_by_name ?? "—"}
                              </span>
                              {v.note && (
                                <span className="text-xs italic text-muted-foreground">
                                  {v.note}
                                </span>
                              )}
                            </div>
                            <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                              +{v.amount.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              <TabsContent value="mutuelles" className="space-y-4">
                {canWrite && (
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/mutuelles/new",
                          search: { client_id: id },
                        })
                      }
                    >
                      <Plus className="mr-2 h-4 w-4" /> Demande Mutuelle
                    </Button>
                  </div>
                )}
                {(() => {
                  const dm = (demandesMutuelles as MutuelleDemande[] | undefined) ?? [];
                  if (dm.length === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                        Aucune demande mutuelle.
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      <div className="grid gap-3 md:hidden">
                        {dm.map((d) => {
                          const nbCmds = d.demande_mutuelle_commandes?.length ?? 0;
                          const total = (d.demande_mutuelle_commandes ?? []).reduce(
                            (sum, c) => sum + (c.commandes?.montant ?? 0),
                            0,
                          );
                          const remboursement = d.total_remboursement != null
                            ? Number(d.total_remboursement).toFixed(2)
                            : d.prix_monture != null || d.prix_verre != null
                              ? (Number(d.prix_monture ?? 0) + Number(d.prix_verre ?? 0)).toFixed(2)
                              : "—";
                          return (
                            <Card key={d.id}>
                              <CardContent className="space-y-3 p-4">
                                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                                  <div className="min-w-0">
                                    <p className="truncate font-mono text-xs text-muted-foreground">
                                      {d.numero_demande}
                                    </p>
                                    <h3 className="mt-1 break-words text-base font-semibold">
                                      {d.organisme ?? "—"}
                                    </h3>
                                  </div>
                                  {d.statut === "remplie" ? (
                                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25">
                                      Remplie
                                    </Badge>
                                  ) : d.statut === "livree" ? (
                                    <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-500/25">
                                      Livrée
                                    </Badge>
                                  ) : (
                                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25">
                                      En attente
                                    </Badge>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-sm">
                                  <div className="rounded-lg border border-border p-2">
                                    <p className="text-xs text-muted-foreground">Commandes</p>
                                    <p className="font-semibold tabular-nums">{nbCmds}</p>
                                  </div>
                                  <div className="rounded-lg border border-border p-2">
                                    <p className="text-xs text-muted-foreground">Source</p>
                                    <Badge variant="outline" className="mt-1 text-xs capitalize">
                                      {d.source_correction}
                                    </Badge>
                                  </div>
                                  <div className="rounded-lg border border-border p-2">
                                    <p className="text-xs text-muted-foreground">Total</p>
                                    <p className="font-semibold tabular-nums">{total.toFixed(2)}</p>
                                  </div>
                                  <div className="rounded-lg border border-border p-2">
                                    <p className="text-xs text-muted-foreground">Remb.</p>
                                    <p className="font-semibold tabular-nums">{remboursement}</p>
                                  </div>
                                </div>

                                <div className="rounded-lg border border-border p-2">
                                  <p className="mb-2 text-xs text-muted-foreground">Livraison</p>
                                  <MutuelleLivraisonToggle
                                    id={d.id}
                                    livree={!!d.livree}
                                    canEdit={canWrite}
                                    statut={d.statut}
                                  />
                                </div>

                                <div className="grid gap-2">
                                  {(justifsCountsMap[d.id] ?? 0) > 0 && (
                                    <MutuelleJustifsLightboxButton
                                      demandeId={d.id}
                                      count={justifsCountsMap[d.id] ?? 0}
                                    />
                                  )}
                                  <div className="grid grid-cols-2 gap-2">
                                    <Button size="sm" variant="outline" onClick={() => setPrintMutuelle(d)}>
                                      <Printer className="mr-1.5 h-3.5 w-3.5" /> <PrintLabel />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        navigate({
                                          to: "/dashboard/mutuelles/$id",
                                          params: { id: d.id },
                                        })
                                      }
                                    >
                                      <FileText className="mr-1.5 h-3.5 w-3.5" /> Ouvrir
                                    </Button>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          );
                        })}
                      </div>

                      <div className="hidden rounded-xl border border-border bg-card md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>N° demande</TableHead>
                              <TableHead>Organisme</TableHead>
                              <TableHead>Source</TableHead>
                              <TableHead>Nb commandes</TableHead>
                              <TableHead className="text-right">Total</TableHead>
                              <TableHead className="text-right">Remb.</TableHead>
                              <TableHead>Statut</TableHead>
                              <TableHead>Livraison</TableHead>
                              <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {dm.map((d) => {
                              const nbCmds = d.demande_mutuelle_commandes?.length ?? 0;
                              const total = (d.demande_mutuelle_commandes ?? []).reduce(
                                (sum, c) => sum + (c.commandes?.montant ?? 0),
                                0,
                              );
                              return (
                                <TableRow key={d.id}>
                                  <TableCell className="font-mono text-xs">{d.numero_demande}</TableCell>
                                  <TableCell className="text-sm">{d.organisme ?? "—"}</TableCell>
                                  <TableCell>
                                    <Badge variant="outline" className="text-xs capitalize">
                                      {d.source_correction}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-sm">{nbCmds}</TableCell>
                                  <TableCell className="text-right tabular-nums text-sm">
                                    {total.toFixed(2)}
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums text-sm">
                                    {d.total_remboursement != null
                                      ? Number(d.total_remboursement).toFixed(2)
                                      : d.prix_monture != null || d.prix_verre != null
                                        ? (Number(d.prix_monture ?? 0) + Number(d.prix_verre ?? 0)).toFixed(2)
                                        : "—"}
                                  </TableCell>
                                  <TableCell>
                                    {d.statut === "remplie" ? (
                                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25">
                                        Remplie
                                      </Badge>
                                    ) : d.statut === "livree" ? (
                                      <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-500/25">
                                        Livrée
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25">
                                        En attente
                                      </Badge>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <MutuelleLivraisonToggle
                                      id={d.id}
                                      livree={!!d.livree}
                                      canEdit={canWrite}
                                      statut={d.statut}
                                    />
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <div className="flex items-center justify-end gap-2">
                                      {(justifsCountsMap[d.id] ?? 0) > 0 && (
                                        <MutuelleJustifsLightboxButton
                                          demandeId={d.id}
                                          count={justifsCountsMap[d.id] ?? 0}
                                        />
                                      )}
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setPrintMutuelle(d)}
                                      >
                                        <Printer className="mr-1.5 h-3.5 w-3.5" /> <PrintLabel />
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          navigate({
                                            to: "/dashboard/mutuelles/$id",
                                            params: { id: d.id },
                                          })
                                        }
                                      >
                                        <FileText className="mr-1.5 h-3.5 w-3.5" /> Ouvrir
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  );
                })()}
              </TabsContent>
            </Tabs>
          </div>
        </div>
      )}

      <DetteVersementDialog
        dette={payingDette}
        onOpenChange={(o) => !o && setPayingDette(null)}
      />

      <DeleteCommandeDialog
        open={Boolean(deleteCmdTarget)}
        onOpenChange={(o) => !o && setDeleteCmdTarget(null)}
        numeroCommande={deleteCmdTarget?.numero_commande ?? null}
        avance={Number(deleteCmdTarget?.avance ?? 0)}
        sameCaisse={false}
        isPending={deleteCommandeMut.isPending}
        onConfirm={(reason) => deleteCommandeMut.mutate(reason)}
      />
      <MutuellePrintAuto
        open={!!printMutuelle}
        onOpenChange={(o) => { if (!o) setPrintMutuelle(null); }}
        numeroDemande={printMutuelle?.numero_demande ?? ""}
        demandeId={printMutuelle?.id}
        clientOrigineNom={c?.nom_complet ?? null}
        clientOrigineDateNaissance={c?.date_naissance ?? null}
        beneficiaireNom={(printMutuelle as any)?.beneficiaire_nom ?? null}
        beneficiaireDateNaissance={(printMutuelle as any)?.beneficiaire_date_naissance ?? null}
        beneficiaireOrganisme={(printMutuelle as any)?.beneficiaire_organisme ?? null}
        clientTelephone={c?.telephone ?? null}
        organisme={printMutuelle?.organisme ?? null}
        source={(printMutuelle?.source_correction ?? "interne") as "interne" | "externe" | "mixte"}
        statut={(printMutuelle?.statut ?? "en_attente") as "en_attente" | "remplie" | "livree"}
        createdAt={printMutuelle?.created_at ?? new Date().toISOString()}
        createdByName={(printMutuelle as any)?.created_by_name ?? null}
        dette={dette}
        commandes={(printMutuelle?.demande_mutuelle_commandes ?? []).map((l) => ({
          numero_commande: l.commandes?.numero_commande ?? null,
          type: l.commandes?.type ?? "",
          monture_source: l.commandes?.monture_source ?? null,
          montant: Number(l.commandes?.montant ?? 0),
        }))}
        total={(printMutuelle?.demande_mutuelle_commandes ?? []).reduce(
          (a, l) => a + Number(l.commandes?.montant ?? 0),
          0,
        )}
      />

      {groupData && (
        <ReceiptDialog
          open={groupReceiptOpen}
          onOpenChange={(o) => {
            setGroupReceiptOpen(o);
            if (!o) setGroupReceiptIds([]);
          }}
          storeName={entreprise?.nom ?? null}
          numeroCommande={null}
          clientName={groupData.client.nom_complet}
          telephone={groupData.client.telephone}
          whatsapp={(groupData.client as { whatsapp?: string | null }).whatsapp ?? null}
          total={groupData.totals.montant}
          verse={groupData.totals.verse}
          reste={groupData.totals.reste}
          dateCreation={new Date().toISOString()}
          dateLivraison={
            groupData.items
              .map((it) => it.date_livraison)
              .filter((d): d is string => Boolean(d))
              .sort()
              .pop() ?? null
          }
          grouped={{
            items: groupData.items.map((it) => ({
              id: it.id,
              numero_commande: it.numero_commande,
              monthly_position: it.monthly_position,
              type: it.type,
              monture_source: it.monture_source,
              montant: it.montant,
              reste: it.reste,
              date_commande: it.date_commande ?? it.created_at,
              duplicated: Boolean((it as any).based_on_id),
            })),
            qrValue: groupQrValue,
          }}
          title="Reçu groupé"
        />
      )}
      {groupReceiptOpen && groupLoading && (
        <div className="sr-only">Chargement…</div>
      )}

    </DashboardShell>

  );
}

function PrescriptionCard({
  p,
  canWrite,
  onEdit,
  onCreateOrder,
  creatingOrder,
  clientName,
  currentUserId,
  isAdmin,
  onDelete,
  monthlyCount,
  hasCommande,
  orderCount = 0,
}: {
  p: Prescription;
  canWrite: boolean;
  onEdit: () => void;
  onCreateOrder: () => void;
  creatingOrder: boolean;
  clientName: string | null;
  currentUserId: string | null;
  isAdmin: boolean;
  onDelete: () => Promise<unknown>;
  monthlyCount?: { count: number; month: number; year: number } | null;
  hasCommande?: boolean;
  orderCount?: number;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmOrder, setConfirmOrder] = useState(false);
  const [ackChecked, setAckChecked] = useState(false);
  const t = useT();
  const isPresOwner =
    isAdmin || (!!currentUserId && p.created_by === currentUserId);
  const canEdit = canWrite && isPresOwner;
  const canDelete =
    canWrite &&
    !hasCommande &&
    isPresOwner;


  const handleCreateOrderClick = () => {
    if (orderCount > 0) {
      setAckChecked(false);
      setConfirmOrder(true);
    } else {
      onCreateOrder();
    }
  };
  const copyText = () => {
    const text = buildCorrectionClipboard({
      clientName: clientName ?? null,
      showOD: true,
      showOG: true,
      od: {
        sphere: p.od_sphere,
        cylinder: p.od_cylinder,
        axe: p.od_axe,
        addition: p.od_addition,
      },
      og: {
        sphere: p.og_sphere,
        cylinder: p.og_cylinder,
        axe: p.og_axe,
        addition: p.og_addition,
      },
    });
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => toast.error("Impossible de copier"),
    );
  };
  return (
    <Card id={`prescription-${p.id}`} className="scroll-mt-24">

      <CardContent className="space-y-4 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="font-semibold">
              Correction du{" "}
              {new Date(p.date_prescription).toLocaleDateString("fr-FR")}
            </h3>
            <p className="text-sm text-muted-foreground">
              Prescription {p.type === "interne" ? "interne" : "externe"}
              {p.type === "interne" && p.correction_par
                ? ` — par ${p.correction_par}`
                : ""}
            </p>
            {p.created_by_name && (
              <div className="mt-1.5">
                <CreatedByChip name={p.created_by_name} prefix="Créée par" />
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={copyText}>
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
            <Badge variant={p.type === "interne" ? "default" : "secondary"}>
              {p.type}
            </Badge>
            {orderCount > 0 && (
              <Badge
                variant="outline"
                className="border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
              >
                <ShoppingCart className="mr-1 h-3 w-3" />
                {orderCount} commande{orderCount > 1 ? "s" : ""}
              </Badge>
            )}
          </div>
        </div>


        <div className="grid grid-cols-2 gap-3 text-sm">
          <EyeBlock label="OD (œil droit)" eye="od" p={p} />
          <EyeBlock label="OG (œil gauche)" eye="og" p={p} />
        </div>

        {p.note && p.note.trim().length > 0 && (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Note
            </p>
            <p className="whitespace-pre-wrap text-foreground">{p.note}</p>
          </div>
        )}


        <CorrectionAnnexesList
          prescriptionId={p.id}
          canDelete={canEdit}
          mode="client"
        />

        {canWrite && (
          <div className="flex flex-wrap gap-2 pt-2">
            {canEdit && (
              <Button size="sm" variant="outline" onClick={onEdit}>
                <Pencil className="mr-2 h-3.5 w-3.5" /> {t("fiche.modifier")}
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              className="print:hidden"
              onClick={() =>
                printCorrection({
                  clientName: clientName ?? null,
                  showOD: true,
                  showOG: true,
                  od: {
                    sphere: p.od_sphere,
                    cylinder: p.od_cylinder,
                    axe: p.od_axe,
                    addition: p.od_addition,
                  },
                  og: {
                    sphere: p.og_sphere,
                    cylinder: p.og_cylinder,
                    axe: p.og_axe,
                    addition: p.og_addition,
                  },
                })
              }
            >
              <Printer className="mr-2 h-3.5 w-3.5" /> <PrintLabel /> correction
            </Button>
            {!isAdmin && (
              <Button size="sm" onClick={handleCreateOrderClick} disabled={creatingOrder}>
                <ShoppingCart className="mr-2 h-3.5 w-3.5" /> {t("fiche.nouvelle_commande")}
                {monthlyCount && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                    🔢 {monthlyCount.count}/{monthlyCount.month}
                  </span>
                )}
              </Button>
            )}
            {canDelete && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setConfirmDel(true)}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" /> {t("fiche.supprimer")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
      <DeleteConfirmDialog
        open={confirmDel}
        onOpenChange={setConfirmDel}
        title="Supprimer cette correction ?"
        description="Cette action est irréversible. La correction ne peut être supprimée que si elle n'est liée à aucune commande."
        onConfirm={async () => {
          try {
            await onDelete();
            setConfirmDel(false);
          } catch {
            // toast handled by mutation
          }
        }}
      />
      <AlertDialog open={confirmOrder} onOpenChange={setConfirmOrder}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("reminder.correction_ordered.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {orderCount > 1
                ? t("reminder.correction_ordered.desc_many").replace("{n}", String(orderCount))
                : t("reminder.correction_ordered.desc_one")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <Checkbox
              id={`ack-${p.id}`}
              checked={ackChecked}
              onCheckedChange={(v) => setAckChecked(v === true)}
            />
            <label
              htmlFor={`ack-${p.id}`}
              className="cursor-pointer text-sm leading-snug"
            >
              {t("reminder.correction_ordered.ack")}
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("btn.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!ackChecked}
              onClick={() => {
                setConfirmOrder(false);
                onCreateOrder();
              }}
            >
              {t("btn.continue")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function EyeBlock({
  label,
  eye,
  p,
}: {
  label: string;
  eye: "od" | "og";
  p: Prescription;
}) {
  const sph = p[`${eye}_sphere` as const];
  const cyl = p[`${eye}_cylinder` as const];
  const axe = p[`${eye}_axe` as const];
  const add = p[`${eye}_addition` as const];
  const fmtSigned = (v: number | null | undefined, decimals = 2): string => {
    if (v === null || v === undefined) return "—";
    const n = Number(v);
    if (Number.isNaN(n)) return "—";
    const s = decimals > 0 ? n.toFixed(decimals) : String(Math.round(n));
    return n > 0 ? `+${s}` : s;
  };
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3">
      <div className="mb-2 text-xs font-medium text-muted-foreground">
        {label}
      </div>
      <div className="grid grid-cols-2 gap-y-1 text-sm">
        <span className="text-muted-foreground">Sphère</span>
        <span className="text-right text-base font-bold tabular-nums">{fmtSigned(sph)}</span>
        <span className="text-muted-foreground">Cylindre</span>
        <span className="text-right text-base font-bold tabular-nums">{fmtSigned(cyl)}</span>
        <span className="text-muted-foreground">Axe</span>
        <span className="text-right text-base font-bold tabular-nums">{axe}°</span>
        <span className="text-muted-foreground">Addition</span>
        <span className="text-right text-base font-bold tabular-nums">{fmtSigned(add)}</span>
      </div>
    </div>
  );
}

