import { useMemo, useRef, useState } from "react";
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
  ShoppingCart,
  Download,
  CheckCircle2,
  Clock,
  Trash2,
  AlertTriangle,
  Copy,
  FileSpreadsheet,
  FileText,
  TrendingUp,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import jsPDF from "jspdf";
import html2canvas from "html2canvas-pro";
import { getCommandesStats } from "@/lib/commandes-stats.functions";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { STATUS_LABELS, TYPE_LABELS } from "@/lib/commande-labels";
import { AddonGuard } from "@/components/AddonGuard";

export const Route = createFileRoute("/dashboard/admin/commandes-stats")({
  component: GuardedCommandesStatsPage,
});

function GuardedCommandesStatsPage() {
  return (
    <AddonGuard addon="stats_commandes" fallback="/dashboard/admin">
      <CommandesStatsPage />
    </AddonGuard>
  );
}

type Preset = "today" | "week" | "month" | "last-month" | "year" | "custom";

function fmtDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}
function fmtMoney(n: number) {
  return `${new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)} DH`;
}
function fmtDayShort(iso: string) {
  const [_, m, d] = iso.split("-");
  return `${d}/${m}`;
}

const STATUS_COLORS_HEX: Record<string, string> = {
  commande_creee: "#64748b",
  verre_commande: "#3b82f6",
  reception_partielle: "#0ea5e9",
  verre_recu: "#06b6d4",
  en_montage: "#f59e0b",
  casse_montage: "#ef4444",
  reclamation: "#dc2626",
  finalise: "#8b5cf6",
  en_reception: "#6366f1",
  livree: "#10b981",
};

