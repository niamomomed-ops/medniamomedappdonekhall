import { PrintLabel } from "@/components/PrintLabel";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Download, FileText, Lock, Plus, Printer, Unlock } from "lucide-react";
import jsPDF from "jspdf";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";
import autoTable from "jspdf-autotable";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { CloseCaisseButton } from "@/components/CloseCaisseButton";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import {
  listCaisses,
  openNewCaisse,
  runAutoCloseSweep,
  getCaisseJournal,
  reopenCaisse,
} from "@/lib/caisses.functions";
import { printJournalCaisse, buildBulkJournalPdf } from "@/lib/caisse-print";
import { ConfirmCodeField } from "@/components/ConfirmCodeField";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { useAgentFilter } from "@/hooks/useAgentFilter";
import { AgentFilterBadge } from "@/components/AgentFilterBadge";
import {
  SortableTableHead,
  sortByColumn,
  type ColumnSort,
} from "@/components/SortableTableHead";

export const Route = createFileRoute("/dashboard/caisses/")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <CaissesPage />
    </RoleGuard>
  ),
});

type Caisse = {
  id: string;
  opening_balance: number | null;
  closing_balance: number | null;
  status: "open" | "closed";
  opened_at: string | null;
  opened_by: string | null;
  closed_at: string | null;
  closed_by: string | null;
  auto_close_at: string | null;
  auto_closed: boolean | null;
  created_at: string;
  agent_id?: string | null;
  agent_name?: string | null;
  summary?: {
    opening_balance: number;
    encaissements: number;
    charges: number;
    expected_balance: number;
  };
};

// NB: jsPDF's default Helvetica renders U+202F (fr-FR narrow no-break space,
// used as the thousands separator) as "/", so "1 540,00" ends up as "1/540,00".
// Format without grouping in en-US to keep the PDF clean: "1540.00".
const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });

