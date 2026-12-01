import { PrintLabel } from "@/components/PrintLabel";
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Eye, Wallet, Printer, FileDown, Phone, MessageCircle, AlertCircle, Copy } from "lucide-react";
import { formatPhoneDisplay, isValidPhone, PHONE_MISSING_LABEL } from "@/lib/phone";
import { pickupTelHref, pickupWhatsappNumber } from "@/lib/whatsapp-pickup";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { ClientSearchAutocomplete } from "@/components/ClientSearchAutocomplete";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateField } from "@/components/ui/date-field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import { useFrozen } from "@/hooks/useFrozen";
import { useEntreprise } from "@/hooks/useEntreprise";
import {
  listAllClientsDebt,
  listAllClientVersements,
  type ClientDebtRow,
  type VersementHistoryRow,
} from "@/lib/dettes.functions";
import {
  DetteVersementDialog,
  type DetteTarget,
} from "@/components/DetteVersementDialog";
import { DetteWhatsappDialog } from "@/components/DetteWhatsappDialog";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { useT } from "@/lib/i18n";
import {
  SortableTableHead,
  sortByColumn,
  type ColumnSort,
} from "@/components/SortableTableHead";

function formatAgentNames(
  agentIds: string[],
  options: [string, string][],
): string {
  if (agentIds.length === 0) return "—";
  const map = new Map(options);
  return agentIds.map((id) => map.get(id) ?? id).join(", ");
}


export const Route = createFileRoute("/dashboard/dettes")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <DettesPage />
    </RoleGuard>
  ),
});

type DatePreset = "all" | "today" | "week" | "month" | "custom";

function presetRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const iso = (dt: Date) => {
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  };
  if (preset === "today") {
    const s = iso(new Date(y, m, d));
    return { from: s, to: s };
  }
  if (preset === "week") {
    const day = now.getDay() || 7; // dimanche = 7
    const monday = new Date(y, m, d - (day - 1));
    return { from: iso(monday), to: iso(now) };
  }
  if (preset === "month") {
    return { from: iso(new Date(y, m, 1)), to: iso(now) };
  }
  return { from: "", to: "" };
}