function CommandesStatsPage() {
  const today = useMemo(() => new Date(), []);
  const [preset, setPreset] = useState<Preset>("month");
  const [agentId, setAgentId] = useState<string>("all");
  const { data: agents = [] } = useActiveAgents("agent_vente");
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date(today);
    d.setDate(1);
    return fmtDate(d);
  });
  const [customTo, setCustomTo] = useState(fmtDate(today));

  const { from, to } = useMemo(() => {
    const now = new Date(today);
    const t = fmtDate(now);
    if (preset === "today") return { from: t, to: t };
    if (preset === "week") return { from: fmtDate(startOfWeek(now)), to: t };
    if (preset === "month") {
      const s = new Date(now);
      s.setDate(1);
      return { from: fmtDate(s), to: t };
    }
    if (preset === "last-month") {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: fmtDate(s), to: fmtDate(e) };
    }
    if (preset === "year") {
      const s = new Date(now.getFullYear(), 0, 1);
      return { from: fmtDate(s), to: t };
    }
    return { from: customFrom, to: customTo };
  }, [preset, customFrom, customTo, today]);

  const fetchStats = useServerFn(getCommandesStats);
  const agentArg = agentId === "all" ? null : agentId;
  const { data, isLoading } = useQuery({
    queryKey: ["commandes-stats", from, to, agentArg],
    queryFn: () => fetchStats({ data: { from, to, agentId: agentArg } }),
  });

  const chartData = useMemo(
    () => (data?.buckets ?? []).map((b) => ({ ...b })),
    [data],
  );

  const statusPie = useMemo(
    () =>
      (data?.byStatus ?? []).map((s) => ({
        name: STATUS_LABELS[s.status as keyof typeof STATUS_LABELS] ?? s.status,
        value: s.count,
        key: s.status,
      })),
    [data],
  );

  const typeChart = useMemo(
    () =>
      (data?.byType ?? []).map((t) => ({
        name: TYPE_LABELS[t.type] ?? t.type,
        count: t.count,
        montant: t.montant,
      })),
    [data],
  );

  const reportRef = useRef<HTMLDivElement>(null);

  const handleExportCsv = () => {
    if (!data) return;
    const rows = [
      ["date", "commandes", "livrees", "montant", "avance"],
      ...data.buckets.map((b) => [b.date, b.count, b.livrees, b.montant, b.avance]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `commandes-stats-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    if (!data) return;
    const el = reportRef.current;
    if (!el) return;

    const header = document.createElement("div");
    header.style.cssText =
      "padding:16px 8px 12px;text-align:center;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#0f172a;";
    const agentLabel =
      agentId === "all"
        ? "Tous les agents de vente"
        : agents.find((a) => a.id === agentId)?.name ?? "Agent";
    header.innerHTML = `
      <div style="font-size:22px;font-weight:700;">Statistiques commandes</div>
      <div style="font-size:13px;color:#0f172a;margin-top:4px;font-weight:600;">${agentLabel}</div>
      <div style="font-size:12px;color:#475569;margin-top:2px;">
        Période : ${new Date(from).toLocaleDateString("fr-FR")} → ${new Date(to).toLocaleDateString("fr-FR")}
      </div>
    `;
    el.prepend(header);

    let canvas: HTMLCanvasElement;
    try {
      canvas = await html2canvas(el, {
        backgroundColor: "#ffffff",
        scale: 1.5,
        useCORS: true,
        windowWidth: el.scrollWidth,
      });
    } finally {
      header.remove();
    }

    const pageWmm = 210;
    const marginXmm = 8;
    const marginYmm = 8;
    const contentWmm = pageWmm - marginXmm * 2;
    const contentHmm = (canvas.height * contentWmm) / canvas.width;
    const pageHmm = contentHmm + marginYmm * 2;
    const doc = new jsPDF({
      unit: "mm",
      format: [pageWmm, pageHmm],
      orientation: "portrait",
    });
    // JPEG at 0.82 keeps charts sharp while cutting file size ~10x vs PNG.
    doc.addImage(canvas.toDataURL("image/jpeg", 0.82), "JPEG", marginXmm, marginYmm, contentWmm, contentHmm);
    doc.save(`commandes-stats-${from}_${to}.pdf`);
  };

  const t = data?.totals;
  const livraisonRate =
    t && t.count > 0 ? Math.round((t.livrees / t.count) * 100) : 0;

  return (
    <DashboardShell
      role="admin"
      title="Statistiques commandes"
      subtitle="Vue détaillée des commandes : progression, statuts, types et agents."
      accent="bg-primary"
    >
      {/* Filtres */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-semibold">Vue d'ensemble</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger className="w-[200px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les agents de vente</SelectItem>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Aujourd'hui</SelectItem>
                <SelectItem value="week">7 derniers jours</SelectItem>
                <SelectItem value="month">Ce mois</SelectItem>
                <SelectItem value="last-month">Mois précédent</SelectItem>
                <SelectItem value="year">Cette année</SelectItem>
                <SelectItem value="custom">Plage personnalisée</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={handleExportPdf} title="Exporter en PDF">
              <FileText className="h-4 w-4" />
            </Button>

          </div>
        </div>
        {preset === "custom" && (
          <div className="mt-3 grid gap-3 border-t pt-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Date de début</Label>
              <DateField value={customFrom} onChange={setCustomFrom} />
            </div>
            <div className="space-y-1">
              <Label>Date de fin</Label>
              <DateField value={customTo} onChange={setCustomTo} />
            </div>
          </div>
        )}
      </div>

      <div ref={reportRef}>
        {/* KPIs */}
        <div className="mt-4 grid gap-3 md:grid-cols-3 lg:grid-cols-4">
          <KpiCard
            icon={<ShoppingCart className="h-4 w-4 text-blue-500" />}
            label="Commandes"
            value={t?.count ?? 0}
            hint={fmtMoney(t?.montant ?? 0)}
          />
          <KpiCard
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            label="Livrées"
            value={t?.livrees ?? 0}
            hint={`${livraisonRate}% du total`}
          />
          <KpiCard
            icon={<Clock className="h-4 w-4 text-amber-500" />}
            label="En cours"
            value={t?.en_cours ?? 0}
            hint="Non livrées, non supprimées"
          />
          <KpiCard
            icon={<AlertTriangle className="h-4 w-4 text-orange-500" />}
            label="Urgentes"
            value={t?.urgentes ?? 0}
          />
          <KpiCard
            icon={<Copy className="h-4 w-4 text-violet-500" />}
            label="Doublées"
            value={t?.doublees ?? 0}
          />
          <KpiCard
            icon={<Trash2 className="h-4 w-4 text-red-500" />}
            label="Supprimées"
            value={t?.supprimees ?? 0}
          />
          <KpiCard
            icon={<TrendingUp className="h-4 w-4 text-teal-500" />}
            label="Avance encaissée"
            value={fmtMoney(t?.avance ?? 0)}
          />
          <KpiCard
            icon={<TrendingUp className="h-4 w-4 text-rose-500" />}
            label="Reste à encaisser"
            value={fmtMoney(t?.reste ?? 0)}
          />
        </div>

        {/* Progression livraison */}
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">Taux de livraison</h3>
            <span className="text-sm font-bold text-emerald-600">{livraisonRate}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${livraisonRate}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>{t?.livrees ?? 0} livrées</span>
            <span>{t?.count ?? 0} au total</span>
          </div>
          {data?.avgDeliveryDays != null && (
            <p className="mt-3 text-xs text-muted-foreground">
              Délai moyen de livraison : <strong>{data.avgDeliveryDays.toFixed(1)} jours</strong>
            </p>
          )}
        </div>

        {/* Évolution */}
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h3 className="mb-4 font-semibold">Évolution des commandes</h3>
          {isLoading || chartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isLoading ? "Chargement…" : "Aucune donnée sur la période."}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="date" tickFormatter={fmtDayShort} className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                  }}
                  labelFormatter={(d) => new Date(d as string).toLocaleDateString("fr-FR")}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Commandes créées"
                  stroke="hsl(217 91% 60%)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="livrees"
                  name="Livrées"
                  stroke="hsl(142 71% 45%)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Montant journalier */}
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h3 className="mb-4 font-semibold">Montant / Avance par jour</h3>
          {isLoading || chartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isLoading ? "Chargement…" : "Aucune donnée sur la période."}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="date" tickFormatter={fmtDayShort} className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                  }}
                  labelFormatter={(d) => new Date(d as string).toLocaleDateString("fr-FR")}
                  formatter={(v: number) => fmtMoney(v)}
                />
                <Legend />
                <Bar dataKey="montant" name="Montant" fill="hsl(217 91% 60%)" />
                <Bar dataKey="avance" name="Avance" fill="hsl(142 71% 45%)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Répartition par statut */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 font-semibold">Répartition par statut</h3>
            {statusPie.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Aucune donnée.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={statusPie}
                    dataKey="value"
                    nameKey="name"
                    outerRadius={95}
                    label={(e: any) => `${e.value}`}
                  >
                    {statusPie.map((s) => (
                      <Cell key={s.key} fill={STATUS_COLORS_HEX[s.key] ?? "#94a3b8"} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 font-semibold">Par type de correction</h3>
            {typeChart.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Aucune donnée.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={typeChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis type="number" className="text-xs" />
                  <YAxis dataKey="name" type="category" className="text-xs" width={110} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                    }}
                  />
                  <Bar dataKey="count" name="Commandes" fill="hsl(262 83% 58%)" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Répartition source correction & source monture */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <SourceCard
            title="Source de la correction"
            rows={(data?.bySourceCorrection ?? []).map((s) => ({
              key: s.source,
              label:
                s.source === "interne"
                  ? "Interne (boutique)"
                  : s.source === "externe"
                    ? "Externe (médecin)"
                    : "Non renseignée",
              count: s.count,
              montant: s.montant,
              color:
                s.source === "interne"
                  ? "#10b981"
                  : s.source === "externe"
                    ? "#3b82f6"
                    : "#94a3b8",
            }))}
          />
          <SourceCard
            title="Source de la monture"
            rows={(data?.bySourceMonture ?? []).map((s) => ({
              key: s.source,
              label:
                s.source === "boutique"
                  ? "Boutique"
                  : s.source === "donnee"
                    ? "Donnée par le client"
                    : "Non renseignée / Lentilles",
              count: s.count,
              montant: s.montant,
              color:
                s.source === "boutique"
                  ? "#8b5cf6"
                  : s.source === "donnee"
                    ? "#f59e0b"
                    : "#94a3b8",
            }))}
          />
        </div>

        {/* Par agent */}
        {data && data.byAgent.length > 0 && (
          <div className="mt-4 rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 font-semibold">Performance par agent</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Agent</th>
                    <th className="py-2 text-right">Commandes</th>
                    <th className="py-2 text-right">Livrées</th>
                    <th className="py-2 text-right">Montant</th>
                    <th className="py-2 text-right">Taux livraison</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byAgent
                    .slice()
                    .sort((a, b) => b.count - a.count)
                    .map((a) => {
                      const rate = a.count > 0 ? Math.round((a.livrees / a.count) * 100) : 0;
                      return (
                        <tr key={a.agentId ?? "unknown"} className="border-b last:border-0">
                          <td className="py-2 font-medium">{a.name}</td>
                          <td className="py-2 text-right tabular-nums">{a.count}</td>
                          <td className="py-2 text-right tabular-nums">{a.livrees}</td>
                          <td className="py-2 text-right tabular-nums">{fmtMoney(a.montant)}</td>
                          <td className="py-2 text-right tabular-nums text-emerald-600">{rate}%</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Résumé par statut */}
        {data && data.byStatus.length > 0 && (
          <div className="mt-4 rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 font-semibold">Résumé par statut</h3>
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {data.byStatus
                .slice()
                .sort((a, b) => b.count - a.count)
                .map((s) => (
                  <div
                    key={s.status}
                    className="flex items-center justify-between rounded-lg bg-muted/40 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS_HEX[s.status] ?? "#94a3b8" }}
                      />
                      <span className="text-sm">
                        {STATUS_LABELS[s.status as keyof typeof STATUS_LABELS] ?? s.status}
                      </span>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">{s.count}</div>
                      <div className="text-[11px] text-muted-foreground">{fmtMoney(s.montant)}</div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

function KpiCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function SourceCard({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; count: number; montant: number; color: string }[];
}) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h3 className="mb-4 font-semibold">{title}</h3>
      {total === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Aucune donnée.</p>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={rows}
                dataKey="count"
                nameKey="label"
                outerRadius={85}
                label={(e: any) => `${e.count}`}
              >
                {rows.map((r) => (
                  <Cell key={r.key} fill={r.color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-1.5">
            {rows.map((r) => {
              const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
              return (
                <div
                  key={r.key}
                  className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.label}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold tabular-nums">
                      {r.count} <span className="text-xs text-muted-foreground">({pct}%)</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">{fmtMoney(r.montant)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
