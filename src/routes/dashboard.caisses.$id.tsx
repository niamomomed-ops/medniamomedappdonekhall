import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowRightLeft, Download, Search, Unlock } from "lucide-react";
import { useAddon } from "@/hooks/useAddon";
import { getSwitchInfo } from "@/lib/switch-session";
import { TransferTransactionDialog, type TransferItem } from "@/components/TransferTransactionDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { useCaisseHidden } from "@/hooks/useCaisseHidden";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";

import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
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
import { getCaisseJournal, reopenCaisse, type JournalMovement } from "@/lib/caisses.functions";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";
import { TYPE_LABELS, TYPE_COLORS } from "@/lib/commande-labels";
import { UndoRecuperationButton, isRecuperationRef } from "@/components/UndoRecuperationButton";

/** Libellé du type de commande concerné (vision de loin, progressif, ...). */
const typeLabel = (m: JournalMovement) =>
  m.commande_type ? (TYPE_LABELS[m.commande_type] ?? m.commande_type) : null;

/** Référence enrichie du type de commande (PDF / CSV). */
const refWithType = (m: JournalMovement) => {
  const t = typeLabel(m);
  return t ? `${m.reference} (${t})` : m.reference;
};


export const Route = createFileRoute("/dashboard/caisses/$id")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <CaisseJournalPage />
    </RoleGuard>
  ),
});

// NB: jsPDF's default Helvetica renders U+202F (fr-FR narrow no-break space)
// as "/", and a regular space lets autoTable wrap the number on a new line
// inside narrow cells. We render without a thousands separator: "1560.00".
const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });

const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("fr-FR") : "—";

const KIND_LABEL: Record<JournalMovement["kind"], string> = {
  ouverture: "Ouverture",
  avance: "Avance commande",
  entree: "Entrée manuelle",
  charge: "Sortie",
  fermeture: "Fermeture",
  fermeture_auto: "Fermeture automatique",
};

const KIND_BADGE: Record<JournalMovement["kind"], string> = {
  ouverture: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
  avance: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  entree: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  charge: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  fermeture: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  fermeture_auto: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
};

