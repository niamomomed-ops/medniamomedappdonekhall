import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from "recharts";
import {
  Wrench,
  AlertTriangle,
  CheckCircle2,
  
  Download,
  FileText,
} from "lucide-react";
import jsPDF from "jspdf";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";
import autoTable from "jspdf-autotable";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";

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
import {
  getMontageStats,
  listMontageAgents,
} from "@/lib/montage-stats.functions";
import { TYPE_LABELS, CASSE_EYE_LABELS } from "@/lib/commande-labels";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useAuth } from "@/lib/auth";


export const Route = createFileRoute("/dashboard/mes-stats")({
  component: () => (
    <RoleGuard allow={["agent_montage", "admin"]}>
      <MesStatsPage />
    </RoleGuard>
  ),
});

type PeriodPreset = "today" | "week" | "month" | "custom";
type Granularity = "day" | "week" | "month";

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function startOfWeek(d: Date) {
  const x = startOfDay(d);
  const day = (x.getDay() + 6) % 7; // monday=0
  x.setDate(x.getDate() - day);
  return x;
}
function startOfMonth(d: Date) {
  const x = startOfDay(d);
  x.setDate(1);
  return x;
}
const normalizeStats = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function fmtDateInput(d: Date) {
  return d.toISOString().slice(0, 10);
}
function fmtDateTime(s: string) {
  return new Date(s).toLocaleString("fr-FR");
}
function bucketKey(d: Date, g: Granularity) {
  if (g === "day") return d.toISOString().slice(0, 10);
  if (g === "month") return d.toISOString().slice(0, 7);
  const sow = startOfWeek(d);
  return sow.toISOString().slice(0, 10);
}