function CaissesPage() {
  const [desktopView, setDesktopView] = useDesktopView("caisses");
  const { role, session, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchList = useServerFn(listCaisses);
  const doOpen = useServerFn(openNewCaisse);
  const sweep = useServerFn(runAutoCloseSweep);
  const fetchJournal = useServerFn(getCaisseJournal);
  const doReopen = useServerFn(reopenCaisse);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const reopenMut = useMutation({
    mutationFn: (id: string) => doReopen({ data: { id } }),
    onSuccess: () => {
      toast.success("Caisse rouverte");
      qc.invalidateQueries({ queryKey: ["caisses"] });
      qc.invalidateQueries({ queryKey: ["open-caisse-summary"] });
      qc.invalidateQueries({ queryKey: ["all-open-caisses-summary"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handlePrintCaisse = async (caisseId: string) => {
    setPrintingId(caisseId);
    try {
      const journal = await fetchJournal({ data: { id: caisseId } });
      const res = await printJournalCaisse(journal as any);
      if (res.via === "browser") {
        toast.info("Imprimante A5 non configurée — PDF téléchargé.");
      } else {
        toast.success("Envoi à l'imprimante A5…");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPrintingId(null);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["caisses"],
    queryFn: () => fetchList(),
    enabled: !loading && !!session,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["caisses"] });

  // On mount: sweep due auto-closes, then notify on caisses we haven't acknowledged yet.
  useEffect(() => {
    if (loading || !session) return;
    let cancelled = false;
    (async () => {
      try {
        const closed = await sweep();
        if (cancelled) return;
        if (closed.length > 0) refresh();
        const lastSeen = Number(localStorage.getItem("autoCloseSeenAt") ?? 0);
        let maxSeen = lastSeen;
        for (const c of closed) {
          const t = new Date(c.closed_at).getTime();
          if (t > lastSeen) {
            const d = new Date(c.closed_at);
            toast.warning(
              `⚠️ La caisse du ${d.toLocaleDateString("fr-FR")} a été fermée automatiquement à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}. Pensez à vérifier le journal de caisse.`,
              { duration: 10000 },
            );
          }
          if (t > maxSeen) maxSeen = t;
        }
        if (maxSeen > lastSeen) {
          localStorage.setItem("autoCloseSeenAt", String(maxSeen));
        }
      } catch {
        /* ignore sweep failure */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, session]);

  const openMut = useMutation({
    mutationFn: (input: { opening_balance: number; auto_close_at: string | null }) =>
      doOpen({ data: input }),
    onSuccess: () => {
      toast.success("Caisse ouverte");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [addOpen, setAddOpen] = useState(false);

  const backTo = role ? ROLE_HOME[role] : "/dashboard/admin";
  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const isAdmin = role === "admin";
  const authReady = !loading && !!session;
  const allCaisses = (data as Caisse[] | undefined) ?? [];

  const { data: agents = [] } = useActiveAgents("agent_vente");
  const { selectedAgent, setSelectedAgent, clearFilter } = useAgentFilter("caisses");
  const selectedAgentName = useMemo(
    () => agents.find((a) => a.id === selectedAgent)?.name ?? null,
    [agents, selectedAgent],
  );

  const [periode, setPeriode] = useState<"tous" | "cette_semaine" | "ce_mois" | "personnalisee">("tous");
  const [dateDebut, setDateDebut] = useState<string>("");
  const [dateFin, setDateFin] = useState<string>("");
  const [ecartFilter, setEcartFilter] = useState<"tous" | "neg" | "pos">("tous");
  const [statutFilter, setStatutFilter] = useState<"tous" | "open" | "closed">("tous");
  const [sortieFilter, setSortieFilter] = useState<"tous" | "pos">("tous");
  type SortKey =
    | "opened_at"
    | "closed_at"
    | "opening_balance"
    | "encaissements"
    | "charges"
    | "expected_balance"
    | "closing_balance";
  const [colSort, setColSort] = useState<ColumnSort<SortKey>>(null);

  const temporalRange = useMemo<[Date, Date] | null>(() => {
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    if (periode === "cette_semaine") {
      const start = new Date(today);
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1;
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

  // Agents ayant déjà une caisse ouverte (réouverture interdite pour eux)
  const agentsWithOpenCaisse = useMemo(() => {
    const set = new Set<string>();
    for (const c of allCaisses) {
      if (c.status !== "open") continue;
      const owner = c.agent_id ?? c.opened_by;
      if (owner) set.add(owner);
    }
    return set;
  }, [allCaisses]);
  const isReopenBlocked = (c: Caisse) => {
    const owner = c.agent_id ?? c.opened_by;
    return owner != null && agentsWithOpenCaisse.has(owner);
  };

  const caisses = useMemo(() => {
    let rows = allCaisses;
    if (isAdmin && selectedAgent) {
      rows = rows.filter((c) => (c.agent_id ?? c.opened_by) === selectedAgent);
    }
    if (temporalRange) {
      rows = rows.filter((c) => {
        const ref = c.opened_at ?? c.created_at;
        if (!ref) return false;
        const d = new Date(ref);
        return d >= temporalRange[0] && d <= temporalRange[1];
      });
    }
    if (ecartFilter !== "tous") {
      rows = rows.filter((c) => {
        const s = c.summary ?? {
          opening_balance: Number(c.opening_balance ?? 0),
          encaissements: 0,
          charges: 0,
          expected_balance: Number(c.opening_balance ?? 0),
        };
        const finalBal = c.closing_balance != null ? Number(c.closing_balance) : null;
        const ecart =
          c.status === "closed" && finalBal != null ? finalBal - s.expected_balance : null;
        if (ecart == null) return false;
        if (ecartFilter === "neg") return ecart < -0.005;
        return ecart > 0.005;
      });
    }
    if (statutFilter !== "tous") {
      rows = rows.filter((c) => c.status === statutFilter);
    }
    if (sortieFilter === "pos") {
      rows = rows.filter((c) => {
        const s = c.summary ?? {
          opening_balance: Number(c.opening_balance ?? 0),
          encaissements: 0,
          charges: 0,
          expected_balance: Number(c.opening_balance ?? 0),
        };
        return s.charges > 0.005;
      });
    }
    if (colSort) {
      rows = sortByColumn(rows, colSort, (c, k) => {
        if (k === "opened_at" || k === "closed_at") return c[k] ?? "";
        if (k === "closing_balance") return c.closing_balance ?? null;
        const s = c.summary ?? {
          opening_balance: Number(c.opening_balance ?? 0),
          encaissements: 0,
          charges: 0,
          expected_balance: Number(c.opening_balance ?? 0),
        };
        return s[k as "opening_balance" | "encaissements" | "charges" | "expected_balance"];
      });
    }
    return rows;
  }, [allCaisses, isAdmin, selectedAgent, temporalRange, ecartFilter, statutFilter, sortieFilter, colSort]);

  const hasOpen = caisses.some((c) => c.status === "open");
  const { page, setPage, visible, total, pagerProps } = usePagination(caisses, [selectedAgent, periode, dateDebut, dateFin, ecartFilter, statutFilter, sortieFilter, colSort], { pageSizeKey: "caisses" });

  const recap = useMemo(() => {
    let encaisse = 0;
    let charges = 0;
    let finalTot = 0;
    for (const c of caisses) {
      const s = c.summary ?? {
        opening_balance: Number(c.opening_balance ?? 0),
        encaissements: 0,
        charges: 0,
        expected_balance: Number(c.opening_balance ?? 0),
      };
      encaisse += s.encaissements;
      charges += s.charges;
      const finalBal = c.closing_balance != null ? Number(c.closing_balance) : null;
      if (finalBal != null) finalTot += finalBal;
    }
    return { count: caisses.length, encaisse, charges, finalTot };
  }, [caisses]);

  const periodeLabel =
    periode === "tous"
      ? "Toutes périodes"
      : periode === "cette_semaine"
        ? "Cette semaine"
        : periode === "ce_mois"
          ? "Ce mois"
          : `Du ${dateDebut || "—"} au ${dateFin || "—"}`;

  const ecartLabel =
    ecartFilter === "tous"
      ? "Tous"
      : ecartFilter === "neg"
        ? "Écart négatif"
        : "Écart positif";

  const sortieLabel = sortieFilter === "pos" ? "Sortie positif" : "Tous";

  const buildRapportPdf = async (): Promise<jsPDF> => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const arabicOk = await ensureArabicFont(doc);
    const tableStyles = arabicOk ? { font: PDF_AR_FONT } : {};
    doc.setFontSize(16);
    doc.text(pdfText("Rapport caisses"), 14, 16);
    doc.setFontSize(10);
    const meta = [
      `Période : ${periodeLabel}`,
      `Écart : ${ecartLabel}`,
      `Sorties : ${sortieLabel}`,
      isAdmin ? `Agent : ${selectedAgentName ?? "Tous"}` : null,
    ]
      .filter(Boolean)
      .join("    ");
    doc.text(pdfText(meta), 14, 23);

    autoTable(doc, {
      startY: 28,
      head: pdfRows([["Récapitulatif", "Valeur"]]),
      body: pdfRows([
        ["Nombre de caisses", String(recap.count)],
        ["Total encaissé", fmt(recap.encaisse)],
        ["Sorties", fmt(recap.charges)],
        ["Solde final (cumul)", fmt(recap.finalTot)],
      ]),
      styles: { fontSize: 9, ...tableStyles },
      headStyles: { fillColor: [30, 41, 59], ...tableStyles },
      theme: "grid",
    });

    const rows = caisses.map((c) => {
      const s = c.summary ?? {
        opening_balance: Number(c.opening_balance ?? 0),
        encaissements: 0,
        charges: 0,
        expected_balance: Number(c.opening_balance ?? 0),
      };
      const finalBal = c.closing_balance != null ? Number(c.closing_balance) : null;
      const ecart =
        c.status === "closed" && finalBal != null ? finalBal - s.expected_balance : null;
      return [
        c.status === "open" ? "Ouverte" : c.auto_closed ? "Fermée (auto)" : "Fermée",
        c.agent_name ?? "—",
        c.opened_at ? new Date(c.opened_at).toLocaleString("fr-FR") : "—",
        c.closed_at ? new Date(c.closed_at).toLocaleString("fr-FR") : "—",
        fmt(s.opening_balance),
        fmt(s.encaissements),
        fmt(s.charges),
        fmt(s.expected_balance),
        finalBal != null ? fmt(finalBal) : "—",
        ecart == null ? "—" : `${ecart >= 0 ? "+" : ""}${fmt(ecart)}`,
      ];
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 6,
      head: pdfRows([[
        "Statut",
        isAdmin ? "Agent" : "—",
        "Ouverte",
        "Fermée",
        "Démarrage",
        "Encaissé",
        "Sorties",
        "Attendu",
        "Final",
        "Écart",
      ]]),
      body: pdfRows(rows),
      styles: { fontSize: 8, ...tableStyles },
      headStyles: { fillColor: [30, 41, 59], ...tableStyles },
      theme: "striped",
    });

    return doc;
  };

  const handleExportPdf = async () => {
    const doc = await buildRapportPdf();
    doc.save(`rapport-caisses-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const [exportingDetail, setExportingDetail] = useState(false);
  const handleExportDetaille = async () => {
    setExportingDetail(true);
    try {
      const journals = [] as any[];
      for (const c of caisses) {
        journals.push(await fetchJournal({ data: { id: c.id } }));
      }
      const doc = await buildBulkJournalPdf(journals);
      doc.save(`caisses-detaillees-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportingDetail(false);
    }
  };

  const [printingRapport, setPrintingRapport] = useState(false);
  const handlePrintRapport = async () => {
    setPrintingRapport(true);
    try {
      const doc = await buildRapportPdf();
      const { getPrinterForDocument, DOC_WIDTH_MM } = await import("@/lib/print/printer-config");
      const { connectQz, printPdfBase64, isQzAvailable } = await import("@/lib/print/qz-client");
      const printer = getPrinterForDocument("journal_caisse");
      if (printer && (await isQzAvailable())) {
        await connectQz();
        const dataUri = doc.output("datauristring");
        const base64 = dataUri.split(",")[1] ?? "";
        await printPdfBase64({
          printer,
          pdfBase64: base64,
          widthMm: DOC_WIDTH_MM.journal_caisse,
          marginMm: 5,
        });
        toast.success("Envoi à l'imprimante A5…");
      } else {
        doc.save(`rapport-caisses-${new Date().toISOString().slice(0, 10)}.pdf`);
        toast.info("Imprimante A5 non configurée — PDF téléchargé.");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPrintingRapport(false);
    }
  };

  return (
    <DashboardShell
      role={guardRole}
      title={isAdmin ? "Toutes les caisses" : "Mes caisses"}
      subtitle="Ouvrez, fermez et consultez les caisses du magasin."
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to={backTo}
          className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.preventDefault();
            navigate({ to: backTo });
          }}
        >
          <ArrowLeft className="mr-1 h-4 w-4" /> Retour
        </Link>
        {!isAdmin && (
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <Button
                disabled={!authReady || hasOpen}
                title={hasOpen ? "Une caisse est déjà ouverte" : undefined}
              >
                <Plus className="mr-2 h-4 w-4" /> Ouvrir une caisse
              </Button>
            </DialogTrigger>
            <OpenDialog
              submitting={openMut.isPending || !authReady}
              onSubmit={async (input) => {
                if (!authReady) {
                  toast.error("Session en cours de chargement");
                  return;
                }
                await openMut.mutateAsync(input);
                setAddOpen(false);
              }}
            />
          </Dialog>
        )}
      </div>

      {isAdmin && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Label className="text-xs">Agent :</Label>
          <select
            value={selectedAgent ?? ""}
            onChange={(e) => setSelectedAgent(e.target.value || null)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">Tous</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <AgentFilterBadge agentName={selectedAgentName} onClear={clearFilter} />
        </div>
      )}

      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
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
                    periode === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "tous" ? "Toutes" : s === "cette_semaine" ? "Cette semaine" : s === "ce_mois" ? "Ce mois" : "Plage personnalisée"}
                </button>
              ))}
            </div>
            {periode === "personnalisee" && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground">Du</span>
                  <DateField value={dateDebut} onChange={setDateDebut} className="w-44" />
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground">Au</span>
                  <DateField value={dateFin} onChange={setDateFin} className="w-44" />
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-row items-end gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Écart</span>
            <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
              {(["tous", "neg", "pos"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setEcartFilter(s)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    ecartFilter === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "tous" ? "Tous" : s === "neg" ? "Négatif" : "Positif"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Statut</span>
            <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
              {(["tous", "open", "closed"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatutFilter(s)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    statutFilter === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "tous" ? "Toutes" : s === "open" ? "Ouverte" : "Fermée"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Sorties</span>
          <div className="flex items-center gap-1 rounded-md border border-border p-0.5 w-fit">
            {(["tous", "pos"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSortieFilter(s)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  sortieFilter === s
                    ? "bg-red-600 text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s === "tous" ? "Tous" : "Sortie positif"}
              </button>
            ))}
          </div>
        </div>
      </div>


      <div className="mb-4 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="grid flex-1 grid-cols-4 gap-2 sm:gap-3">
            <div className="min-w-0">
              <p className="truncate text-[10px] sm:text-xs text-muted-foreground">Caisses</p>
              <p className="text-sm sm:text-lg font-semibold tabular-nums">{recap.count}</p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] sm:text-xs text-muted-foreground">Total encaissé</p>
              <p className="truncate text-sm sm:text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {fmt(recap.encaisse)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] sm:text-xs text-muted-foreground">Sorties</p>
              <p className="truncate text-sm sm:text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">
                {fmt(recap.charges)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] sm:text-xs text-muted-foreground">Solde final</p>
              <p className="truncate text-sm sm:text-lg font-semibold tabular-nums">{fmt(recap.finalTot)}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={recap.count === 0}
            >
              <Download className="mr-1 h-4 w-4" /> Export PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportDetaille}
              disabled={recap.count === 0 || exportingDetail}
            >
              <FileText className="mr-1 h-4 w-4" />
              {exportingDetail ? "Export…" : "Export détaillé"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrintRapport}
              disabled={recap.count === 0 || printingRapport}
            >
              <Printer className="mr-1 h-4 w-4" />
              {printingRapport ? "Impression…" : <PrintLabel />}
            </Button>
          </div>
        </div>
      </div>

      {hasOpen && (
        <p className="mb-4 text-xs text-muted-foreground">
          Une seule caisse peut être ouverte à la fois.
        </p>
      )}

      <Pagination {...pagerProps} className="mb-2 mt-0" />

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "lg:block" : ""}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Statut</TableHead>
              {isAdmin && <TableHead>Agent</TableHead>}
              <SortableTableHead sortKey="opening_balance" currentSort={colSort} onSortChange={setColSort} align="right">
                Solde démarrage
              </SortableTableHead>
              <SortableTableHead sortKey="encaissements" currentSort={colSort} onSortChange={setColSort} align="right">
                Encaissé
              </SortableTableHead>
              <SortableTableHead sortKey="charges" currentSort={colSort} onSortChange={setColSort} align="right">
                Sorties
              </SortableTableHead>
              <SortableTableHead sortKey="expected_balance" currentSort={colSort} onSortChange={setColSort} align="right">
                Solde attendu
              </SortableTableHead>
              <SortableTableHead sortKey="closing_balance" currentSort={colSort} onSortChange={setColSort} align="right">
                Solde final
              </SortableTableHead>
              <TableHead className="text-right">Écart</TableHead>
              <SortableTableHead sortKey="opened_at" currentSort={colSort} onSortChange={setColSort}>
                Ouverte
              </SortableTableHead>
              <SortableTableHead sortKey="closed_at" currentSort={colSort} onSortChange={setColSort}>
                Fermée
              </SortableTableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={isAdmin ? 12 : 11} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && caisses.length === 0 && (
              <TableRow>
                <TableCell colSpan={isAdmin ? 12 : 11} className="text-center text-muted-foreground">
                  Aucune caisse.
                </TableCell>
              </TableRow>
            )}
            {visible.map((c) => {
              const s = c.summary ?? {
                opening_balance: Number(c.opening_balance ?? 0),
                encaissements: 0,
                charges: 0,
                expected_balance: Number(c.opening_balance ?? 0),
              };
              const isClosed = c.status === "closed";
              const finalBal = c.closing_balance != null ? Number(c.closing_balance) : null;
              const ecart = isClosed && finalBal != null ? finalBal - s.expected_balance : null;
              const ecartZero = ecart != null && Math.abs(ecart) < 0.005;

              return (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {c.status === "open" ? (
                        <Badge>Ouverte</Badge>
                      ) : (
                        <Badge variant="secondary">Fermée</Badge>
                      )}
                      {c.status === "closed" && c.auto_closed && (
                        <Badge
                          variant="outline"
                          className="border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300"
                        >
                          Fermeture auto
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="text-sm">
                      {c.agent_name ?? <span className="text-muted-foreground">Non assignée</span>}
                    </TableCell>
                  )}
                  <TableCell className="text-right font-medium">{fmt(s.opening_balance)}</TableCell>
                  <TableCell className="text-right font-medium text-emerald-600 dark:text-emerald-400">
                    + {fmt(s.encaissements)}
                  </TableCell>
                  <TableCell className="text-right font-medium text-red-600 dark:text-red-400">
                    - {fmt(s.charges)}
                  </TableCell>
                  <TableCell className="text-right font-semibold">{fmt(s.expected_balance)}</TableCell>
                  <TableCell className="text-right font-medium">
                    {isClosed && finalBal != null ? fmt(finalBal) : "—"}
                  </TableCell>
                  <TableCell
                    className={
                      ecart == null
                        ? "text-right text-muted-foreground"
                        : ecartZero
                          ? "text-right font-semibold text-emerald-600 dark:text-emerald-400"
                          : "text-right font-bold text-red-600 dark:text-red-400"
                    }
                  >
                    {ecart == null ? "—" : `${ecart >= 0 ? "+" : ""}${fmt(ecart)}`}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {c.opened_at ? new Date(c.opened_at).toLocaleString("fr-FR") : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {c.closed_at ? new Date(c.closed_at).toLocaleString("fr-FR") : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link to="/dashboard/caisses/$id" params={{ id: c.id }}>
                          <FileText className="mr-1 h-3.5 w-3.5" /> Journal
                        </Link>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={printingId === c.id}
                        onClick={() => handlePrintCaisse(c.id)}
                        title="Imprimer le journal (A5)"
                      >
                        <Printer className="mr-1 h-3.5 w-3.5" />
                        {printingId === c.id ? "…" : <PrintLabel />}
                      </Button>
                      {c.status === "open" && !isAdmin && (
                        <CloseCaisseButton
                          summary={{ id: c.id, ...s }}
                          trigger={
                            <Button size="sm" variant="outline" disabled={!authReady}>
                              <Lock className="mr-1 h-3.5 w-3.5" /> Fermer
                            </Button>
                          }
                        />
                      )}
                      {c.status === "closed" && isAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                          disabled={reopenMut.isPending || isReopenBlocked(c)}
                          title={isReopenBlocked(c) ? "Cet agent a déjà une caisse ouverte" : undefined}
                          onClick={() => {
                            if (window.confirm("Réouvrir cette caisse ? Elle redeviendra modifiable.")) {
                              reopenMut.mutate(c.id);
                            }
                          }}
                        >
                          <Unlock className="mr-1 h-3.5 w-3.5" /> Réouvrir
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
        {!isLoading && caisses.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune caisse.
          </div>
        )}
        {visible.map((c) => {
          const s = c.summary ?? {
            opening_balance: Number(c.opening_balance ?? 0),
            encaissements: 0,
            charges: 0,
            expected_balance: Number(c.opening_balance ?? 0),
          };
          const isClosed = c.status === "closed";
          const finalBal = c.closing_balance != null ? Number(c.closing_balance) : null;
          const ecart = isClosed && finalBal != null ? finalBal - s.expected_balance : null;
          const ecartZero = ecart != null && Math.abs(ecart) < 0.005;
          return (
            <div key={c.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                {c.status === "open" ? <Badge>Ouverte</Badge> : <Badge variant="secondary">Fermée</Badge>}
                {c.status === "closed" && c.auto_closed && (
                  <Badge variant="outline" className="border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300">
                    Fermeture auto
                  </Badge>
                )}
                {isAdmin && (
                  <span className="text-xs text-muted-foreground">
                    · {c.agent_name ?? "Non assignée"}
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div className="flex justify-between"><span className="text-muted-foreground">Démarrage</span><span className="font-medium tabular-nums">{fmt(s.opening_balance)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Attendu</span><span className="font-semibold tabular-nums">{fmt(s.expected_balance)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Encaissé</span><span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">+ {fmt(s.encaissements)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Sorties</span><span className="font-medium tabular-nums text-red-600 dark:text-red-400">- {fmt(s.charges)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Final</span><span className="font-medium tabular-nums">{isClosed && finalBal != null ? fmt(finalBal) : "—"}</span></div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Écart</span>
                  <span className={`tabular-nums ${ecart == null ? "text-muted-foreground" : ecartZero ? "font-semibold text-emerald-600 dark:text-emerald-400" : "font-bold text-red-600 dark:text-red-400"}`}>
                    {ecart == null ? "—" : `${ecart >= 0 ? "+" : ""}${fmt(ecart)}`}
                  </span>
                </div>
              </div>
              <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                <p>Ouverte : {c.opened_at ? new Date(c.opened_at).toLocaleString("fr-FR") : "—"}</p>
                <p>Fermée : {c.closed_at ? new Date(c.closed_at).toLocaleString("fr-FR") : "—"}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link to="/dashboard/caisses/$id" params={{ id: c.id }}>
                    <FileText className="mr-1 h-3.5 w-3.5" /> Journal
                  </Link>
                </Button>
                <Button size="sm" variant="outline" disabled={printingId === c.id} onClick={() => handlePrintCaisse(c.id)}>
                  <Printer className="mr-1 h-3.5 w-3.5" />
                  {printingId === c.id ? "…" : <PrintLabel />}
                </Button>
                {c.status === "open" && !isAdmin && (
                  <CloseCaisseButton
                    summary={{ id: c.id, ...s }}
                    trigger={
                      <Button size="sm" variant="outline" disabled={!authReady}>
                        <Lock className="mr-1 h-3.5 w-3.5" /> Fermer
                      </Button>
                    }
                  />
                )}
                {c.status === "closed" && isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                    disabled={reopenMut.isPending || isReopenBlocked(c)}
                    title={isReopenBlocked(c) ? "Cet agent a déjà une caisse ouverte" : undefined}
                    onClick={() => {
                      if (window.confirm("Réouvrir cette caisse ?")) reopenMut.mutate(c.id);
                    }}
                  >
                    <Unlock className="mr-1 h-3.5 w-3.5" /> Réouvrir
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>


      <Pagination
        {...pagerProps}
      />
    </DashboardShell>
  );
}

function OpenDialog({
  onSubmit,
  submitting,
}: {
  onSubmit: (input: { opening_balance: number; auto_close_at: string | null }) => Promise<void>;
  submitting: boolean;
}) {
  const [amount, setAmount] = useState("");
  const [autoClose, setAutoClose] = useState(true);
  const [closeTime, setCloseTime] = useState("23:59");
  const [confirmValid, setConfirmValid] = useState(false);
  const amountNum = Number(amount);
  const amountValid = amount !== "" && Number.isFinite(amountNum) && amountNum >= 0;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Ouvrir une caisse</DialogTitle>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const n = Number(amount);
          if (!Number.isFinite(n) || n < 0) {
            toast.error("Montant invalide");
            return;
          }
          let autoCloseAt: string | null = null;
          if (autoClose) {
            const [hh, mm] = closeTime.split(":").map((s) => Number(s));
            if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
              toast.error("Heure invalide");
              return;
            }
            const d = new Date();
            d.setHours(hh, mm, 0, 0);
            // If the chosen time has already passed today, schedule for tomorrow.
            if (d.getTime() <= Date.now()) {
              d.setDate(d.getDate() + 1);
            }
            autoCloseAt = d.toISOString();
          }
          await onSubmit({ opening_balance: n, auto_close_at: autoCloseAt });
          setAmount("");
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="opening-balance">Solde de démarrage</Label>
          <Input
            id="opening-balance"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            placeholder="0.00"
            autoFocus
          />
        </div>
        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="auto-close" className="cursor-pointer">
                Activer l'auto-fermeture
              </Label>
              <p className="text-xs text-muted-foreground">
                Filet de sécurité : la caisse se fermera seule à l'heure indiquée.
              </p>
            </div>
            <Switch id="auto-close" checked={autoClose} onCheckedChange={setAutoClose} />
          </div>
          {autoClose && (
            <div className="space-y-2">
              <Label htmlFor="close-time">Heure de fermeture automatique</Label>
              <Input
                id="close-time"
                type="time"
                value={closeTime}
                onChange={(e) => setCloseTime(e.target.value)}
                required
              />
            </div>
          )}
        </div>
        {amountValid && (
          <ConfirmCodeField amount={amountNum} onValidChange={setConfirmValid} />
        )}
        <DialogFooter>
          <Button type="submit" disabled={submitting || !amountValid || !confirmValid}>
            {submitting ? "Ouverture…" : "Ouvrir la caisse"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}