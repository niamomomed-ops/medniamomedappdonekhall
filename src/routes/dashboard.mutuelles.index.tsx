import { PrintLabel } from "@/components/PrintLabel";
import { useT } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { useListReset } from "@/lib/list-reset";
import { useFrozen as useFrozenLocal } from "@/hooks/useFrozen";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, CheckCircle2, FileText, Printer, RotateCcw, Trash2, Phone, MessageCircle, Receipt, Copy, AlertCircle } from "lucide-react";
import { isValidPhone } from "@/lib/phone";
import { RoleGuard } from "@/components/RoleGuard";
import { FactureMutuellePrintButton, buildFactureHtmlFor, printFacturesBulk } from "@/components/FactureMutuellePrintButton";
import { Checkbox } from "@/components/ui/checkbox";
import { getFactureByMutuelle, setFacturesDateVide } from "@/lib/factures-mutuelle.functions";
import { DashboardShell } from "@/components/DashboardShell";
import { ClientSearchAutocomplete } from "@/components/ClientSearchAutocomplete";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth, type AppRole } from "@/lib/auth";

import { MutuellePrintAuto } from "@/components/MutuellePrintAuto";
import { openBrowserPrint } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";
import { useEntreprise } from "@/hooks/useEntreprise";
import { MutuelleLivraisonToggle } from "@/components/MutuelleLivraisonToggle";
import { MarkRemplieDialog } from "@/components/MarkRemplieDialog";
import { PickupWhatsappDialog } from "@/components/PickupWhatsappDialog";
import { pickupTelHref, pickupWhatsappNumber } from "@/lib/whatsapp-pickup";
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
import { getClientDebt, type ClientDebtDetail } from "@/lib/dettes.functions";
import {
  listDemandesMutuelles,
  unmarkDemandeRemplie,
  deleteDemandeMutuelle,
  type DemandeMutuelleRow,
} from "@/lib/mutuelles.functions";
import { countMutuelleJustificatifsByDemandes } from "@/lib/mutuelle-justificatifs.functions";
import { MutuelleJustifsLightboxButton } from "@/components/MutuelleJustifsBlock";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { useAgentFilter } from "@/hooks/useAgentFilter";
import { AgentFilterBadge } from "@/components/AgentFilterBadge";
import { useAddon } from "@/hooks/useAddon";
import { listFactureCountsByDate } from "@/lib/factures-mutuelle.functions";
import { DeliveryCalendar } from "@/components/DeliveryCalendar";


export const Route = createFileRoute("/dashboard/mutuelles/")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <MutuellesListPage />
    </RoleGuard>
  ),
});

const fmt = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const SOURCE_LABEL: Record<string, string> = {
  interne: "Interne",
  externe: "Externe (MDC)",
  mixte: "Mixte",
};

