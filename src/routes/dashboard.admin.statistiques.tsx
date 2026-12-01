import { useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from "recharts";
import {
  BarChart3,
  Download,
  TrendingUp,
  TrendingDown,
  DollarSign,
  FileSpreadsheet,
  FileText,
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
import autoTable from "jspdf-autotable";
import html2canvas from "html2canvas-pro";
import { getFinanceStats } from "@/lib/finance-stats.functions";
import { useActiveAgents } from "@/hooks/useActiveAgents";


export const Route = createFileRoute("/dashboard/admin/statistiques")({
  component: StatistiquesPage,
});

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
function pctChange(current: number, previous: number) {
  if (!previous) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

function StatistiquesPage() {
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

  const { from: prevFrom, to: prevTo } = useMemo(() => {
    const s = new Date(`${from}T00:00:00Z`);
    const e = new Date(`${to}T00:00:00Z`);
    const days =
      Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    const pe = new Date(s);
    pe.setUTCDate(pe.getUTCDate() - 1);
    const ps = new Date(pe);
    ps.setUTCDate(ps.getUTCDate() - (days - 1));
    return { from: fmtDate(ps), to: fmtDate(pe) };
  }, [from, to]);

  const fetchStats = useServerFn(getFinanceStats);
  const agentArg = agentId === "all" ? null : agentId;
  const { data, isLoading } = useQuery({
    queryKey: ["finance-stats", from, to, agentArg],
    queryFn: () => fetchStats({ data: { from, to, agentId: agentArg } }),
  });
  const { data: prevData } = useQuery({
    queryKey: ["finance-stats", prevFrom, prevTo, agentArg],
    queryFn: () => fetchStats({ data: { from: prevFrom, to: prevTo, agentId: agentArg } }),
    enabled: preset !== "custom",
  });

  const chartData = useMemo(
    () =>
      (data?.buckets ?? [])
        .filter((b) => new Date(`${b.date}T00:00:00Z`).getUTCDay() !== 0)
        .map((b) => ({
          date: b.date,
          entrees: b.entrees,
          charges: b.charges,
          net: b.net,
        })),
    [data],
  );

  const avgDaily = useMemo(() => {
    if (!data || data.daysWithActivity === 0) return 0;
    return data.totals.entrees / data.daysWithActivity;
  }, [data]);

  const reportRef = useRef<HTMLDivElement>(null);

  const handleExportCsv = () => {
    if (!data) return;
    const rows = [
      [
        "date",
        "avances",
        "versements",
        "client_versements",
        "transactions_in",
        "transactions_out",
        "entrees",
        "sorties",
        "net",
      ],
      ...data.buckets.map((b) => [
        b.date,
        b.avances,
        b.versements,
        b.client_versements,
        b.transactions_in,
        b.transactions_out,
        b.entrees,
        b.charges,
        b.net,
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `statistiques-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    if (!data) return;
    const el = reportRef.current;
    if (!el) return;

    // Inject a temporary header inside the captured area so titles/accents
    // are rendered as pixels (avoids jsPDF's core-font unicode issues where
    // "é" / "→" become "!").
    const header = document.createElement("div");
    header.style.cssText =
      "padding:16px 8px 12px;text-align:center;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#0f172a;";
    const agentLabel =
      agentId === "all"
        ? "Tous les agents de vente"
        : agents.find((a) => a.id === agentId)?.name ?? "Agent";
    header.innerHTML = `
      <div style="font-size:22px;font-weight:700;">Statistiques financières</div>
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
        scale: 1.5, // readable but keeps PDF size reasonable
        useCORS: true,
        windowWidth: el.scrollWidth,
      });
    } finally {
      header.remove();
    }

    const pageWmm = 210; // A4 width
    const marginXmm = 8;
    const marginYmm = 8;
    const contentWmm = pageWmm - marginXmm * 2;
    const contentHmm = (canvas.height * contentWmm) / canvas.width;
    const pageHmm = contentHmm + marginYmm * 2;

    // Single-page PDF sized to the full report height — no page cuts.
    const doc = new jsPDF({ unit: "mm", format: [pageWmm, pageHmm], orientation: "portrait" });
    // JPEG at 0.82 keeps charts sharp while cutting file size ~10x vs PNG.
    const imgData = canvas.toDataURL("image/jpeg", 0.82);
    doc.addImage(imgData, "JPEG", marginXmm, marginYmm, contentWmm, contentHmm);

    doc.save(`statistiques-${from}_${to}.pdf`);
  };

  const totalNet = data?.totals.net ?? 0;
  const totalEntrees = data?.totals.entrees ?? 0;
  const totalCharges = data?.totals.charges ?? 0;
  const prevNet = prevData?.totals.net ?? 0;
  const change = prevData ? pctChange(totalNet, prevNet) : null;


  return (
    <DashboardShell
      role="admin"
      title="Statistiques"
      subtitle="Vue financière basée sur l'argent encaissé et les sorties."
      accent="bg-primary"
    >
      {/* Filtres */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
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

      {/* Zone exportée en PDF */}
      <div ref={reportRef}>
      {/* KPIs */}
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Net de la période</p>
            <DollarSign className="h-4 w-4 text-primary" />
          </div>
          <p className={`text-2xl font-bold ${totalNet >= 0 ? "text-emerald-600" : "text-red-600"}`}>
            {fmtMoney(totalNet)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {fmtMoney(totalEntrees)} entrées − {fmtMoney(totalCharges)} sorties
          </p>
          {change !== null && (
            <div className="mt-2 flex items-center gap-1">
              {change >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5 text-red-600" />
              )}
              <span
                className={`text-xs ${change >= 0 ? "text-emerald-600" : "text-red-600"}`}
              >
                {change.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Moyenne journalière</p>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold">{fmtMoney(avgDaily)}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Sur {data?.daysWithActivity ?? 0} jour
            {(data?.daysWithActivity ?? 0) > 1 ? "s" : ""}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Meilleur jour</p>
            <BarChart3 className="h-4 w-4 text-orange-500" />
          </div>
          {data?.bestDay ? (
            <>
              <p className="text-2xl font-bold">{fmtMoney(data.bestDay.amount)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {new Date(data.bestDay.date).toLocaleDateString("fr-FR")}
              </p>
            </>
          ) : (
            <p className="text-xl font-bold text-muted-foreground">-</p>
          )}
        </div>
      </div>

      {/* Courbe entrées nettes */}
      <div className="mt-4 rounded-xl border border-border bg-card p-5">
        <h3 className="mb-4 font-semibold">Évolution des encaissements</h3>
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
                formatter={(v: number) => fmtMoney(v)}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="entrees"
                name="Encaissements"
                stroke="hsl(217 91% 60%)"
                strokeWidth={2}
                dot={{ fill: "hsl(217 91% 60%)", r: 4 }}
                activeDot={{ r: 6 }}
                isAnimationActive
                animationDuration={800}
              />

            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Bar chart Entrées vs Charges */}
      <div className="mt-4 rounded-xl border border-border bg-card p-5">
        <h3 className="mb-4 font-semibold">Entrées vs Sorties</h3>
        {isLoading || chartData.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {isLoading ? "Chargement…" : "Aucune donnée sur la période."}
          </p>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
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
              <Bar dataKey="entrees" name="Entrées" fill="hsl(142 71% 45%)" />
              <Bar dataKey="charges" name="Sorties" fill="hsl(0 72% 51%)" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Résumé */}
      {data && (
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h3 className="mb-4 font-semibold">Résumé de la période</h3>
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-4">
            <SummaryRow label="Avances commandes" value={data.totals.avances} tone="in" />
            <SummaryRow label="Reste + versement Cmd" value={data.totals.versements} tone="in" />
            <SummaryRow label="Versements clients (dettes)" value={data.totals.client_versements} tone="in" />
            <SummaryRow label="Transactions entrées" value={data.totals.transactions_in} tone="in" />
            <SummaryRow label="Transactions sorties" value={data.totals.transactions_out} tone="out" />
            <SummaryRow label="Total encaissé" value={data.totals.entrees} tone="in" strong />
            <SummaryRow label="Net" value={data.totals.net} tone={data.totals.net >= 0 ? "in" : "out"} strong />

          </div>
        </div>
      )}
      </div>
    </DashboardShell>
  );
}

function SummaryRow({
  label,
  value,
  tone,
  strong,
}: {
  label: string;
  value: number;
  tone: "in" | "out";
  strong?: boolean;
}) {
  const color = tone === "in" ? "text-emerald-600" : "text-red-600";
  const bg = tone === "in" ? "bg-emerald-500/5" : "bg-red-500/5";
  return (
    <div className={`flex items-center justify-between rounded-lg p-3 ${bg}`}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`${strong ? "font-bold" : "font-semibold"} ${color}`}>
        {fmtMoney(value)}
      </span>
    </div>
  );
}