function CaisseJournalPage() {
  const { role } = useAuth();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fetchJournal = useServerFn(getCaisseJournal);
  const doReopen = useServerFn(reopenCaisse);

  const { data, isLoading, error } = useQuery({
    queryKey: ["caisse-journal", id],
    queryFn: () => fetchJournal({ data: { id } }),
  });

  const reopenMut = useMutation({
    mutationFn: () => doReopen({ data: { id } }),
    onSuccess: () => {
      toast.success("Caisse rouverte");
      qc.invalidateQueries({ queryKey: ["caisse-journal", id] });
      qc.invalidateQueries({ queryKey: ["caisses"] });
      qc.invalidateQueries({ queryKey: ["open-caisse-summary"] });
      qc.invalidateQueries({ queryKey: ["all-open-caisses-summary"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const { enabled: transferAddon } = useAddon("transfert_transactions");
  // Un admin qui a basculé sur un compte agent garde l'accès au transfert.
  const [switchedAdmin, setSwitchedAdmin] = useState(false);
  useEffect(() => {
    setSwitchedAdmin(Boolean(getSwitchInfo()));
  }, []);
  const canTransfer = (role === "admin" || switchedAdmin) && transferAddon;
  const [transferMv, setTransferMv] = useState<{ id: string; kind: "transaction" | "avance" } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const toggleSelected = (mid: string) =>
    setSelectedIds((prev) =>
      prev.includes(mid) ? prev.filter((x) => x !== mid) : [...prev, mid],
    );
  const transferableOf = (mid: string) =>
    mid.startsWith("tx-")
      ? { id: mid.slice(3), kind: "transaction" as const }
      : mid.startsWith("cmd-")
        ? { id: mid.slice(4), kind: "avance" as const }
        : null;


  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const [hidden] = useCaisseHidden();

  const [kindFilter, setKindFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  // Compute cumulative balance on chronological-asc list, then apply filters
  // for display while preserving the original cumulative balance per row.
  const rows = useMemo(() => {
    if (!data) return [];
    let running = 0;
    const enriched = data.movements.map((m) => {
      if (m.kind === "fermeture" || m.kind === "fermeture_auto" || m.display_only) {
        // display-only — no impact on running balance
        return { ...m, running };
      }
      running += m.amount;
      return { ...m, running };
    });
    // Apply filters
    const fromTs = dateFrom ? new Date(dateFrom).getTime() : null;
    const toTs = dateTo ? new Date(dateTo).getTime() + 24 * 3600 * 1000 - 1 : null;
    const q = search.trim().toLowerCase();
    const filtered = enriched.filter((m) => {
      if (kindFilter !== "all") {
        if (kindFilter === "versement_commande") {
          if (m.kind !== "entree") return false;
          const ref = (m.reference ?? "").toLowerCase();
          if (!ref.startsWith("versement commande")) return false;
        } else if (m.kind !== kindFilter) {
          return false;
        }
      }
      const t = new Date(m.occurred_at).getTime();
      if (fromTs != null && t < fromTs) return false;
      if (toTs != null && t > toTs) return false;
      if (q) {
        const hay = `${m.reference} ${m.client}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // Default display order: most recent first.
    return filtered.sort(
      (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime(),
    );
  }, [data, kindFilter, dateFrom, dateTo, search]);

  const selectableIds = useMemo(
    () => rows.filter((m) => transferableOf(m.id)).map((m) => m.id),
    [rows],
  );
  const allSelected =
    selectableIds.length > 0 && selectableIds.every((x) => selectedIds.includes(x));
  const bulkItems: TransferItem[] = selectedIds
    .map((mid) => transferableOf(mid))
    .filter(Boolean) as TransferItem[];

  // Récap détaillé par catégorie (basé sur tous les mouvements, non filtré).
  const recap = useMemo(() => {
    const buckets = {
      avance: { count: 0, total: 0, label: "Avances commandes" },
      recuperation: { count: 0, total: 0, label: "Restes" },
      versement: { count: 0, total: 0, label: "Versements commandes" },
      dette: { count: 0, total: 0, label: "Dettes encaissées" },
      autre: { count: 0, total: 0, label: "Autres entrées" },
      sortie: { count: 0, total: 0, label: "Sorties" },
    };
    if (!data) return buckets;
    for (const m of data.movements) {
      if (m.kind === "avance") {
        buckets.avance.count += 1;
        buckets.avance.total += Math.abs(m.amount);
      } else if (m.kind === "entree") {
        const ref = (m.reference ?? "").toLowerCase();
        if (ref.startsWith("règlement récupération") || ref.startsWith("reglement recuperation")) {
          buckets.recuperation.count += 1;
          buckets.recuperation.total += m.amount;
        } else if (ref.startsWith("versement commande")) {
          buckets.versement.count += 1;
          buckets.versement.total += m.amount;
        } else if (ref.startsWith("remboursement dette") || ref.includes("dette client")) {
          buckets.dette.count += 1;
          buckets.dette.total += m.amount;
        } else {
          buckets.autre.count += 1;
          buckets.autre.total += m.amount;
        }
      } else if (m.kind === "charge") {
        buckets.sortie.count += 1;
        buckets.sortie.total += Math.abs(m.amount);
      }
    }
    return buckets;
  }, [data]);

  const handleExport = async () => {
    if (!data) return;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const caisse = data.caisse;
    const s = data.summary;

    const arabicOk = await ensureArabicFont(doc);
    const font = arabicOk ? PDF_AR_FONT : undefined;
    const tableStyles = font ? { font } : {};

    doc.setFontSize(16);
    doc.text(pdfText("Journal de caisse"), 14, 16);
    doc.setFontSize(10);
    if (font) doc.setFont(font, "normal");
    doc.text(
      pdfText(
        [
          `Caisse : ${caisse.id.slice(0, 8).toUpperCase()}`,
          `Agent : ${(caisse as any).agent_name ?? caisse.opened_by_name ?? "—"}`,
        ].join("    "),
      ),
      14,
      23,
    );
    doc.text(
      pdfText(
        [
          `Statut : ${caisse.status === "open" ? "Ouverte" : "Fermée"}`,
          `Ouverture : ${fmtDateTime(caisse.opened_at)}`,
          `Fermeture : ${caisse.closed_at ? fmtDateTime(caisse.closed_at) : "En cours"}`,
        ].join("    "),
      ),
      14,
      29,
    );

    const summaryCols = [
      { label: "Solde démarrage", value: fmt(s.opening_balance) },
      { label: "Encaissé", value: `+${fmt(s.encaissements)}` },
      { label: "Sorties", value: `-${fmt(s.charges)}` },
      { label: "Solde attendu", value: fmt(s.expected_balance) },
      ...(s.final_balance != null ? [{ label: "Solde final", value: fmt(s.final_balance) }] : []),
      ...(s.ecart != null ? [{ label: "Écart", value: `${s.ecart >= 0 ? "+" : ""}${fmt(s.ecart)}` }] : []),
    ];

    autoTable(doc, {
      startY: 34,
      head: pdfRows([summaryCols.map((c) => c.label)]),
      body: pdfRows([summaryCols.map((c) => c.value)]),
      styles: { fontSize: 8, ...tableStyles },
      headStyles: { fillColor: [30, 41, 59], ...tableStyles },
      theme: "grid",
    });

    // Catégories sur une seule ligne.
    const catRows = [
      { label: "Avances", count: recap.avance.count, total: recap.avance.total, sign: "+" },
      { label: "Restes", count: recap.recuperation.count, total: recap.recuperation.total, sign: "+" },
      { label: "Versements", count: recap.versement.count, total: recap.versement.total, sign: "+" },
      { label: "Dettes", count: recap.dette.count, total: recap.dette.total, sign: "+" },
      { label: "Autres", count: recap.autre.count, total: recap.autre.total, sign: "+" },
      { label: "Sorties", count: recap.sortie.count, total: recap.sortie.total, sign: "-" },
    ];

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 4,
      head: pdfRows([catRows.map((c) => c.label)]),
      body: pdfRows([catRows.map((c) => `${c.count} / ${c.sign}${fmt(c.total)}`)]),
      styles: { fontSize: 8, ...tableStyles },
      headStyles: { fillColor: [30, 41, 59], ...tableStyles },
      theme: "grid",
    });

    // Movements in chronological order (oldest first) for the printed journal.
    // Tie-break: opening always first, closing always last.
    const orderKey = (m: JournalMovement) =>
      m.kind === "ouverture" ? -1 : m.kind === "fermeture" || m.kind === "fermeture_auto" ? 1 : 0;
    const chrono = [...rows].sort((a, b) => {
      const ta = new Date(a.occurred_at).getTime();
      const tb = new Date(b.occurred_at).getTime();
      if (ta !== tb) return ta - tb;
      return orderKey(a) - orderKey(b);
    });
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 6,
      head: pdfRows([["Date", "Type", "Référence", "Client", "Montant", "Solde"]]),
      body: pdfRows(
        chrono.map((m) => [
          fmtDateTime(m.occurred_at),
          KIND_LABEL[m.kind],
          m.is_external_creator && m.created_by_name
            ? `${refWithType(m)}\nEffectué par ${m.created_by_name}`
            : refWithType(m),
          m.client,
          m.kind === "fermeture_auto"
            ? "—"
            : m.display_only
              ? fmt(m.amount)
              : `${m.amount >= 0 ? "+" : "-"}${fmt(Math.abs(m.amount))}`,
          fmt(m.running),
        ]),
      ),
      styles: { fontSize: 8, ...tableStyles },
      headStyles: { fillColor: [30, 41, 59], ...tableStyles },
      theme: "striped",
    });


    doc.save(`journal-caisse-${caisse.id.slice(0, 8)}.pdf`);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Type", "Référence", "Type de commande", "Client", "Montant", "Solde cumulé"]
        .map(esc)
        .join(","),
      ...rows.map((m) =>
        [
          fmtDateTime(m.occurred_at),
          KIND_LABEL[m.kind],
          m.reference,
          typeLabel(m) ?? "",
          m.client,
          m.kind === "fermeture_auto" ? "" : fmt(m.amount),
          fmt(m.running),
        ]
          .map((v) => esc(String(v)))
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `journal-caisse-${data.caisse.id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };


  return (
    <DashboardShell
      role={guardRole}
      title="Journal de caisse"
      subtitle="Détail des ouvertures, fermetures et mouvements."
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <BackButton fallback="/dashboard/caisses" />
        <div className="flex flex-wrap items-center gap-2">
          {role === "admin" && data?.caisse.status === "closed" && (
            <Button
              variant="outline"
              className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
              disabled={reopenMut.isPending}
              onClick={() => {
                if (window.confirm("Réouvrir cette caisse ? Elle redeviendra modifiable.")) {
                  reopenMut.mutate();
                }
              }}
            >
              <Unlock className="mr-2 h-4 w-4" />
              {reopenMut.isPending ? "Réouverture…" : "Réouvrir la caisse"}
            </Button>
          )}
          <Button onClick={handleExportCsv} disabled={!data} variant="outline">
            <Download className="mr-2 h-4 w-4" /> CSV
          </Button>
          <Button onClick={handleExport} disabled={!data} variant="outline">
            <Download className="mr-2 h-4 w-4" /> PDF
          </Button>
        </div>
      </div>


      {isLoading && (
        <div className="rounded-xl border border-border bg-card p-6 text-muted-foreground">
          Chargement…
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-card p-6 text-sm text-destructive">
          {(error as Error).message}
        </div>
      )}

      {data && (
        <div className="space-y-4">
          {/* Header */}
          <div className="rounded-xl border border-border bg-card p-6">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">
                Caisse {data.caisse.id.slice(0, 8).toUpperCase()}
              </h2>
              {data.caisse.status === "open" ? (
                <Badge>Ouverte</Badge>
              ) : (
                <Badge variant="secondary">Fermée</Badge>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <Field label="Ouverture" value={fmtDateTime(data.caisse.opened_at)} />
              <Field
                label="Fermeture"
                value={data.caisse.closed_at ? fmtDateTime(data.caisse.closed_at) : "En cours"}
              />
              <Field label="Ouverte par" value={data.caisse.opened_by_name ?? "—"} />
              <Field label="Agent" value={(data.caisse as any).opened_by_name ?? "—"} />
            </dl>
          </div>

          {/* Summary */}
          {!hidden && (
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6">
              <SummaryCard
                label="Solde de démarrage"
                value={fmt(data.summary.opening_balance)}
                className="col-span-6 sm:col-span-1"
              />
              <SummaryCard
                label="Encaissé"
                value={`+ ${fmt(data.summary.encaissements)}`}
                tone="positive"
                className="col-span-2 sm:col-span-1"
              />
              <SummaryCard
                label="Sorties"
                value={`- ${fmt(data.summary.charges)}`}
                tone="negative"
                className="col-span-2 sm:col-span-1"
              />
              <SummaryCard
                label="Solde attendu"
                value={fmt(data.summary.expected_balance)}
                emphasis
                className="col-span-2 sm:col-span-1"
              />
              <SummaryCard
                label="Solde final"
                value={data.summary.final_balance != null ? fmt(data.summary.final_balance) : "—"}
                className="col-span-3 sm:col-span-1"
              />
              <SummaryCard
                label="Écart"
                className="col-span-3 sm:col-span-1"
                value={
                  data.summary.ecart == null
                    ? "—"
                    : `${data.summary.ecart >= 0 ? "+" : ""}${fmt(data.summary.ecart)}`
                }
                tone={
                  data.summary.ecart == null
                    ? "neutral"
                    : Math.abs(data.summary.ecart) < 0.005
                      ? "positive"
                      : "negative"
                }
              />
            </div>
          )}


          {/* Récap détaillé */}
          {!hidden && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h3 className="mb-3 text-sm font-semibold text-foreground">Récap détaillé</h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                {([
                  ["avance", recap.avance, "positive"],
                  ["recuperation", recap.recuperation, "positive"],
                  ["versement", recap.versement, "positive"],
                  ["dette", recap.dette, "positive"],
                  ["autre", recap.autre, "positive"],
                  ["sortie", recap.sortie, "negative"],
                ] as const).map(([key, b, tone]) => (
                  <div
                    key={key}
                    className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background/60 px-2.5 py-1"
                  >
                    <span className="font-medium text-foreground">{b.label}</span>
                    <span className="text-muted-foreground">
                      ({b.count})
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        tone === "positive"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {tone === "negative" ? "- " : "+ "}
                      {fmt(b.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}


          {/* Filters */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Type</Label>
                <Select value={kindFilter} onValueChange={setKindFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous</SelectItem>
                    <SelectItem value="avance">Avance commande</SelectItem>
                    <SelectItem value="versement_commande">Versement commande</SelectItem>
                    <SelectItem value="entree">Entrée manuelle</SelectItem>
                    <SelectItem value="charge">Sortie</SelectItem>
                    <SelectItem value="ouverture">Ouverture</SelectItem>
                    <SelectItem value="fermeture">Fermeture</SelectItem>
                  <SelectItem value="fermeture_auto">Fermeture automatique</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Date début</Label>
                <DateField
                  value={dateFrom}
                  onChange={setDateFrom}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Date fin</Label>
                <DateField
                  value={dateTo}
                  onChange={setDateTo}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Recherche (réf. ou client)</Label>
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="CMD-000123, nom client…"
                  />
                </div>
              </div>
            </div>
          </div>

          {canTransfer && selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
              <span className="text-sm font-medium text-foreground">
                {selectedIds.length} mouvement(s) sélectionné(s)
              </span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                  Tout désélectionner
                </Button>
                <Button size="sm" onClick={() => setBulkOpen(true)}>
                  <ArrowRightLeft className="mr-1 h-3.5 w-3.5" />
                  Transférer la sélection
                </Button>
              </div>
            </div>
          )}

          {/* Movements — Desktop Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  {canTransfer && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={(v) =>
                          setSelectedIds(v ? selectableIds : [])
                        }
                        aria-label="Tout sélectionner"
                      />
                    </TableHead>
                  )}
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Référence</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead className="text-right">Montant</TableHead>
                  {!hidden && <TableHead className="text-right">Solde cumulé</TableHead>}
                  {canTransfer && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={(hidden ? 5 : 6) + (canTransfer ? 2 : 0)} className="text-center text-muted-foreground">
                      Aucun mouvement.
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((m) => (
                  <TableRow key={m.id} data-state={selectedIds.includes(m.id) ? "selected" : undefined}>
                    {canTransfer && (
                      <TableCell>
                        {transferableOf(m.id) && (
                          <Checkbox
                            checked={selectedIds.includes(m.id)}
                            onCheckedChange={() => toggleSelected(m.id)}
                            aria-label="Sélectionner ce mouvement"
                          />
                        )}
                      </TableCell>
                    )}
                    <TableCell className="text-sm text-muted-foreground">
                      {fmtDateTime(m.occurred_at)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${KIND_BADGE[m.kind]}`}
                      >
                        {KIND_LABEL[m.kind]}
                      </span>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{m.reference}</span>
                        {typeLabel(m) && (
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[m.commande_type ?? ""] ?? "border border-border bg-muted text-muted-foreground"}`}
                          >
                            {typeLabel(m)}
                          </span>
                        )}
                        {m.kind === "avance" && (
                          <MonthlyPositionChip
                            position={m.monthly_position ?? null}
                            createdAt={m.monthly_position_created_at ?? m.occurred_at}
                          />
                        )}
                        {m.is_external_creator && m.created_by_name && (
                          <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                            Effectué par {m.created_by_name}
                          </span>
                        )}
                        {role === "admin" && m.id.startsWith("tx-") && isRecuperationRef(m.reference) && (
                          <UndoRecuperationButton transactionId={m.id.slice(3)} label={m.reference} />
                        )}
                      </div>
                    </TableCell>


                    <TableCell className="text-muted-foreground">{m.client}</TableCell>
                    <TableCell
                      className={`text-right font-medium ${
                        m.display_only
                          ? "text-foreground"
                          : m.amount >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {m.kind === "fermeture_auto"
                        ? "—"
                        : m.display_only
                          ? fmt(m.amount)
                          : `${m.amount >= 0 ? "+" : "-"}${fmt(Math.abs(m.amount))}`}
                    </TableCell>
                    {!hidden && (
                      <TableCell className="text-right font-semibold">{fmt(m.running)}</TableCell>
                    )}
                    {canTransfer && (
                      <TableCell className="text-right">
                        {transferableOf(m.id) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setTransferMv(transferableOf(m.id))}
                          >
                            <ArrowRightLeft className="mr-1 h-3.5 w-3.5" />
                            Transférer
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Movements — Mobile Cards */}
          <div className="space-y-3 lg:hidden">
            {rows.length === 0 && (
              <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Aucun mouvement.
              </div>
            )}
            {rows.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{fmtDateTime(m.occurred_at)}</p>
                    <p className="mt-0.5 text-sm font-bold text-foreground break-words">{m.reference}</p>
                    {typeLabel(m) && (
                      <span
                        className={`mt-1 inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[m.commande_type ?? ""] ?? "border border-border bg-muted text-muted-foreground"}`}
                      >
                        {typeLabel(m)}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium ${KIND_BADGE[m.kind]}`}
                  >
                    {KIND_LABEL[m.kind]}
                  </span>
                </div>
                {m.client && (
                  <p className="mt-1.5 text-sm text-muted-foreground">{m.client}</p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span
                    className={`text-base font-bold ${
                      m.display_only
                        ? "text-foreground"
                        : m.amount >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {m.kind === "fermeture_auto"
                      ? "—"
                      : m.display_only
                        ? fmt(m.amount)
                        : `${m.amount >= 0 ? "+" : "-"}${fmt(Math.abs(m.amount))}`}
                  </span>
                  {!hidden && (
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      Solde {fmt(m.running)}
                    </span>
                  )}
                </div>
                {m.kind === "avance" && (
                  <div className="mt-2">
                    <MonthlyPositionChip
                      position={m.monthly_position ?? null}
                      createdAt={m.monthly_position_created_at ?? m.occurred_at}
                    />
                  </div>
                )}
                {m.is_external_creator && m.created_by_name && (
                  <div className="mt-2">
                    <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                      Effectué par {m.created_by_name}
                    </span>
                  </div>
                )}
                {role === "admin" && m.id.startsWith("tx-") && isRecuperationRef(m.reference) && (
                  <div className="mt-2">
                    <UndoRecuperationButton transactionId={m.id.slice(3)} label={m.reference} />
                  </div>
                )}
                {canTransfer && transferableOf(m.id) && (
                  <div className="mt-3 flex items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Checkbox
                        checked={selectedIds.includes(m.id)}
                        onCheckedChange={() => toggleSelected(m.id)}
                        aria-label="Sélectionner ce mouvement"
                      />
                      Sélectionner
                    </label>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setTransferMv(transferableOf(m.id))}
                    >
                      <ArrowRightLeft className="mr-1 h-3.5 w-3.5" />
                      Transférer
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {canTransfer && (
        <TransferTransactionDialog
          items={bulkItems}
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          onTransferred={() => {
            setSelectedIds([]);
            qc.invalidateQueries({ queryKey: ["caisse-journal", id] });
          }}
        />
      )}
      {canTransfer && (
        <TransferTransactionDialog
          transactionId={transferMv?.id ?? null}
          kind={transferMv?.kind ?? "transaction"}
          open={Boolean(transferMv)}
          onOpenChange={(v) => !v && setTransferMv(null)}
          onTransferred={() => qc.invalidateQueries({ queryKey: ["caisse-journal", id] })}
        />
      )}
    </DashboardShell>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">
        {label}
      </dt>
      <dd className="mt-1 break-words text-xs font-medium text-foreground sm:text-sm">{value}</dd>
    </div>
  );
}


function SummaryCard({
  label,
  value,
  tone = "neutral",
  emphasis = false,
  className = "",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "positive" | "negative";
  emphasis?: boolean;
  className?: string;
}) {
  const toneClass =
    tone === "positive"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "negative"
        ? "text-red-600 dark:text-red-400"
        : "text-foreground";
  return (
    <div className={`rounded-xl border border-border bg-card p-3 sm:p-4 ${className}`}>
      <div className="truncate text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">
        {label}
      </div>
      <div
        className={`mt-1 tabular-nums ${
          emphasis ? "text-sm font-bold sm:text-lg" : "text-sm font-semibold sm:text-base"
        } ${toneClass}`}
      >
        {value}
      </div>
    </div>
  );
}