function DettesPage() {
  const [desktopView, setDesktopView] = useDesktopView("dettes");
  const t = useT();
  const { role } = useAuth();
  const navigate = useNavigate();
  const frozen = useFrozen();
  const isAdmin = role === "admin";
  const { entreprise } = useEntreprise();

  const fetchAll = useServerFn(listAllClientsDebt);
  const fetchHistory = useServerFn(listAllClientVersements);

  const { data: rows, isLoading } = useQuery({
    queryKey: ["clients-debts"],
    queryFn: () => fetchAll(),
  });

  const { data: history, isLoading: histLoading } = useQuery({
    queryKey: ["clients-debts-history"],
    queryFn: () => fetchHistory(),
  });

  const { data: agents } = useActiveAgents("agent_vente");

  const [search, setSearch] = useState("");
  const [payingFor, setPayingFor] = useState<DetteTarget | null>(null);
  const [waTarget, setWaTarget] = useState<ClientDebtRow | null>(null);
  const [waCopy, setWaCopy] = useState<ClientDebtRow | null>(null);

  const [dettesAgent, setDettesAgent] = useState<string>("all");
  const [onlyMissingPhone, setOnlyMissingPhone] = useState(false);
  const [dettesPreset, setDettesPreset] = useState<DatePreset>("all");
  const [dettesFrom, setDettesFrom] = useState("");
  const [dettesTo, setDettesTo] = useState("");
  const [histOnlyMissingPhone, setHistOnlyMissingPhone] = useState(false);
  const [dettesSort, setDettesSort] = useState<
    ColumnSort<"client" | "telephone" | "restes" | "verses" | "dette" | "date">
  >(null);
  const [versSort, setVersSort] = useState<
    ColumnSort<"date" | "client" | "agent" | "before" | "amount" | "after">
  >(null);

  const list = (rows as ClientDebtRow[] | undefined) ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = list.filter((d) => {
      // Recherche active : on cherche dans TOUTES les dettes (filtres ignorés).
      if (q.length > 0) return d.client_nom.toLowerCase().includes(q);
      if (isAdmin && dettesAgent !== "all" && !d.agent_ids.includes(dettesAgent)) return false;
      if (onlyMissingPhone && (isValidPhone(d.telephone) || isValidPhone(d.whatsapp))) return false;
      if (dettesFrom) {
        const from = new Date(dettesFrom + "T00:00:00");
        if (!d.last_activity_at || new Date(d.last_activity_at) < from) return false;
      }
      if (dettesTo) {
        const to = new Date(dettesTo + "T23:59:59.999");
        if (!d.last_activity_at || new Date(d.last_activity_at) > to) return false;
      }
      return true;
    });

    // Par défaut : tri par date d'enregistrement de la dernière opération (plus récente en haut).
    if (!dettesSort) {
      return [...base].sort(
        (a, b) => +new Date(b.last_activity_at) - +new Date(a.last_activity_at),
      );
    }
    return sortByColumn(base, dettesSort, (d, k) => {
      switch (k) {
        case "client": return d.client_nom;
        case "telephone": return d.telephone ?? "";
        case "restes": return d.total_restes_livrees;
        case "verses": return d.total_versements;
        case "dette": return d.dette;
        case "date": return d.last_activity_at ? +new Date(d.last_activity_at) : 0;
      }
    });
  }, [list, search, isAdmin, dettesAgent, onlyMissingPhone, dettesFrom, dettesTo, dettesSort]);

  const totalGlobal = useMemo(
    () => filtered.reduce((s, d) => s + d.dette, 0),
    [filtered],
  );

  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";

  // --- Pagination liste dettes ---
  const paged = usePagination(filtered, [search, dettesAgent, onlyMissingPhone, dettesFrom, dettesTo, dettesSort], { pageSize: 10, pageSizeKey: "dettes" });

  // --- Historique versements : filtres ---
  const [histPreset, setHistPreset] = useState<DatePreset>("all");
  const [histFrom, setHistFrom] = useState("");
  const [histTo, setHistTo] = useState("");
  const [histAgent, setHistAgent] = useState<string>("all");
  const [histSearch, setHistSearch] = useState("");

  const applyPreset = (p: DatePreset) => {
    setHistPreset(p);
    if (p === "custom") return;
    const r = presetRange(p);
    setHistFrom(r.from);
    setHistTo(r.to);
  };

  const histList = (history as VersementHistoryRow[] | undefined) ?? [];

  const filteredHistory = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    const base = histList.filter((v) => {
      // Recherche active : on cherche dans TOUS les versements (filtres ignorés).
      if (q) return v.client_nom.toLowerCase().includes(q);
      if (isAdmin && histAgent !== "all" && v.created_by !== histAgent) return false;
      if (histFrom) {
        const from = new Date(histFrom + "T00:00:00");
        if (new Date(v.created_at) < from) return false;
      }
      if (histTo) {
        const to = new Date(histTo + "T23:59:59.999");
        if (new Date(v.created_at) > to) return false;
      }
      if (histOnlyMissingPhone && isValidPhone(v.client_telephone)) return false;
      return true;
    });

    return sortByColumn(base, versSort, (v, k) => {
      switch (k) {
        case "date": return v.created_at;
        case "client": return v.client_nom;
        case "agent": return v.created_by_name ?? "";
        case "before": return v.amount_before;
        case "amount": return v.amount;
        case "after": return v.amount_after;
      }
    });
  }, [histList, histAgent, histFrom, histTo, histSearch, histOnlyMissingPhone, isAdmin, versSort]);

  // Options agent = agents actifs + tout agent présent dans les données
  // (un agent désactivé garde des dettes/versements à afficher).
  const agentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of agents ?? []) map.set(a.id, a.name);
    for (const d of list)
      for (const id of d.agent_ids)
        if (!map.has(id)) map.set(id, "Agent inactif");
    for (const v of histList)
      if (v.created_by && !map.has(v.created_by))
        map.set(v.created_by, v.created_by_name ?? "Agent inactif");
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [agents, list, histList]);

  const totalHistory = useMemo(
    () => filteredHistory.reduce((s, v) => s + v.amount, 0),
    [filteredHistory],
  );

  const pagedHistory = usePagination(
    filteredHistory,
    [histAgent, histFrom, histTo, histSearch, histOnlyMissingPhone, versSort],
    { pageSize: 10, syncUrl: false, pageSizeKey: "versements" },
  );

  const clearHistFilters = () => {
    setHistPreset("all");
    setHistFrom("");
    setHistTo("");
    setHistAgent("all");
    setHistSearch("");
    setHistOnlyMissingPhone(false);
  };

  // --- Impression / Export PDF de la liste des dettes ---
  const openPrintWindow = (title: string) => {
    const nomEnt = entreprise?.nom ?? "";
    const dateStr = new Date().toLocaleString("fr-FR");
    const rowsHtml = filtered
      .map(
        (d) => `
        <tr>
          <td>${escapeHtml(d.client_nom)}</td>
          <td>${escapeHtml(d.telephone ?? "—")}</td>
          <td class="num">${d.total_restes_livrees.toFixed(2)}</td>
          <td class="num">${d.total_versements.toFixed(2)}</td>
          <td class="num strong debt">${d.dette.toFixed(2)}</td>
        </tr>`,
      )
      .join("");
    const totalRestes = filtered.reduce((s, d) => s + d.total_restes_livrees, 0);
    const totalVers = filtered.reduce((s, d) => s + d.total_versements, 0);
    const totalDette = filtered.reduce((s, d) => s + d.dette, 0);
    const html = `
<!doctype html><html lang="fr"><head><meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 24px; }
  header { display:flex; justify-content:space-between; align-items:flex-end; border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 16px; }
  header .brand { font-size: 20px; font-weight: 700; }
  header .meta { font-size: 12px; color: #444; text-align:right; }
  h1 { font-size: 18px; margin: 0 0 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
  th { background: #f3f4f6; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .strong { font-weight: 700; }
  .debt { color: #b91c1c; }
  tfoot td { background:#f9fafb; font-weight:700; }
  @media print { body { margin: 12mm; } .no-print { display:none; } button { display:none; } }
</style></head>
<body>
<header>
  <div class="brand">${escapeHtml(nomEnt || "Dettes clients")}</div>
  <div class="meta">${escapeHtml(dateStr)}<br/>${filtered.length} client(s)</div>
</header>
<h1>Liste des dettes clients</h1>
<table>
  <thead><tr>
    <th>Client</th><th>Téléphone</th>
    <th class="num">Total restes livrés</th>
    <th class="num">Total versé</th>
    <th class="num">Dette</th>
  </tr></thead>
  <tbody>${rowsHtml || `<tr><td colspan="5" style="text-align:center;color:#888">Aucune dette</td></tr>`}</tbody>
  <tfoot><tr>
    <td colspan="2">Totaux</td>
    <td class="num">${totalRestes.toFixed(2)}</td>
    <td class="num">${totalVers.toFixed(2)}</td>
    <td class="num debt">${totalDette.toFixed(2)}</td>
  </tr></tfoot>
</table>
<script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body></html>`;
    const w = window.open("", "_blank", "width=1024,height=768");
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const agentNameById = (id: string | null) =>
    (agents ?? []).find((a) => a.id === id)?.name ?? "—";

  return (
    <DashboardShell
      role={guardRole}
      title="Dettes clients"
      subtitle="Dette globale par client = somme des restes des commandes livrées – versements."
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback={role ? ROLE_HOME[role] : "/dashboard/admin"} />
      </div>

      <Tabs defaultValue="dettes" className="w-full">
        <TabsList className="mb-4 w-full sm:w-auto">
          <TabsTrigger value="dettes" className="flex-1 sm:flex-none">
            Dettes clients
          </TabsTrigger>
          <TabsTrigger value="versements" className="flex-1 sm:flex-none">
            Versements enregistrés
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dettes" className="mt-0 space-y-4">
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-6 text-center">
        <p className="text-xs uppercase tracking-wider text-red-700 dark:text-red-300">
          Total dettes clients
        </p>
        <p className="mt-1 text-4xl font-bold tabular-nums text-red-600 dark:text-red-400">
          {totalGlobal.toFixed(2)}
        </p>
      </div>

          <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1 space-y-1">
          <Label className="text-xs">Recherche client</Label>
          <ClientSearchAutocomplete
            placeholder="Nom du client…"
            value={search}
            onChange={setSearch}
            showIcon={false}
            suggestions={list.map((d) => ({
              label: d.client_nom,
              sub: d.telephone ?? null,
            }))}
          />
        </div>
            {isAdmin && (
              <div className="space-y-1">
                <Label className="text-xs">Agent</Label>
                <Select value={dettesAgent} onValueChange={setDettesAgent}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous les agents</SelectItem>
                    {agentOptions.map(([id, name]) => (
                      <SelectItem key={id} value={id}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs">Période</Label>
              <Select
                value={dettesPreset}
                onValueChange={(v) => {
                  const p = v as DatePreset;
                  setDettesPreset(p);
                  if (p === "custom") return;
                  const r = presetRange(p);
                  setDettesFrom(r.from);
                  setDettesTo(r.to);
                }}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes</SelectItem>
                  <SelectItem value="today">Aujourd'hui</SelectItem>
                  <SelectItem value="week">Cette semaine</SelectItem>
                  <SelectItem value="month">Ce mois</SelectItem>
                  <SelectItem value="custom">Personnalisée</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Du</Label>
              <DateField
                value={dettesFrom}
                onChange={(v) => {
                  setDettesFrom(v);
                  setDettesPreset("custom");
                }}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Au</Label>
              <DateField
                value={dettesTo}
                onChange={(v) => {
                  setDettesTo(v);
                  setDettesPreset("custom");
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyMissingPhone((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                onlyMissingPhone
                  ? "border-amber-500 bg-amber-500 text-white"
                  : "border-border bg-card hover:bg-muted"
              }`}
              title="Afficher uniquement les clients sans numéro de téléphone valide"
            >
              <AlertCircle className="mr-1 h-3.5 w-3.5" />
              Tél. absent
            </button>
        <div className="flex items-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openPrintWindow("Dettes clients")}
          >
            <Printer className="mr-1.5 h-4 w-4" />
            <PrintLabel />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openPrintWindow("Dettes clients — PDF")}
          >
            <FileDown className="mr-1.5 h-4 w-4" />
            Export PDF
          </Button>
        </div>
      </div>

      {/* Pagination haut */}
      <Pagination
        {...paged.pagerProps}
        className="mb-2 mt-0"
      />

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "md:block" : "md:block lg:hidden"}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead sortKey="client" currentSort={dettesSort} onSortChange={setDettesSort}>Client</SortableTableHead>
              <SortableTableHead sortKey="telephone" currentSort={dettesSort} onSortChange={setDettesSort}>Téléphone</SortableTableHead>
              <TableHead className="text-xs">{t("dettes.agent")}</TableHead>
              <SortableTableHead sortKey="restes" currentSort={dettesSort} onSortChange={setDettesSort} align="right">Total restes livrés</SortableTableHead>
              <SortableTableHead sortKey="verses" currentSort={dettesSort} onSortChange={setDettesSort} align="right">Total versé</SortableTableHead>
              <SortableTableHead sortKey="dette" currentSort={dettesSort} onSortChange={setDettesSort} align="right">Dette</SortableTableHead>
              <SortableTableHead sortKey="date" currentSort={dettesSort} onSortChange={setDettesSort}>Date enregistrement</SortableTableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && paged.visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Aucune dette client.
                </TableCell>
              </TableRow>
            )}
            {paged.visible.map((d) => (
              <TableRow key={d.client_id}>
                <TableCell className="font-medium">{d.client_nom}</TableCell>
                <TableCell className="tabular-nums text-muted-foreground">
                  {(() => {
                    const tel = pickupTelHref(d.telephone);
                    const waNumber = pickupWhatsappNumber(d.telephone, d.whatsapp);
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
                      <span className="inline-flex items-center gap-2">
                        {tel ? (
                          <a
                            href={tel}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            {formatPhoneDisplay(d.telephone)}
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {formatPhoneDisplay(d.telephone)}
                          </span>
                        )}
                        {waNumber && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700"
                            title="Envoyer un rappel WhatsApp"
                            onClick={() => setWaTarget(d)}
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Button>
                        )}
                        {waNumber && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                            title="Copier le message"
                            onClick={() => setWaCopy(d)}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}

                      </span>
                    );
                  })()}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  <div className="flex flex-wrap gap-1">
                    {formatAgentNames(d.agent_ids, agentOptions)
                      .split(", ")
                      .filter(Boolean)
                      .map((name) => (
                        <Badge key={name} variant="secondary" className="text-[10px] font-normal">
                          {name}
                        </Badge>
                      ))}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {d.total_restes_livrees.toFixed(2)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {d.total_versements.toFixed(2)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums text-red-600 dark:text-red-400">
                  {d.dette.toFixed(2)}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                  {d.last_activity_at
                    ? new Date(d.last_activity_at).toLocaleString("fr-FR")
                    : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {!frozen && !isAdmin && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setPayingFor({
                            client_id: d.client_id,
                            client_nom: d.client_nom,
                            dette: d.dette,
                          })
                        }
                      >
                        <Wallet className="mr-1.5 h-3.5 w-3.5" />
                        Versement
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/clients/$id",
                          params: { id: d.client_id },
                        })
                      }
                    >
                      <Eye className="mr-1.5 h-3.5 w-3.5" />
                      Fiche client
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className={`space-y-3 ${desktopView === "grid" ? "md:hidden lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "md:hidden"}`}>
        {isLoading && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}
        {!isLoading && paged.visible.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune dette client.
          </div>
        )}
        {paged.visible.map((d) => (
          <div
            key={d.client_id}
            className="rounded-xl border border-border bg-card p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-foreground">{d.client_nom}</p>
                {(() => {
                  const tel = pickupTelHref(d.telephone);
                  const waNumber = pickupWhatsappNumber(d.telephone, d.whatsapp);
                  if (!tel && !waNumber) {
                    return (
                      <span
                        className="mt-1 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                        title="Numéro de téléphone du client manquant ou invalide"
                      >
                        <AlertCircle className="h-3 w-3" /> {PHONE_MISSING_LABEL}
                      </span>
                    );
                  }
                  return (
                    <p className="text-xs inline-flex items-center gap-2">
                      {tel ? (
                        <a
                          href={tel}
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {formatPhoneDisplay(d.telephone)}
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {formatPhoneDisplay(d.telephone)}
                        </span>
                      )}
                      {waNumber && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700"
                          title="Envoyer un rappel WhatsApp"
                          onClick={() => setWaTarget(d)}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </Button>
                      )}
                      {waNumber && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          title="Copier le message"
                          onClick={() => setWaCopy(d)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}

                    </p>
                  );
                })()}
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {t("dettes.agent")}
                  </span>
                  {formatAgentNames(d.agent_ids, agentOptions)
                    .split(", ")
                    .filter(Boolean)
                    .map((name) => (
                      <Badge key={name} variant="secondary" className="text-[10px] font-normal">
                        {name}
                      </Badge>
                    ))}
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Dette
                </p>
                <p className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
                  {d.dette.toFixed(2)}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md bg-muted/40 p-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Restes livrés
                </p>
                <p className="font-semibold tabular-nums">
                  {d.total_restes_livrees.toFixed(2)}
                </p>
              </div>
              <div className="rounded-md bg-muted/40 p-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Total versé
                </p>
                <p className="font-semibold tabular-nums">
                  {d.total_versements.toFixed(2)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Date enregistrement :{" "}
              {d.last_activity_at
                ? new Date(d.last_activity_at).toLocaleString("fr-FR")
                : "—"}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!frozen && !isAdmin && (
                <Button
                  size="sm"
                  onClick={() =>
                    setPayingFor({
                      client_id: d.client_id,
                      client_nom: d.client_nom,
                      dette: d.dette,
                    })
                  }
                >
                  <Wallet className="mr-1.5 h-3.5 w-3.5" />
                  Versement
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  navigate({
                    to: "/dashboard/clients/$id",
                    params: { id: d.client_id },
                  })
                }
              >
                <Eye className="mr-1.5 h-3.5 w-3.5" />
                Fiche client
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination bas */}
      <Pagination
        {...paged.pagerProps}
      />
        </TabsContent>

        <TabsContent value="versements" className="mt-0 space-y-4">
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center">
            <p className="text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Total encaissé (filtres appliqués)
            </p>
            <p className="mt-1 text-4xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {totalHistory.toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">
              {filteredHistory.length} versement(s)
            </p>
          </div>

          {/* ============ Historique versements dette ============ */}
          <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Historique des versements</h2>
            <p className="text-sm text-muted-foreground">
              {isAdmin
                ? "Tous les remboursements de dette clients, tous agents confondus."
                : "Vos remboursements de dette clients."}
            </p>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3">
          <div className="space-y-1">
            <Label className="text-xs">Période</Label>
            <Select value={histPreset} onValueChange={(v) => applyPreset(v as DatePreset)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes</SelectItem>
                <SelectItem value="today">Aujourd'hui</SelectItem>
                <SelectItem value="week">Cette semaine</SelectItem>
                <SelectItem value="month">Ce mois</SelectItem>
                <SelectItem value="custom">Personnalisée</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Du</Label>
            <DateField
              value={histFrom}
              onChange={(v) => {
                setHistFrom(v);
                setHistPreset("custom");
              }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Au</Label>
            <DateField
              value={histTo}
              onChange={(v) => {
                setHistTo(v);
                setHistPreset("custom");
              }}
            />
          </div>
          {isAdmin && (
            <div className="space-y-1">
              <Label className="text-xs">Agent</Label>
              <Select value={histAgent} onValueChange={setHistAgent}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les agents</SelectItem>
                  {agentOptions.map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="min-w-[200px] flex-1 space-y-1">
            <Label className="text-xs">Recherche client</Label>
            <ClientSearchAutocomplete
              placeholder="Nom du client…"
              value={histSearch}
              onChange={setHistSearch}
              showIcon={false}
              suggestions={histList.map((v) => ({ label: v.client_nom }))}
            />
          </div>
          <button
            type="button"
            onClick={() => setHistOnlyMissingPhone((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
              histOnlyMissingPhone
                ? "border-amber-500 bg-amber-500 text-white"
                : "border-border bg-card hover:bg-muted"
            }`}
            title="Afficher uniquement les versements de clients sans numéro de téléphone valide"
          >
            <AlertCircle className="mr-1 h-3.5 w-3.5" />
            Tél. absent
          </button>
          <Button variant="ghost" size="sm" onClick={clearHistFilters}>
            Réinitialiser
          </Button>
        </div>

        <Pagination
          {...pagedHistory.pagerProps}
          className="mb-2 mt-0"
        />

        <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
        <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "md:block" : "md:block lg:hidden"}`}>
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead sortKey="date" currentSort={versSort} onSortChange={setVersSort}>Date enregistrement</SortableTableHead>
                <SortableTableHead sortKey="client" currentSort={versSort} onSortChange={setVersSort}>Client</SortableTableHead>
                {isAdmin && (
                  <SortableTableHead sortKey="agent" currentSort={versSort} onSortChange={setVersSort}>Agent</SortableTableHead>
                )}
                <SortableTableHead sortKey="before" currentSort={versSort} onSortChange={setVersSort} align="right">Avant versement</SortableTableHead>
                <SortableTableHead sortKey="amount" currentSort={versSort} onSortChange={setVersSort} align="right">Montant versé</SortableTableHead>
                <SortableTableHead sortKey="after" currentSort={versSort} onSortChange={setVersSort} align="right">Reste</SortableTableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {histLoading && (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 6 : 5}
                    className="text-center text-muted-foreground"
                  >
                    Chargement…
                  </TableCell>
                </TableRow>
              )}
              {!histLoading && pagedHistory.visible.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 6 : 5}
                    className="text-center text-muted-foreground"
                  >
                    Aucun versement.
                  </TableCell>
                </TableRow>
              )}
              {pagedHistory.visible.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                    {new Date(v.created_at).toLocaleString("fr-FR")}
                  </TableCell>
                  <TableCell className="font-medium">{v.client_nom}</TableCell>
                  {isAdmin && (
                    <TableCell className="text-sm text-muted-foreground">
                      {v.created_by_name ?? agentNameById(v.created_by)}
                    </TableCell>
                  )}
                  <TableCell className="text-right tabular-nums">
                    {v.amount_before.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {v.amount.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {v.amount_after <= 0.001 ? (
                      <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                        Réglé
                      </Badge>
                    ) : (
                      <span className="font-semibold text-red-600 dark:text-red-400">
                        {v.amount_after.toFixed(2)}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Mobile cards history */}
        <div className={`space-y-3 ${desktopView === "grid" ? "md:hidden lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "md:hidden"}`}>
          {histLoading && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Chargement…
            </div>
          )}
          {!histLoading && pagedHistory.visible.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Aucun versement.
            </div>
          )}
          {pagedHistory.visible.map((v) => (
            <div
              key={v.id}
              className="rounded-xl border border-border bg-card p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{v.client_nom}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(v.created_at).toLocaleString("fr-FR")}
                    {isAdmin && (v.created_by_name || v.created_by)
                      ? ` · ${v.created_by_name ?? agentNameById(v.created_by)}`
                      : ""}
                  </p>
                </div>
                <p className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  +{v.amount.toFixed(2)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-muted/40 p-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Avant
                  </p>
                  <p className="font-semibold tabular-nums">
                    {v.amount_before.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 p-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Reste
                  </p>
                  {v.amount_after <= 0.001 ? (
                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                      Réglé
                    </Badge>
                  ) : (
                    <p className="font-semibold tabular-nums text-red-600 dark:text-red-400">
                      {v.amount_after.toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <Pagination
          {...pagedHistory.pagerProps}
        />
          </section>
        </TabsContent>
      </Tabs>

      <DetteVersementDialog
        dette={payingFor}
        onOpenChange={(o) => !o && setPayingFor(null)}
      />
      <DetteWhatsappDialog
        open={!!waTarget}
        onOpenChange={(o) => !o && setWaTarget(null)}
        clientNom={waTarget?.client_nom ?? null}
        telephone={waTarget?.telephone ?? null}
        whatsapp={waTarget?.whatsapp ?? null}
        dette={waTarget?.dette ?? 0}
      />
      <DetteWhatsappDialog
        open={!!waCopy}
        onOpenChange={(o) => !o && setWaCopy(null)}
        clientNom={waCopy?.client_nom ?? null}
        telephone={waCopy?.telephone ?? null}
        whatsapp={waCopy?.whatsapp ?? null}
        dette={waCopy?.dette ?? 0}
        mode="copy"
      />
    </DashboardShell>
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