function MesStatsPage() {
  const { role } = useAuth();
  const isAdmin = role === "admin";

  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [agentFilter, setAgentFilter] = useState<string>("tous"); // 'tous' or uuid
  const [typeFilter, setTypeFilter] = useState<string>("tous");
  const [typeChips, setTypeChips] = useState<Set<string>>(new Set());
  const [searchQ, setSearchQ] = useState("");

  const today = useMemo(() => new Date(), []);
  const [customFrom, setCustomFrom] = useState(fmtDateInput(startOfMonth(today)));
  const [customTo, setCustomTo] = useState(fmtDateInput(today));

  const { from, to } = useMemo(() => {
    if (preset === "today")
      return { from: startOfDay(today), to: endOfDay(today) };
    if (preset === "week")
      return { from: startOfWeek(today), to: endOfDay(today) };
    if (preset === "month")
      return { from: startOfMonth(today), to: endOfDay(today) };
    return {
      from: startOfDay(new Date(customFrom)),
      to: endOfDay(new Date(customTo)),
    };
  }, [preset, customFrom, customTo, today]);

  const fetcher = useServerFn(getMontageStats);
  const agentIdParam = isAdmin && agentFilter !== "tous" ? agentFilter : null;
  const { data, isLoading } = useQuery({
    queryKey: [
      "montage-stats",
      from.toISOString(),
      to.toISOString(),
      isAdmin ? agentFilter : "self",
    ],
    queryFn: () =>
      fetcher({
        data: {
          from: from.toISOString(),
          to: to.toISOString(),
          agentId: agentIdParam,
        },
      }),
  });

  const fetchAgents = useServerFn(listMontageAgents);
  const { data: agents } = useQuery({
    queryKey: ["montage-agents-list"],
    queryFn: () => fetchAgents(),
    enabled: isAdmin,
  });

  const stats = useMemo(() => {
    if (!data) return null;
    const { myHistory, commandes, allHistory } = data;
    const cmdMap = new Map<string, any>(commandes.map((c: any) => [c.id, c]));

    // Dédup: une seule entrée par commande (la plus récente de la période)
    const keepLatest = (entries: any[]) => {
      const m = new Map<string, any>();
      const counts = new Map<string, number>();
      entries.forEach((e: any) => {
        counts.set(e.commande_id, (counts.get(e.commande_id) ?? 0) + 1);
        const cur = m.get(e.commande_id);
        if (
          !cur ||
          new Date(e.changed_at).getTime() > new Date(cur.changed_at).getTime()
        )
          m.set(e.commande_id, e);
      });
      return { list: Array.from(m.values()), counts };
    };

    const finalizedAll = myHistory.filter(
      (h: any) => h.new_status === "finalise",
    );
    const casseAll = myHistory.filter(
      (h: any) => h.new_status === "casse_montage",
    );
    const { list: finalizedEntries, counts: finalizedCounts } =
      keepLatest(finalizedAll);
    const { list: casseEntries } = keepLatest(casseAll);
    const finalized = finalizedEntries.length;
    const casses = casseEntries.length;
    const recues = new Set(myHistory.map((h: any) => h.commande_id)).size;
    const taux = recues > 0 ? Math.round((finalized / recues) * 100) : 0;

    // Délai moyen : dernier verre_recu précédant la finalisation retenue
    let totalMs = 0;
    let delayCount = 0;
    finalizedEntries.forEach((f: any) => {
      const fin = new Date(f.changed_at).getTime();
      const recu = allHistory
        .filter(
          (h: any) =>
            h.commande_id === f.commande_id && h.new_status === "verre_recu",
        )
        .map((h: any) => new Date(h.changed_at).getTime())
        .filter((t: number) => t < fin)
        .sort((a: number, b: number) => b - a)[0];
      if (recu) {
        if (fin > recu) {
          totalMs += fin - recu;
          delayCount++;
        }
      }
    });

    const avgHours =
      delayCount > 0 ? totalMs / delayCount / (1000 * 60 * 60) : 0;
    const delayLabel =
      avgHours >= 48
        ? `${(avgHours / 24).toFixed(1)} j`
        : `${avgHours.toFixed(1)} h`;

    // Time series: finalized & casses bucketed
    const bucketsMap = new Map<string, { fin: number; casse: number }>();
    finalizedEntries.forEach((f: any) => {
      const k = bucketKey(new Date(f.changed_at), granularity);
      const cur = bucketsMap.get(k) ?? { fin: 0, casse: 0 };
      cur.fin++;
      bucketsMap.set(k, cur);
    });
    casseEntries.forEach((c: any) => {
      const k = bucketKey(new Date(c.changed_at), granularity);
      const cur = bucketsMap.get(k) ?? { fin: 0, casse: 0 };
      cur.casse++;
      bucketsMap.set(k, cur);
    });
    const series = Array.from(bucketsMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => ({ bucket: k, finalise: v.fin, casse: v.casse }));

    // Pie by type
    const typeMap = new Map<string, number>();
    finalizedEntries.forEach((f: any) => {
      const c = cmdMap.get(f.commande_id);
      const t = c?.type ?? "autre";
      typeMap.set(t, (typeMap.get(t) ?? 0) + 1);
    });
    const pie = Array.from(typeMap.entries()).map(([type, value]) => ({
      name: TYPE_LABELS[type] ?? type,
      value,
    }));

    // Table rows
    const casseByCmd = new Map<string, string>();
    casseEntries.forEach((c: any) => {
      const cmd = cmdMap.get(c.commande_id);
      if (cmd?.casse_eye)
        casseByCmd.set(c.commande_id, CASSE_EYE_LABELS[cmd.casse_eye] ?? cmd.casse_eye);
    });

    const rows = finalizedEntries
      .map((f: any) => {
        const c = cmdMap.get(f.commande_id);
        return {
          id: f.id,
          numero: c?.numero_commande ?? "—",
          monthly_position: c?.monthly_position ?? null,
          created_at: c?.created_at ?? null,

          client: c?.clients?.nom_complet ?? "—",
          telephone: c?.clients?.telephone ?? null,
          whatsapp: c?.clients?.whatsapp ?? null,
          typeKey: c?.type ?? "autre",
          type: TYPE_LABELS[c?.type] ?? c?.type ?? "—",
          finalizedAt: f.changed_at,
          casse: casseByCmd.get(f.commande_id) ?? "Non",
          repeats: finalizedCounts.get(f.commande_id) ?? 1,


        };
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.finalizedAt).getTime() -
          new Date(a.finalizedAt).getTime(),
      );

    return {
      kpis: { finalized, casses, taux, delayLabel },
      series,
      pie,
      rows,
    };
  }, [data, granularity]);

  // Filtre par type de commande (tableau)
  const typeOptions = useMemo(() => {
    const set = new Map<string, string>();
    // Tous les types connus sont toujours proposés (même sans commande).
    Object.entries(TYPE_LABELS).forEach(([k, label]) => set.set(k, label));
    (stats?.rows ?? []).forEach((r: any) => set.set(r.typeKey, r.type));
    return Array.from(set.entries()).sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [stats]);


  const tableRows = useMemo(() => {
    let rows = stats?.rows ?? [];
    if (typeChips.size > 0)
      rows = rows.filter((r: any) => typeChips.has(r.typeKey));
    const q = normalizeStats(searchQ.trim());
    const digits = searchQ.replace(/\D/g, "");
    if (q) {
      rows = rows.filter((r: any) => {
        const hay = [r.numero, r.client, r.telephone, r.whatsapp]
          .filter(Boolean)
          .map((v: any) => normalizeStats(String(v)))
          .join(" | ");
        if (hay.includes(q)) return true;
        if (digits.length >= 3) {
          const hayD = [r.telephone, r.whatsapp, r.numero]
            .filter(Boolean)
            .map((v: any) => String(v).replace(/\D/g, ""))
            .join(" | ");
          if (hayD.includes(digits)) return true;
        }
        return false;
      });
    }
    return rows;
  }, [stats, typeChips, searchQ]);

  const chipCounts = useMemo(() => {
    const m = new Map<string, number>();
    (stats?.rows ?? []).forEach((r: any) =>
      m.set(r.typeKey, (m.get(r.typeKey) ?? 0) + 1),
    );
    return m;
  }, [stats]);

  const { page, setPage, visible, total } = usePagination(tableRows, [
    Array.from(typeChips).sort().join(","),
    searchQ,
    preset,
    customFrom,
    customTo,
    agentFilter,
  ], { syncUrl: false });



  const agentLabel = useMemo(() => {
    if (!isAdmin) return "moi";
    if (agentFilter === "tous") return "TousAgents";
    const a = (agents ?? []).find((x: any) => x.id === agentFilter);
    return a?.name?.replace(/\s+/g, "_") ?? "Agent";
  }, [isAdmin, agentFilter, agents]);

  const titleText = isAdmin ? "Stats agents montage" : "Mes Stats";
  const pdfTitle = isAdmin
    ? agentFilter === "tous"
      ? "Stats — Tous les agents montage"
      : `Stats — ${(agents ?? []).find((x: any) => x.id === agentFilter)?.name ?? "Agent"}`
    : "Mes Stats — Agent montage";
  const fileBase = isAdmin ? `stats-${agentLabel}` : "mes-stats";

  const handleExportCSV = () => {
    if (!stats) return;
    const header = ["N° commande", "Client", "Type", "Date finalisé", "Casse"];
    const lines = [
      header.join(","),
      ...tableRows.map((r: any) =>
        [r.numero, r.client, r.type, fmtDateTime(r.finalizedAt), r.casse]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}-${fmtDateInput(from)}_${fmtDateInput(to)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toAscii = (s: string) => pdfText(s);

  const handleExportPDF = async () => {
    if (!stats) return;
    const doc = new jsPDF();
    const arabicOk = await ensureArabicFont(doc);
    const tableStyles = arabicOk ? { font: PDF_AR_FONT } : {};
    doc.setFontSize(16);
    doc.text(toAscii(pdfTitle), 14, 18);
    doc.setFontSize(10);
    doc.text(
      toAscii(`Période : ${fmtDateInput(from)} → ${fmtDateInput(to)}`),
      14,
      26,
    );
    doc.setFontSize(11);
    const kpis = [
      ["Commandes traitees", String(stats.kpis.finalized)],
      ["Casses declarees", String(stats.kpis.casses)],
      ["Taux de reussite", `${stats.kpis.taux} %`],
    ];
    autoTable(doc, {
      head: pdfRows([["Indicateur", "Valeur"]]),
      body: pdfRows(kpis),
      startY: 32,
      theme: "grid",
      styles: { ...tableStyles },
      headStyles: { ...tableStyles },
    });

    // Récap par type de vision
    const totalTypes = stats.pie.reduce((s: number, r: any) => s + r.value, 0);
    const typeRows = stats.pie
      .slice()
      .sort((a: any, b: any) => b.value - a.value)
      .map((r: any) => [
        toAscii(String(r.name)),
        String(r.value),
        totalTypes > 0 ? `${Math.round((r.value / totalTypes) * 100)} %` : "0 %",
      ]);
    if (totalTypes > 0) {
      typeRows.push(["Total", String(totalTypes), "100 %"]);
    }
    autoTable(doc, {
      head: pdfRows([["Type de vision", "Nombre", "Part"]]),
      body: pdfRows(typeRows),
      startY: (doc as any).lastAutoTable.finalY + 10,
      theme: "grid",
      styles: { fontSize: 9, ...tableStyles },
      headStyles: { ...tableStyles },
      foot: undefined,
    });

    autoTable(doc, {
      head: pdfRows([["N commande", "Client", "Type", "Date finalisé", "Casse"]]),
      body: tableRows.map((r: any) => [
        toAscii(String(r.numero ?? "")),
        toAscii(String(r.client ?? "")),
        toAscii(String(r.type ?? "")),
        toAscii(fmtDateTime(r.finalizedAt)),
        toAscii(String(r.casse ?? "")),
      ]),
      startY: (doc as any).lastAutoTable.finalY + 10,
      styles: { fontSize: 9, ...tableStyles },
      headStyles: { ...tableStyles },
    });

    const safeFileBase = fileBase
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .replace(/_+/g, "_");
    doc.save(`${safeFileBase}-${fmtDateInput(from)}_${fmtDateInput(to)}.pdf`);
  };


  const PIE_COLORS = [
    "hsl(var(--primary))",
    "#f59e0b",
    "#10b981",
    "#6366f1",
    "#ec4899",
    "#06b6d4",
  ];

  const empty = stats && stats.kpis.finalized === 0 && stats.kpis.casses === 0;

  return (
    <DashboardShell
      role={isAdmin ? "admin" : "agent_montage"}
      title={titleText}
      subtitle={
        isAdmin
          ? "Suivi global de l'activité des agents de montage."
          : "Suivez vos performances et votre activité de montage."
      }
      accent={isAdmin ? "bg-primary" : "bg-amber-500"}
    >
      {/* Filters */}
      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["today", "Aujourd'hui"],
              ["week", "Cette semaine"],
              ["month", "Ce mois-ci"],
              ["custom", "Personnalisée"],
            ] as const
          ).map(([k, label]) => (
            <Button
              key={k}
              size="sm"
              variant={preset === k ? "default" : "outline"}
              onClick={() => setPreset(k)}
            >
              {label}
            </Button>
          ))}
        </div>

        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label className="text-xs">Du</Label>
              <DateField
                value={customFrom}
                onChange={setCustomFrom}
                className="w-48"
              />
            </div>
            <div>
              <Label className="text-xs">Au</Label>
              <DateField
                value={customTo}
                onChange={setCustomTo}
                className="w-48"
              />
            </div>
          </div>
        )}

        {isAdmin && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Agent</span>
            <Select value={agentFilter} onValueChange={setAgentFilter}>
              <SelectTrigger className="h-9 w-56">
                <SelectValue placeholder="Tous les agents montage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Tous les agents montage</SelectItem>
                {(agents ?? []).map((a: any) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Granularité</span>
          {(
            [
              ["day", "Jour"],
              ["week", "Semaine"],
              ["month", "Mois"],
            ] as const
          ).map(([k, label]) => (
            <Button
              key={k}
              size="sm"
              variant={granularity === k ? "default" : "outline"}
              onClick={() => setGranularity(k)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          Chargement…
        </div>
      )}

      {!isLoading && empty && (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
          <p className="text-base font-medium">
            Aucune activité sur cette période
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Continuez sur votre lancée — vos prochaines commandes apparaîtront ici.
          </p>
        </div>
      )}

      {!isLoading && stats && !empty && (
        <>
          {/* KPI cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={Wrench}
              label="Commandes traitées"
              value={String(stats.kpis.finalized)}
              desc={isAdmin ? "Finalisées sur la période" : "Finalisées par vous"}
            />
            <KpiCard
              icon={AlertTriangle}
              label="Casses déclarées"
              value={String(stats.kpis.casses)}
              desc="Sur la période"
              accent="text-red-600"
            />
            <KpiCard
              icon={CheckCircle2}
              label="Taux de réussite"
              value={`${stats.kpis.taux} %`}
              desc="Finalisées / Reçues"
            />
          </div>

          {/* Charts */}
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <ChartCard title="Évolution des commandes traitées">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={stats.series}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="bucket" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="finalise"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    name="Finalisées"
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Casses déclarées dans le temps">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={stats.series}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="bucket" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="casse" fill="#ef4444" name="Casses" />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Répartition par type de vision" className="lg:col-span-2">
              {stats.pie.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Aucune commande finalisée
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie
                      data={stats.pie}
                      dataKey="value"
                      nameKey="name"
                      outerRadius={100}
                      label
                    >
                      {stats.pie.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>

          {/* Table + exports */}
          <div className="mt-6 rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <h3 className="text-sm font-semibold">
                Commandes traitées ({tableRows.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Rechercher (nom, téléphone, n° commande)"
                  className="h-9 w-full sm:w-72"
                />
                <Button size="sm" onClick={handleExportPDF}>
                  <FileText className="mr-2 h-4 w-4" /> PDF
                </Button>
              </div>

              <div className="flex w-full flex-wrap items-center gap-2">
                {typeOptions.map(([k, label]) => {
                  const active = typeChips.has(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() =>
                        setTypeChips((prev) => {
                          const next = new Set(prev);
                          if (next.has(k)) next.delete(k);
                          else next.add(k);
                          return next;
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {label} ({chipCounts.get(k) ?? 0})
                    </button>
                  );
                })}
                {typeChips.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setTypeChips(new Set())}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    Effacer
                  </button>
                )}
              </div>

            </div>

            <div className="px-3 pt-3">
              <Pagination
                currentPage={page}
                totalItems={total}
                pageSize={10}
                onPageChange={setPage}
              />
            </div>

            {/* Mobile : cartes */}
            <div className="space-y-3 p-3 md:hidden">
              {visible.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Aucune commande finalisée sur la période
                </p>
              ) : (
                visible.map((r: any) => (

                  <div
                    key={r.id}
                    className="rounded-lg border border-border bg-background p-3 shadow-sm"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="font-semibold">{r.numero}</span>
                        {r.repeats > 1 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                            refaite ×{r.repeats}
                          </span>
                        )}
                        <MonthlyPositionChip
                          position={r.monthly_position}
                          createdAt={r.created_at}
                        />

                      </div>
                      <span
                        className={
                          "shrink-0 rounded-full px-2 py-0.5 text-xs " +
                          (r.casse === "Non"
                            ? "bg-muted text-muted-foreground"
                            : "bg-destructive/10 font-medium text-destructive")
                        }
                      >
                        Casse : {r.casse}
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm font-medium">{r.client}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{r.type}</span>
                      <span>{fmtDateTime(r.finalizedAt)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden p-2 md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N° commande</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Type de vision</TableHead>
                    <TableHead>Date finalisé</TableHead>
                    <TableHead>Casse</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-6 text-center text-sm text-muted-foreground"
                      >
                        Aucune commande finalisée sur la période
                      </TableCell>
                    </TableRow>
                  ) : (
                    visible.map((r: any) => (

                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{r.numero}</span>
                            {r.repeats > 1 && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                                refaite ×{r.repeats}
                              </span>
                            )}
                            <MonthlyPositionChip
                              position={r.monthly_position}
                              createdAt={r.created_at}
                            />

                          </div>
                        </TableCell>

                        <TableCell>{r.client}</TableCell>
                        <TableCell>{r.type}</TableCell>
                        <TableCell>{fmtDateTime(r.finalizedAt)}</TableCell>
                        <TableCell
                          className={
                            r.casse === "Non" ? "" : "text-red-600 font-medium"
                          }
                        >
                          {r.casse}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="px-3 pb-3">
              <Pagination
                currentPage={page}
                totalItems={total}
                pageSize={10}
                onPageChange={setPage}
              />
            </div>
          </div>

        </>
      )}
    </DashboardShell>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  desc,
  accent,
}: {
  icon: any;
  label: string;
  value: string;
  desc: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <Icon className={`h-5 w-5 ${accent ?? "text-muted-foreground"}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="mt-4 text-2xl font-semibold text-card-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{desc}</p>
    </div>
  );
}

function ChartCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-border bg-card p-4 ${className ?? ""}`}>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}