function MutuellesListPage() {
  const [desktopView, setDesktopView] = useDesktopView("mutuelles");
  const t = useT();
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const frozen = useFrozenLocal();
  const fetchList = useServerFn(listDemandesMutuelles);
  const doUnmark = useServerFn(unmarkDemandeRemplie);
  const doDelete = useServerFn(deleteDemandeMutuelle);
  const fetchDebt = useServerFn(getClientDebt);
  
  const [q, setQ] = useState("");
  const [statut, setStatutState] = useState<"tous" | "en_attente" | "remplie">(
    role === "agent_vente" ? "remplie" : "en_attente",
  );

  const [livraison, setLivraison] = useState<"tous" | "livree" | "pas_livree">("tous");
  const [periode, setPeriode] = useState<"tous" | "cette_semaine" | "ce_mois" | "personnalisee">("tous");
  const [dateDebut, setDateDebut] = useState<string>("");
  const [dateFin, setDateFin] = useState<string>("");
  const [profilFilter, setProfilFilter] = useState<string>("tous");
  const [factureFilter, setFactureFilter] = useState<"tous" | "avec" | "sans">("tous");
  const [factureDay, setFactureDay] = useState<string>("");
  const [onlyDateVide, setOnlyDateVide] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const fetchFactureOne = useServerFn(getFactureByMutuelle);
  const doSetDateVide = useServerFn(setFacturesDateVide);
  useListReset(() => {
    setQ("");
    setStatutState("tous");
    setLivraison("tous");
    setPeriode("tous");
    setDateDebut("");
    setDateFin("");
    setProfilFilter("tous");
    setFactureFilter("tous");
    setFactureDay("");
    setOnlyMissingPhone(false);
    setOnlyDateVide(false);
  });

  const [printRow, setPrintRow] = useState<DemandeMutuelleRow | null>(null);
  const [deleteRow, setDeleteRow] = useState<DemandeMutuelleRow | null>(null);
  const [markRow, setMarkRow] = useState<DemandeMutuelleRow | null>(null);
  const [pickupWa, setPickupWa] = useState<DemandeMutuelleRow | null>(null);
  const [pickupCopy, setPickupCopy] = useState<DemandeMutuelleRow | null>(null);
  const [onlyMissingPhone, setOnlyMissingPhone] = useState(false);



  const setStatut = (s: "tous" | "en_attente" | "remplie") => {
    setStatutState(s);
    if (s === "en_attente") setLivraison("tous");
  };

  const handleResetAll = () => {
    setStatutState("tous");
    setLivraison("tous");
    setPeriode("tous");
    setDateDebut("");
    setDateFin("");
    setProfilFilter("tous");
    setFactureFilter("tous");
    setFactureDay("");
    setOnlyDateVide(false);
  };

  const isDeliveryFilterDisabled = statut === "en_attente";
  const isFilterActive =
    statut !== "tous" ||
    livraison !== "tous" ||
    periode !== "tous" ||
    profilFilter !== "tous" ||
    factureFilter !== "tous" ||
    !!factureDay ||
    onlyDateVide;
  const dateRangeInvalid =
    periode === "personnalisee" && !!dateDebut && !!dateFin && dateDebut > dateFin;

  const { data: profils = [] } = useEntrepriseProfils();
  const isAdmin = role === "admin";
  const { data: agentsList = [] } = useActiveAgents("agent_vente");
  const { selectedAgent, setSelectedAgent, clearFilter: clearAgentFilter } = useAgentFilter("mutuelles");
  const selectedAgentName =
    agentsList.find((a) => a.id === selectedAgent)?.name ?? null;


  const { data: printDebt } = useQuery({
    queryKey: ["client-debt", printRow?.client_id],
    queryFn: () => fetchDebt({ data: { client_id: printRow!.client_id! } }),
    enabled: !!printRow?.client_id,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["mutuelles-list"],
    queryFn: () => fetchList(),
    retry: false,
  });
  const loadError = (error as Error | null)?.message ?? null;


  const fetchCounts = useServerFn(countMutuelleJustificatifsByDemandes);
  const rowIds = ((data as DemandeMutuelleRow[] | undefined) ?? []).map((r) => r.id);
  const { data: justifsCounts } = useQuery({
    queryKey: ["mutuelles-justifs-counts", rowIds.join(",")],
    queryFn: () => fetchCounts({ data: { demande_ids: rowIds } }),
    enabled: (role === "admin" || role === "agent_vente") && rowIds.length > 0,
  });
  const countsMap = (justifsCounts as Record<string, number> | undefined) ?? {};

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["mutuelles-list"] });
    qc.invalidateQueries({ queryKey: ["mutuelle"] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const unmarkMut = useMutation({
    mutationFn: (id: string) => doUnmark({ data: { id } }),
    onSuccess: () => {
      toast.success("Demande remise en attente");
      invalidateAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => doDelete({ data: { id } }),
    onSuccess: () => {
      toast.success("Demande supprimée");
      invalidateAll();
      setDeleteRow(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (data as DemandeMutuelleRow[] | undefined) ?? [];

  const temporalRange = useMemo<[Date, Date] | null>(() => {
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    if (periode === "cette_semaine") {
      const start = new Date(today);
      const day = start.getDay(); // 0=dim
      const diff = day === 0 ? 6 : day - 1; // lundi
      start.setDate(start.getDate() - diff);
      start.setHours(0, 0, 0, 0);
      return [start, end];
    }
    if (periode === "ce_mois") {
      const start = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0);
      return [start, end];
    }
    if (periode === "personnalisee") {
      if (!dateDebut || !dateFin) return null;
      const s = new Date(dateDebut + "T00:00:00");
      const e = new Date(dateFin + "T23:59:59.999");
      if (s > e) return null;
      return [s, e];
    }
    return null;
  }, [periode, dateDebut, dateFin]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => {
      const facture = r.factures?.[0] ?? null;
      // Recherche active : on cherche dans TOUTES les demandes (filtres ignorés).
      if (term) {
        const hay = [
          r.numero_demande,
          r.clients?.nom_complet ?? "",
          r.organisme ?? "",
          facture?.numero_facture ?? "",
          facture?.entreprise_profils?.nom ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(term);
      }
      const isLivree = r.statut === "livree";
      const isRemplie = r.statut === "remplie" || isLivree;
      if (statut === "en_attente" && r.statut !== "en_attente") return false;
      if (statut === "remplie" && !isRemplie) return false;
      if (livraison !== "tous" && statut !== "en_attente") {
        if (livraison === "livree" && !isLivree) return false;
        if (livraison === "pas_livree" && isLivree) return false;
      }
      if (temporalRange) {
        const d = new Date(r.created_at);
        if (d < temporalRange[0] || d > temporalRange[1]) return false;
      }
      if (factureFilter === "avec" && !facture) return false;
      if (factureFilter === "sans" && facture) return false;
      if (profilFilter !== "tous") {
        if (!facture || facture.profil_id !== profilFilter) return false;
      }
      if (factureDay) {
        const fd = facture?.date_facture ? String(facture.date_facture).slice(0, 10) : null;
        if (fd !== factureDay) return false;
      }
      if (onlyDateVide && !facture?.date_vide) return false;
      if (isAdmin && selectedAgent && r.created_by !== selectedAgent) return false;
      if (onlyMissingPhone) {
        if (isValidPhone(r.clients?.telephone) || isValidPhone(r.clients?.whatsapp)) return false;
      }
      return true;
    });
  }, [rows, q, statut, livraison, temporalRange, profilFilter, factureFilter, factureDay, isAdmin, selectedAgent, onlyMissingPhone, onlyDateVide]);



  const {
    page,
    setPage,
    visible,
    total: totalItems,
    pagerProps,
  } = usePagination(filtered, [q, statut, livraison, periode, dateDebut, dateFin, profilFilter, factureFilter, factureDay, onlyMissingPhone, onlyDateVide], { pageSizeKey: "mutuelles" });

  const allPageSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const toggleSelectPage = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (allPageSelected) visible.forEach((r) => n.delete(r.id));
      else visible.forEach((r) => n.add(r.id));
      return n;
    });
  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  const selectedRows = rows.filter((r) => selected.has(r.id));

  async function handleBulkDateVide() {
    const ids = selectedRows.filter((r) => r.factures?.[0]).map((r) => r.id);
    if (ids.length === 0) { toast.error("Aucune facture parmi la sélection"); return; }
    setBulkBusy(true);
    try {
      const res = await doSetDateVide({ data: { demande_ids: ids } });
      toast.success(`${res.updated} facture(s) passée(s) en date vide`);
      invalidateAll();
      setSelected(new Set());
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur");
    } finally { setBulkBusy(false); }
  }

  const { entreprise: bulkEntreprise } = useEntreprise();
  async function handleBulkFichePrint() {
    if (selectedRows.length === 0) return;
    setBulkBusy(true);
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const elId = isAdmin ? "mutuelle-admin-print" : "mutuelle-print";
    const parts: string[] = [];
    try {
      for (const r of selectedRows) {
        setPrintRow(r);
        let el: HTMLElement | null = null;
        for (let i = 0; i < 40; i++) {
          await sleep(100);
          el = document.getElementById(elId);
          if (el && el.innerHTML.includes(r.numero_demande ?? "")) break;
        }
        await sleep(600); // laisse charger dette / QR
        el = document.getElementById(elId);
        if (el) parts.push(el.innerHTML);
      }
    } finally {
      setPrintRow(null);
      setBulkBusy(false);
    }
    if (parts.length === 0) { toast.error("Aucune fiche imprimable"); return; }
    const nom = bulkEntreprise?.nom ?? null;
    const bar = '<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>';
    const style = isAdmin
      ? `* { margin:0; padding:0; box-sizing:border-box; } body { font-family:'Inter',-apple-system,BlinkMacSystemFont,sans-serif; color:#111827; background:#fff; } @page { size:A5; margin:10mm; } .fiche { page-break-after:always; break-after:page; } .fiche:last-child { page-break-after:auto; break-after:auto; }`
      : `* { margin:0; padding:0; box-sizing:border-box; } body { font-family:'Courier New',Courier,monospace; font-size:13px; line-height:1.45; color:#000; background:#fff; width:72mm; font-weight:600; padding:2mm 3mm; } table { width:100%; border-collapse:collapse; } td { font-size:13px; font-weight:600; } td.client-name-cell { font-size:30px; font-weight:900; } @page { size:72mm auto; margin:0; } .fiche { page-break-after:always; break-after:page; } .fiche:last-child { page-break-after:auto; break-after:auto; }`;
    const body = parts
      .map((h) => `<div class="fiche">${isAdmin ? printHeaderHtml(nom) + h : bar + printHeaderHtml(nom) + h + bar}</div>`)
      .join("");
    openBrowserPrint(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Fiches mutuelles</title><style>${style}</style></head><body>${body}</body></html>`);
  }

  async function handleBulkPrint() {
    const withFac = selectedRows.filter((r) => r.factures?.[0]);
    if (withFac.length === 0) { toast.error("Aucune facture parmi la sélection"); return; }
    setBulkBusy(true);
    try {
      const htmls: string[] = [];
      for (const r of withFac) {
        const fac = await fetchFactureOne({ data: { demande_mutuelle_id: r.id } });
        if (!fac) continue;
        const h = await buildFactureHtmlFor(fac, profils);
        if (h) htmls.push(h);
      }
      if (htmls.length === 0) { toast.error("Aucune facture imprimable"); return; }
      if (htmls.length < selectedRows.length) toast.info(`${htmls.length} facture(s) sur ${selectedRows.length} sélectionnée(s)`);
      await printFacturesBulk(htmls);
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur lors de l'impression");
    } finally { setBulkBusy(false); }
  }

  const calendarAddon = useAddon("calendrier_facture");
  const { enabled: multiSel } = useAddon("date_facture_vide");
  const fetchFactureCounts = useServerFn(listFactureCountsByDate);
  const { data: factureCounts } = useQuery({
    queryKey: ["facture-counts-by-date"],
    queryFn: () => fetchFactureCounts(),
    enabled: calendarAddon.enabled && isAdmin,
  });


  const shellRole: AppRole = isAdmin ? "admin" : "agent_vente";

  return (
    <DashboardShell
      role={shellRole}
      title={isAdmin ? "Mutuelles" : "Mes demandes mutuelles"}
      subtitle="Suivi des demandes de prise en charge mutuelle."
      accent="bg-primary"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <ClientSearchAutocomplete
              className="w-72"
              placeholder="Rechercher (N°, client, organisme)…"
              value={q}
              onChange={setQ}
              showIcon={false}
              inputClassName="h-9"
              suggestions={rows.map((r) => ({
                label: r.clients?.nom_complet ?? "",
                sub: r.clients?.telephone ?? null,
              }))}
            />
            {isAdmin && (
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
            {isFilterActive && (
              <Badge className="bg-amber-500 text-white hover:bg-amber-500">
                Filtres actifs ·{" "}
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="ml-1 underline hover:no-underline"
                >
                  Réinitialiser
                </button>
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Statut demande</span>
              <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
                {(["tous", "en_attente", "remplie"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatut(s)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      statut === s
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "tous" ? "Toutes" : s === "en_attente" ? "En attente" : "Remplies"}
                  </button>
                ))}
              </div>
            </div>

            {!isDeliveryFilterDisabled && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">État livraison</span>
                <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
                  {(["tous", "livree", "pas_livree"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setLivraison(s)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        livraison === s
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s === "tous" ? "Toutes" : s === "livree" ? "Livrées" : "Pas livrées"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Période</span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
                  {(["tous", "cette_semaine", "ce_mois", "personnalisee"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPeriode(s)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        periode === s
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s === "tous"
                        ? "Toutes les dates"
                        : s === "cette_semaine"
                        ? "Cette semaine"
                        : s === "ce_mois"
                        ? "Ce mois"
                        : "Plage personnalisée"}
                    </button>
                  ))}
                </div>
                {periode === "personnalisee" && (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Du</span>
                      <DateField
                        value={dateDebut}
                        onChange={setDateDebut}
                        className="w-44"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Au</span>
                      <DateField
                        value={dateFin}
                        onChange={setDateFin}
                        className="w-44"
                        aria-invalid={dateRangeInvalid}
                      />
                    </div>
                    {dateRangeInvalid && (
                      <span className="pb-2 text-xs text-destructive">
                        Date de début doit être ≤ date de fin
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Profil société</span>
              <select
                value={profilFilter}
                onChange={(e) => setProfilFilter(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              >
                <option value="tous">Tous les profils</option>
                {profils.map((p) => (
                  <option key={p.id} value={p.id}>{p.nom}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Facture</span>
              <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
                {(["tous", "avec", "sans"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFactureFilter(s)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      factureFilter === s
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "tous" ? "Toutes" : s === "avec" ? "Avec facture" : "Sans facture"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Téléphone</span>
              <button
                type="button"
                onClick={() => setOnlyMissingPhone((v) => !v)}
                title="Afficher uniquement les demandes dont le n° de téléphone client est absent ou erroné"
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  onlyMissingPhone
                    ? "border-amber-500 bg-amber-500 text-white"
                    : "border-border bg-card hover:bg-muted"
                }`}
              >
                <AlertCircle className="h-3 w-3" /> Tél. absent
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyDateVide((v) => !v)}
                title="Afficher uniquement les demandes dont la facture est en date vide"
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  onlyDateVide
                    ? "border-destructive bg-destructive text-destructive-foreground"
                    : "border-border bg-card hover:bg-muted"
                }`}
              >
                Date vide
              </button>
            </div>
          </div>
        </div>


        <div className="flex flex-col items-end gap-3">
          {calendarAddon.enabled && isAdmin && (
            <DeliveryCalendar
              weeks={2}
              title="Calendrier factures"
              shortTitle="Factures"
              storageKey="facture-cal-open"
              countLabel="facture(s) mutuelle"
              countsMap={factureCounts ?? {}}
              onPick={(iso) => {
                setFactureDay(iso);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          )}
          {!frozen && (
            <Button className="btn-add-accent" onClick={() => navigate({ to: "/dashboard/mutuelles/new" })}>
              <Plus className="mr-2 h-4 w-4" /> {t("btn.new_mutuelle")}
            </Button>
          )}
        </div>
      </div>

      {factureDay && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Badge className="bg-primary text-primary-foreground">
            Factures du {factureDay.split("-").reverse().join("/")}
          </Badge>
          <button
            type="button"
            onClick={() => setFactureDay("")}
            className="text-xs text-muted-foreground underline hover:no-underline"
          >
            Retirer
          </button>
        </div>
      )}


      {multiSel && selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2 text-sm">
          <span className="font-medium">{selected.size} sélectionnée(s)</span>
          {isAdmin && !frozen && (
            <Button size="sm" variant="outline" className="border-destructive/40 text-destructive" disabled={bulkBusy} onClick={handleBulkDateVide}>
              Date vide
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={handleBulkPrint}>
            <Receipt className="mr-1.5 h-3.5 w-3.5" /> Imprimer facture
          </Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={handleBulkFichePrint}>
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimer fiches
          </Button>
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setSelected(new Set())}>
            Désélectionner
          </button>
        </div>
      )}

      {/* Desktop: full table */}
      <Pagination {...pagerProps} className="mb-2 mt-0" />

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "lg:block" : ""}`}>
        <Table>
          <TableHeader>
            <TableRow>
              {multiSel && <TableHead className="w-8">
                <Checkbox
                  checked={allPageSelected ? true : visible.some((r) => selected.has(r.id)) ? "indeterminate" : false}
                  onCheckedChange={toggleSelectPage}
                  aria-label="Tout sélectionner"
                />
              </TableHead>}
              <TableHead>N° demande</TableHead>
              {isAdmin && <TableHead>Agent</TableHead>}
              <TableHead>Client</TableHead>
              <TableHead>Organisme</TableHead>
              <TableHead>Source</TableHead>
              {isAdmin && <TableHead>Profil</TableHead>}
              {isAdmin && <TableHead>N° Facture</TableHead>}

              <TableHead className="text-right">Nb cmd.</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Remb.</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Livraison</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={(isAdmin ? 15 : 12) - (multiSel ? 0 : 1)} className="py-8 text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={(isAdmin ? 15 : 12) - (multiSel ? 0 : 1)} className="py-8 text-center text-muted-foreground">
                  {loadError
                    ? `Erreur de chargement : ${loadError}`
                    : rows.length > 0
                      ? "Aucune demande ne correspond aux filtres."
                      : "Aucune demande."}
                </TableCell>
              </TableRow>
            )}


            {visible.map((r) => {
              const nb = r.demande_mutuelle_commandes?.length ?? 0;
              const total =
                nb > 0
                  ? (r.demande_mutuelle_commandes ?? []).reduce(
                      (acc, link) => acc + Number(link.commandes?.montant ?? 0),
                      0,
                    )
                  : Number((r as any).sans_commande_total ?? 0);
              const hasLivreeWhileAttente =
                r.statut === "en_attente" &&
                (r.demande_mutuelle_commandes ?? []).some(
                  (l: any) => l.commandes?.status === "livree",
                );
              return (
                <TableRow
                  key={r.id}
                  className={`cursor-pointer ${
                    hasLivreeWhileAttente
                      ? "bg-rose-500/15 hover:bg-rose-500/25 dark:bg-rose-500/20"
                      : "hover:bg-muted/40"
                  }`}
                  onClick={() =>
                    navigate({ to: "/dashboard/mutuelles/$id", params: { id: r.id } })
                  }
                >
                  {multiSel && <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleSel(r.id)} aria-label="Sélectionner" />
                  </TableCell>}
                  <TableCell className="font-medium">
                    <Link
                      to="/dashboard/mutuelles/$id"
                      params={{ id: r.id }}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5"
                    >
                      <FileText className="h-3.5 w-3.5" /> {r.numero_demande}
                    </Link>
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="text-xs text-muted-foreground">
                      {(r as any).created_by_name ?? "—"}
                    </TableCell>
                  )}
                  <TableCell>{r.clients?.nom_complet ?? "—"}</TableCell>
                  <TableCell>{r.organisme ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {SOURCE_LABEL[r.source_correction] ?? r.source_correction}
                  </TableCell>

                  {isAdmin && (
                    <TableCell className="text-sm text-muted-foreground">
                      {r.factures?.[0]?.entreprise_profils?.nom ?? "—"}
                    </TableCell>
                  )}
                  {isAdmin && (
                    <TableCell className="text-sm">
                      {r.factures?.[0]?.numero_facture ? (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <FileText className="h-3.5 w-3.5" />
                          {r.factures[0].numero_facture}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  )}

                  <TableCell className="text-right tabular-nums">{nb}</TableCell>

                  <TableCell className="text-right tabular-nums">{fmt(total)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.total_remboursement != null
                      ? fmt(Number(r.total_remboursement))
                      : r.prix_monture != null || r.prix_verre != null
                        ? fmt(Number(r.prix_monture ?? 0) + Number(r.prix_verre ?? 0))
                        : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.statut === "en_attente" ? (
                        <Badge className="bg-amber-500 text-white hover:bg-amber-500">
                          En attente
                        </Badge>
                      ) : (
                        <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                          Remplie
                        </Badge>
                      )}
                      {r.statut === "livree" ? (
                        <Badge className="bg-blue-600 text-white hover:bg-blue-600">
                          Livrée
                        </Badge>
                      ) : r.statut === "remplie" ? (
                        <Badge variant="outline" className="text-muted-foreground">
                          Non livrée
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>

                  <TableCell>
                  <MutuelleLivraisonToggle
                    id={r.id}
                    livree={r.statut === "livree"}
                    canEdit={!frozen}
                    statut={r.statut}
                  />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {r.factures?.[0]?.date_vide ? (
                      <span className="font-semibold text-destructive">Date vide</span>
                    ) : (
                      new Date(r.created_at).toLocaleDateString("fr-FR")
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      {r.statut === "remplie" && (() => {
                        const tel = pickupTelHref(r.clients?.telephone ?? null);
                        const waNumber = pickupWhatsappNumber(
                          r.clients?.telephone ?? null,
                          r.clients?.whatsapp ?? null,
                        );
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
                                  <Phone className="h-3.5 w-3.5" />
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
                                  setPickupWa(r);
                                }}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {waNumber && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-muted-foreground hover:text-foreground"
                                title="Copier le message"
                                onClick={(e) => { e.stopPropagation(); setPickupCopy(r); }}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            )}

                          </>
                        );
                      })()}
                      {r.statut === "en_attente" && !frozen && (isAdmin || r.created_by === user?.id) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-destructive/40 text-destructive hover:bg-destructive/10"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteRow(r);
                          }}
                          aria-label="Supprimer"
                          title="Supprimer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {(countsMap[r.id] ?? 0) > 0 && (
                        <MutuelleJustifsLightboxButton
                          demandeId={r.id}
                          count={countsMap[r.id] ?? 0}
                        />
                      )}
                      {r.factures?.[0] && (
                        <FactureMutuellePrintButton demandeId={r.id} variant="icon" />
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPrintRow(r);
                        }}
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </Button>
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
        {!isLoading && filtered.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {loadError
              ? `Erreur de chargement : ${loadError}`
              : rows.length > 0
                ? "Aucune demande ne correspond aux filtres."
                : "Aucune demande."}
          </div>

        )}
        {visible.map((r) => {
          const nb = r.demande_mutuelle_commandes?.length ?? 0;
          const total =
            nb > 0
              ? (r.demande_mutuelle_commandes ?? []).reduce(
                  (acc, link) => acc + Number(link.commandes?.montant ?? 0),
                  0,
                )
              : Number((r as any).sans_commande_total ?? 0);
          const hasLivreeWhileAttente =
            r.statut === "en_attente" &&
            (r.demande_mutuelle_commandes ?? []).some(
              (l: any) => l.commandes?.status === "livree",
            );
          return (
            <div
              key={r.id}
              className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                hasLivreeWhileAttente
                  ? "border-rose-500/50 bg-rose-500/15 hover:bg-rose-500/25 dark:bg-rose-500/20"
                  : "border-border bg-card hover:bg-muted/30"
              }`}
              onClick={() =>
                navigate({ to: "/dashboard/mutuelles/$id", params: { id: r.id } })
              }
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {multiSel && <span onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleSel(r.id)} aria-label="Sélectionner" />
                    </span>}
                    <Link
                      to="/dashboard/mutuelles/$id"
                      params={{ id: r.id }}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold"
                    >
                      <FileText className="h-3.5 w-3.5" /> {r.numero_demande}
                    </Link>
                    {r.statut === "en_attente" ? (
                      <Badge className="bg-amber-500 text-white hover:bg-amber-500">En attente</Badge>
                    ) : (
                      <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">Remplie</Badge>
                    )}
                    {r.statut === "livree" && (
                      <Badge className="bg-blue-600 text-white hover:bg-blue-600">Livrée</Badge>
                    )}
                  </div>
                  <p className="mt-2 truncate text-sm text-foreground">
                    {r.clients?.nom_complet ?? "—"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.organisme ?? "—"} · {SOURCE_LABEL[r.source_correction] ?? r.source_correction}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  <span className="font-semibold text-foreground">{nb}</span> cmd
                </span>
                <span className="tabular-nums">
                  Total : <span className="font-semibold text-foreground">{fmt(total)}</span>
                </span>
                {(r.prix_monture != null || r.prix_verre != null || r.total_remboursement != null) && (
                  <span className="tabular-nums">
                    Remb. :{" "}
                    <span className="font-semibold text-foreground">
                      {fmt(
                        Number(
                          r.total_remboursement ??
                            Number(r.prix_monture ?? 0) + Number(r.prix_verre ?? 0),
                        ),
                      )}
                    </span>
                  </span>
                )}
                {r.factures?.[0]?.date_vide ? (
                  <span className="font-semibold text-destructive">Date vide</span>
                ) : (
                  <span>{new Date(r.created_at).toLocaleDateString("fr-FR")}</span>
                )}
              </div>

              <div
                className="mt-3 flex flex-wrap items-center justify-end gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <MutuelleLivraisonToggle
                  id={r.id}
                  livree={r.statut === "livree"}
                  canEdit={!frozen}
                  statut={r.statut}
                />
                {r.statut === "remplie" && (() => {
                  const tel = pickupTelHref(r.clients?.telephone ?? null);
                  const waNumber = pickupWhatsappNumber(
                    r.clients?.telephone ?? null,
                    r.clients?.whatsapp ?? null,
                  );
                  return (
                    <>
                      {tel && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="text-primary"
                          title="Appeler le client"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <a href={tel}>
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      )}
                      {waNumber && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
                          title="Envoyer sur WhatsApp"
                          onClick={(e) => { e.stopPropagation(); setPickupWa(r); }}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {waNumber && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-muted-foreground"
                          title="Copier le message"
                          onClick={(e) => { e.stopPropagation(); setPickupCopy(r); }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      )}

                    </>
                  );
                })()}
                {r.statut === "en_attente" && !frozen && (isAdmin || r.created_by === user?.id) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10"
                    onClick={(e) => { e.stopPropagation(); setDeleteRow(r); }}
                    aria-label="Supprimer"
                    title="Supprimer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
                {(countsMap[r.id] ?? 0) > 0 && (
                  <MutuelleJustifsLightboxButton
                    demandeId={r.id}
                    count={countsMap[r.id] ?? 0}
                  />
                )}
                {r.factures?.[0] && (
                  <FactureMutuellePrintButton demandeId={r.id} variant="labeled" />
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => { e.stopPropagation(); setPrintRow(r); }}
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  <PrintLabel />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <Pagination
        {...pagerProps}
      />


      <MutuellePrintAuto
        open={!!printRow}
        onOpenChange={(o) => { if (!o) setPrintRow(null); }}
        numeroDemande={printRow?.numero_demande ?? ""}
        demandeId={printRow?.id}
        clientOrigineNom={printRow?.clients?.nom_complet ?? null}
        clientOrigineDateNaissance={printRow?.clients?.date_naissance ?? null}
        beneficiaireNom={(printRow as any)?.beneficiaire_nom ?? null}
        beneficiaireDateNaissance={(printRow as any)?.beneficiaire_date_naissance ?? null}
        beneficiaireOrganisme={(printRow as any)?.beneficiaire_organisme ?? null}
        clientTelephone={printRow?.clients?.telephone ?? null}
        organisme={printRow?.organisme ?? null}
        source={(printRow?.source_correction ?? "interne") as "interne" | "externe" | "mixte"}
        statut={(printRow?.statut ?? "en_attente") as "en_attente" | "remplie" | "livree"}
        createdAt={printRow?.created_at ?? new Date().toISOString()}
        createdByName={(printRow as any)?.created_by_name ?? null}
        dette={(printDebt as ClientDebtDetail | undefined)?.dette ?? 0}
        hideProfilSelector
        commandes={(printRow?.demande_mutuelle_commandes ?? []).map((l) => ({
          numero_commande: l.commandes?.numero_commande ?? null,
          type: l.commandes?.type ?? "",
          monture_source: l.commandes?.monture_source ?? null,
          montant: Number(l.commandes?.montant ?? 0),
        }))}
        total={
          (printRow?.demande_mutuelle_commandes ?? []).length === 0 && printRow?.sans_commande_type
            ? Number(printRow?.sans_commande_total ?? 0)
            : (printRow?.demande_mutuelle_commandes ?? []).reduce(
                (a, l) => a + Number(l.commandes?.montant ?? 0),
                0,
              )
        }
        sansCommande={
          printRow?.sans_commande_type
            ? {
                type: printRow.sans_commande_type,
                type_autre: printRow.sans_commande_type_autre ?? null,
                a_remplir_admin: !!printRow.sans_commande_a_remplir_admin,
                od_sphere: printRow.sans_commande_od_sphere ?? null,
                od_cylindre: printRow.sans_commande_od_cylindre ?? null,
                od_axe: printRow.sans_commande_od_axe ?? null,
                og_sphere: printRow.sans_commande_og_sphere ?? null,
                og_cylindre: printRow.sans_commande_og_cylindre ?? null,
                og_axe: printRow.sans_commande_og_axe ?? null,
                addition: printRow.sans_commande_addition ?? null,
              }
            : null
        }
      />

      <AlertDialog
        open={!!deleteRow}
        onOpenChange={(o) => { if (!o) setDeleteRow(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer la demande {deleteRow?.numero_demande ?? ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. La demande et ses liens seront définitivement supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMut.isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteRow) deleteMut.mutate(deleteRow.id);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {markRow && (
        <MarkRemplieDialog
          open={!!markRow}
          onOpenChange={(o) => { if (!o) setMarkRow(null); }}
          demandeId={markRow.id}
          onDone={() => { invalidateAll(); setMarkRow(null); }}
        />
      )}

      <PickupWhatsappDialog
        open={pickupWa !== null}
        onOpenChange={(o) => { if (!o) setPickupWa(null); }}
        clientName={pickupWa?.clients?.nom_complet ?? null}
        telephone={pickupWa?.clients?.telephone ?? null}
        whatsapp={pickupWa?.clients?.whatsapp ?? null}
        type={null}
        kind="mutuelle_invoice_ready"
      />
      <PickupWhatsappDialog
        open={pickupCopy !== null}
        onOpenChange={(o) => { if (!o) setPickupCopy(null); }}
        clientName={pickupCopy?.clients?.nom_complet ?? null}
        telephone={pickupCopy?.clients?.telephone ?? null}
        whatsapp={pickupCopy?.clients?.whatsapp ?? null}
        type={null}
        kind="mutuelle_invoice_ready"
        mode="copy"
      />
    </DashboardShell>

  );
}
