import { telHref, waHref, formatPhoneIntl } from "@/lib/phone";
import { useT } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useListReset } from "@/lib/list-reset";
import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, UserPlus, Search, X, AlertCircle, Download } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  exportClientsCsv,
  exportClientsPhoneCsv,
  exportClientsVcf,
} from "@/lib/clients-export";
import { isValidPhone } from "@/lib/phone";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { ClientSearchAutocomplete } from "@/components/ClientSearchAutocomplete";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { EpHpInput } from "@/components/EpHpInput";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ClientExtraFields,
  emptyExtras,
  extrasFromClient,
  extrasToPayload,
  WhatsappToggleField,
  type ClientExtraValues,
} from "@/components/ClientExtraFields";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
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
import {
  listClients,
  createClient,
  updateClient,
  deleteClient,
  listClientsLastCommande,
  listClientsOngoingCount,
} from "@/lib/clients.functions";
import { listClientDebtsMap } from "@/lib/dettes.functions";
import { listClientsNextRdv } from "@/lib/rendez-vous.functions";
import { useAddon } from "@/hooks/useAddon";
import { formatRdvCell } from "@/lib/rdv";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { isBirthdayToday } from "@/lib/birthday";
import { FeliciterButton } from "@/components/FeliciterButton";
import { CreatedByChip } from "@/components/CreatedByChip";
import { InscrireCampagneButton } from "@/components/campagnes/InscrireCampagneButton";
import { CIVILITES, composeNomComplet, splitNomComplet } from "@/lib/client-name";
import { Checkbox } from "@/components/ui/checkbox";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import {
  SortableTableHead,
  sortByColumn,
  type ColumnSort,
} from "@/components/SortableTableHead";

export const Route = createFileRoute("/dashboard/clients/")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <ClientsPage />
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
  cin?: string | null;
  mutuelle?: string | null;
  mutuelle_autre?: string | null;
  campagne_id?: string | null;
  ep_od?: number | null;
  ep_og?: number | null;
  created_at: string;
  created_by?: string | null;
  created_by_name?: string | null;
  has_commandes?: boolean;
  has_mutuelles?: boolean;
};

function formatYearAndAge(d: string | null | undefined): string {
  if (!d) return "—";
  const m = /^(\d{4})/.exec(d);
  if (!m) return "—";
  const year = parseInt(m[1], 10);
  if (!Number.isFinite(year)) return "—";
  const age = new Date().getFullYear() - year;
  return `${year} - ${age} ans`;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

type SortKey = "recent" | "name_asc" | "name_desc" | "dette_desc";

import { formatPhoneDisplay } from "@/lib/phone";
import { PhoneInput } from "@/components/PhoneInput";
import { sanitizeNameInput } from "@/lib/name";
const normalizePhone = (s: string) => s.replace(/[^\d]/g, "");
const normalizeCin = (s: string) => s.trim().toUpperCase();

type FormValues = {
  nom_complet: string;
  civilite: string | null;
  nom: string | null;
  prenom: string | null;
  date_naissance: string;
  email: string;
  telephone: string;
  adresse: string;
  cin: string | null;
  mutuelle: string | null;
  mutuelle_autre: string | null;
  whatsapp: string | null;
  ep_od: number | null;
  ep_og: number | null;
};

function ClientsPage() {
  const [desktopView, setDesktopView] = useDesktopView("clients");
  const t = useT();
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const frozen = useFrozen();

  const fetchList = useServerFn(listClients);
  const doCreate = useServerFn(createClient);
  const doUpdate = useServerFn(updateClient);
  const doDelete = useServerFn(deleteClient);

  const { data, isLoading } = useQuery({
    queryKey: ["clients"],
    queryFn: () => fetchList(),
  });

  const fetchDettesGlobal = useServerFn(listClientDebtsMap);
  const { data: dettesMap } = useQuery({
    queryKey: ["clients-dettes-global"],
    queryFn: () => fetchDettesGlobal(),
  });
  const dettes = (dettesMap as Record<string, number> | undefined) ?? {};

  const fetchLastCmd = useServerFn(listClientsLastCommande);
  const { data: lastCmdMap } = useQuery({
    queryKey: ["clients-last-commande"],
    queryFn: () => fetchLastCmd(),
  });
  const lastCmds = (lastCmdMap as Record<string, string> | undefined) ?? {};

  const fetchOngoing = useServerFn(listClientsOngoingCount);
  const { data: ongoingMap } = useQuery({
    queryKey: ["clients-ongoing-count"],
    queryFn: () => fetchOngoing(),
  });
  const ongoing = (ongoingMap as Record<string, number> | undefined) ?? {};

  const { enabled: rdvEnabled } = useAddon("rendez_vous" as any);
  const fetchNextRdv = useServerFn(listClientsNextRdv);
  const { data: nextRdvMap } = useQuery({
    queryKey: ["clients-next-rdv"],
    queryFn: () => fetchNextRdv(),
    enabled: rdvEnabled,
  });
  const nextRdvs = (nextRdvMap as Record<string, string> | undefined) ?? {};

  const [search, setSearch] = useState("");
  const [mutuelleFilter, setMutuelleFilter] = useState<string>("all");
  const [agentFilter, setAgentFilter] = useState<string>(
    role === "agent_vente" && user?.id ? user.id : "all",
  );
  const agentDefaultAppliedRef = useRef(false);
  useEffect(() => {
    if (agentDefaultAppliedRef.current) return;
    if (role === "agent_vente" && user?.id) {
      setAgentFilter(user.id);
      agentDefaultAppliedRef.current = true;
    } else if (role && role !== "agent_vente") {
      agentDefaultAppliedRef.current = true;
    }
  }, [role, user?.id]);
  const [debtOnly, setDebtOnly] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [birthdayOnly, setBirthdayOnly] = useState(false);
  const [onlyMissingPhone, setOnlyMissingPhone] = useState(false);
  const [sort, setSort] = useState<SortKey>("recent");
  const [colSort, setColSort] = useState<ColumnSort<"nom" | "naissance" | "telephone" | "en_cours" | "ep">>(null);

  const urlSearch = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  useEffect(() => {
    if ((urlSearch as { filtre?: string })?.filtre === "anniversaire") {
      setBirthdayOnly(true);
    }
  }, [urlSearch]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["clients"] });

  const createMut = useMutation({
    mutationFn: (input: FormValues) => doCreate({ data: input }),
    onSuccess: () => {
      toast.success("Client ajouté");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMut = useMutation({
    mutationFn: (input: FormValues & { id: string }) => doUpdate({ data: input }),
    onSuccess: () => {
      toast.success("Client mis à jour");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => doDelete({ data: { id } }),
    onSuccess: () => {
      toast.success("Client supprimé");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useListReset(() => {
    setSearch("");
    setMutuelleFilter("all");
    setAgentFilter("all");
    setDebtOnly(false);
    setActiveOnly(false);
    setBirthdayOnly(false);
    setOnlyMissingPhone(false);
    setSort("recent");
    setColSort(null);
  });

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState<Client | null>(null);

  const backTo = role ? ROLE_HOME[role] : "/dashboard/admin";
  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";

  const allClients = (data as Client[] | undefined) ?? [];
  const { data: agentsList } = useActiveAgents("agent_vente");
  const agentOptions = (agentsList ?? []) as { id: string; name: string }[];

  const mutuelleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of allClients) {
      const m = c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle;
      if (m) set.add(m);
    }
    return Array.from(set).sort();
  }, [allClients]);

  const now = Date.now();
  const ONE_YEAR = 365 * 24 * 3600 * 1000;

  const filtered = useMemo(() => {
    const q = normalize(search);
    let rows = allClients.filter((c) => {
      if (q) {
        const hay = [
          c.nom_complet ?? "",
          c.telephone ?? "",
          c.cin ?? "",
          c.mutuelle === "Autre" ? c.mutuelle_autre ?? "" : c.mutuelle ?? "",
          c.email ?? "",
        ]
          .map(normalize)
          .join(" ");
        if (!hay.includes(q)) return false;
        // Recherche active : on cherche parmi TOUS les clients (filtres ignorés).
        return true;
      }
      if (mutuelleFilter !== "all") {
        const m = c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle;
        if (m !== mutuelleFilter) return false;
      }
      if (agentFilter !== "all" && c.created_by !== agentFilter) return false;
      if (debtOnly && !((dettes[c.id] ?? 0) > 0)) return false;
      if (activeOnly) {
        const last = lastCmds[c.id];
        if (!last || now - new Date(last).getTime() > ONE_YEAR) return false;
      }
      if (birthdayOnly && !isBirthdayToday(c.date_naissance)) return false;
      if (onlyMissingPhone) {
        const wa = (c as Client & { whatsapp?: string | null }).whatsapp ?? null;
        if (isValidPhone(c.telephone) || isValidPhone(wa)) return false;
      }
      return true;
    });

    const cmpStr = (a: string, b: string) =>
      a.localeCompare(b, "fr", { sensitivity: "base" });
    rows = [...rows].sort((a, b) => {
      switch (sort) {
        case "name_asc":
          return cmpStr(a.nom_complet, b.nom_complet);
        case "name_desc":
          return cmpStr(b.nom_complet, a.nom_complet);
        case "dette_desc":
          return (dettes[b.id] ?? 0) - (dettes[a.id] ?? 0);
        case "recent":
        default: {
          const la = lastCmds[a.id] ?? a.created_at;
          const lb = lastCmds[b.id] ?? b.created_at;
          return lb.localeCompare(la);
        }
      }
    });
    if (colSort) {
      rows = sortByColumn(rows, colSort, (c, k) => {
        if (k === "nom") return c.nom_complet;
        if (k === "naissance") return c.date_naissance;
        if (k === "telephone") return c.telephone;
        if (k === "en_cours") return ongoing[c.id] ?? 0;
        if (k === "ep") {
          if (c.ep_od == null && c.ep_og == null) return null;
          return (c.ep_od ?? 0) + (c.ep_og ?? 0);
        }
        return "";
      });
    }
    return rows;
  }, [allClients, search, mutuelleFilter, agentFilter, debtOnly, activeOnly, birthdayOnly, onlyMissingPhone, sort, dettes, lastCmds, now, colSort, ongoing]);

  const birthdayCount = useMemo(
    () => allClients.filter((c) => isBirthdayToday(c.date_naissance)).length,
    [allClients],
  );

  const { page, setPage, visible, total, pagerProps } = usePagination(filtered, [
    search,
    mutuelleFilter,
    agentFilter,
    debtOnly,
    activeOnly,
    birthdayOnly,
    onlyMissingPhone,
    sort,
    colSort,
  ], { pageSizeKey: "clients" });

  return (
    <DashboardShell
      role={guardRole}
      title="Clients"
      subtitle="Gérez la liste des clients de l'entreprise."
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
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={allClients.length === 0}>
                <Download className="mr-2 h-4 w-4" /> Exporter
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => exportClientsCsv(allClients)}>
                Tous les clients (CSV)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportClientsVcf(allClients)}>
                Contacts téléphone (.vcf)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportClientsPhoneCsv(allClients)}>
                Contacts téléphone (CSV)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {!frozen && (
            <Button className="btn-add-accent" onClick={() => navigate({ to: "/dashboard/clients/nouveau" })}>
              <UserPlus className="mr-2 h-4 w-4" /> {t("btn.add_client")}
            </Button>
          )}
        </div>
      </div>

      <div className="mb-4 space-y-3">
        <ClientSearchAutocomplete
          value={search}
          onChange={setSearch}
          suggestions={allClients.map((c) => ({
            label: c.nom_complet,
            sub: c.telephone ?? null,
          }))}
          placeholder="Rechercher par nom, téléphone, CIN, mutuelle…"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMutuelleFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              mutuelleFilter === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Toutes mutuelles
          </button>
          {mutuelleOptions.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMutuelleFilter(m)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                mutuelleFilter === m
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card hover:bg-muted"
              }`}
            >
              {m}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-border" />
          <button
            type="button"
            onClick={() => setDebtOnly((v) => !v)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              debtOnly
                ? "border-red-500 bg-red-500 text-white"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Avec dette en cours
          </button>
          <button
            type="button"
            onClick={() => setActiveOnly((v) => !v)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              activeOnly
                ? "border-emerald-500 bg-emerald-500 text-white"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            Clients actifs (12 mois)
          </button>
          {role !== "agent_montage" && birthdayCount > 0 && (
            <button
              type="button"
              onClick={() => setBirthdayOnly((v) => !v)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                birthdayOnly
                  ? "border-pink-500 bg-pink-500 text-white"
                  : "border-border bg-card hover:bg-muted"
              }`}
            >
              🎂 Anniversaire ({birthdayCount})
            </button>
          )}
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
            <AlertCircle className="h-3.5 w-3.5" />
            Tél. absent
          </button>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Tri :</span>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger className="h-8 w-[220px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Dernière commande (récent)</SelectItem>
                <SelectItem value="name_asc">Nom A → Z</SelectItem>
                <SelectItem value="name_desc">Nom Z → A</SelectItem>
                <SelectItem value="dette_desc">Dette décroissante</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {agentOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Agent :</span>
            <Select value={agentFilter} onValueChange={setAgentFilter}>
              <SelectTrigger className="h-8 w-[240px]">
                <SelectValue placeholder="Tous les agents de vente" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les agents de vente</SelectItem>
                {agentOptions.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {filtered.length} client{filtered.length > 1 ? "s" : ""}
          {filtered.length !== allClients.length ? ` sur ${allClients.length}` : ""}
        </p>
      </div>

      <Pagination
        {...pagerProps}
      />

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "lg:block" : ""}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead sortKey="nom" currentSort={colSort} onSortChange={setColSort}>
                Nom complet
              </SortableTableHead>
              <SortableTableHead sortKey="ep" currentSort={colSort} onSortChange={setColSort}>
                Écarts pupillaires
              </SortableTableHead>
              <SortableTableHead sortKey="naissance" currentSort={colSort} onSortChange={setColSort}>
                Date de naissance
              </SortableTableHead>
              <SortableTableHead sortKey="telephone" currentSort={colSort} onSortChange={setColSort}>
                Téléphone
              </SortableTableHead>
              <SortableTableHead sortKey="en_cours" currentSort={colSort} onSortChange={setColSort}>
                Commandes en cours
              </SortableTableHead>
              {rdvEnabled && <TableHead>Rendez-vous</TableHead>}
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Aucun client.
                </TableCell>
              </TableRow>
            )}
            {visible.map((c) => (
              <TableRow
                key={c.id}
                className="cursor-pointer"
                onClick={() =>
                  navigate({ to: "/dashboard/clients/$id", params: { id: c.id } })
                }
              >
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    {c.nom_complet}
                    {c.mutuelle && (
                      <span className="inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-medium text-white">
                        {c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle}
                      </span>
                    )}
                    {c.campagne_id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate({
                            to: "/dashboard/campagnes/$id",
                            params: { id: c.campagne_id as string },
                          });
                        }}
                        className="inline-flex items-center rounded-full bg-cyan-600 px-2 py-0.5 text-[10px] font-medium text-white hover:opacity-85"
                      >
                        Campagne
                      </button>
                    )}
                    <InscrireCampagneButton clientId={c.id} compact />
                    {(dettes[c.id] ?? 0) > 0 && (
                      <span className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white">
                        Dette {dettes[c.id].toFixed(2)}
                      </span>
                    )}
                    {c.created_by_name && (
                      <CreatedByChip name={c.created_by_name} prefix="Créé par" />
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                  <span className="font-semibold text-foreground">OD</span> {c.ep_od != null ? c.ep_od : "—"}
                  {" / "}
                  <span className="font-semibold text-foreground">OG</span> {c.ep_og != null ? c.ep_og : "—"}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {formatYearAndAge(c.date_naissance)}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {c.telephone ? (
                    <a
                      href={telHref(c.telephone)}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:text-primary hover:underline"
                    >
                      {formatPhoneDisplay(c.telephone)}
                    </a>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-sm">
                  {(ongoing[c.id] ?? 0) > 0 ? (
                    <span className="inline-flex min-w-[1.75rem] items-center justify-center rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                      {ongoing[c.id]}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                {rdvEnabled && (
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {nextRdvs[c.id] ? formatRdvCell(nextRdvs[c.id]) : "—"}
                  </TableCell>
                )}
                <TableCell
                  className="text-right"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex justify-end gap-2">
                    {role !== "agent_montage" && isBirthdayToday(c.date_naissance) && (
                      <FeliciterButton
                        clientId={c.id}
                        nomComplet={c.nom_complet}
                        telephone={c.telephone}
                        whatsapp={(c as Client & { whatsapp?: string | null }).whatsapp ?? null}
                      />
                    )}
                  </div>

                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className={`space-y-3 ${desktopView === "grid" ? "lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "lg:hidden"}`}>
        {isLoading && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}
        {!isLoading && filtered.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucun client.
          </div>
        )}
        {visible.map((c) => (
          <div
            key={c.id}
            className="cursor-pointer rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/30"
            onClick={() =>
              navigate({ to: "/dashboard/clients/$id", params: { id: c.id } })
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-bold text-foreground">{c.nom_complet}</p>
              {c.mutuelle && (
                <span className="inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-medium text-white">
                  {c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle}
                </span>
              )}
              {(dettes[c.id] ?? 0) > 0 && (
                <span className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  Dette {dettes[c.id].toFixed(2)}
                </span>
              )}
              {c.created_by_name && (
                <CreatedByChip name={c.created_by_name} prefix="Créé par" />
              )}
              <InscrireCampagneButton clientId={c.id} compact />
            </div>
            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">
                📞{" "}
                {c.telephone ? (
                  <a
                    href={telHref(c.telephone)}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:text-primary hover:underline"
                  >
                    {formatPhoneDisplay(c.telephone)}
                  </a>
                ) : (
                  "—"
                )}
              </p>
              {(() => {
                const wa = (c as Client & { whatsapp?: string | null }).whatsapp ?? c.telephone;
                return wa ? (
                  <p className="font-semibold text-foreground">
                    💬{" "}
                    <a
                      href={waHref(wa)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {formatPhoneIntl(wa)}
                    </a>
                  </p>
                ) : null;
              })()}
              <p className="font-medium">🎂 {formatYearAndAge(c.date_naissance)}</p>
              <p>
                <span className="font-semibold text-foreground">Écarts pupillaires :</span>{" "}
                <span className="font-semibold text-foreground">OD</span> {c.ep_od != null ? c.ep_od : "—"}
                {" / "}
                <span className="font-semibold text-foreground">OG</span> {c.ep_og != null ? c.ep_og : "—"}
              </p>
              <p className="flex items-center gap-1.5">
                <span className="font-semibold text-foreground">Commandes en cours :</span>
                {(ongoing[c.id] ?? 0) > 0 ? (
                  <span className="inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                    {ongoing[c.id]}
                  </span>
                ) : (
                  <span>—</span>
                )}
              </p>
              {rdvEnabled && (
                <p>
                  <span className="font-semibold text-foreground">Rendez-vous :</span>{" "}
                  {nextRdvs[c.id] ? formatRdvCell(nextRdvs[c.id]) : "—"}
                </p>
              )}
            </div>
            <div
              className="mt-3 flex flex-wrap items-center justify-end gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {role !== "agent_montage" && isBirthdayToday(c.date_naissance) && (
                <FeliciterButton
                  clientId={c.id}
                  nomComplet={c.nom_complet}
                  telephone={c.telephone}
                  whatsapp={(c as Client & { whatsapp?: string | null }).whatsapp ?? null}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <Pagination
        {...pagerProps}
      />


      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <ClientFormDialog
            title="Modifier le client"
            submitLabel="Enregistrer"
            initial={editing}
            existing={(data as Client[] | undefined) ?? []}
            currentId={editing.id}
            submitting={updateMut.isPending}
            onSubmit={async (v) => {
              await updateMut.mutateAsync({ id: editing.id, ...v });
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleting}
        onOpenChange={(o: boolean) => !o && setDeleting(null)}
        title="Supprimer ce client ?"
        description={`Cette action est irréversible. ${deleting?.nom_complet ?? ""} sera retiré de la base.`}
        onConfirm={async () => {
          if (!deleting) return;
          await deleteMut.mutateAsync(deleting.id);
          setDeleting(null);
        }}
      />
    </DashboardShell>
  );
}

function ClientFormDialog({
  title,
  submitLabel,
  initial,
  existing,
  currentId,
  submitting,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initial?: Partial<FormValues>;
  existing: Client[];
  currentId?: string;
  submitting: boolean;
  onSubmit: (v: FormValues) => Promise<void>;
}) {
  const navigate = useNavigate();
  const seed = splitNomComplet(initial?.nom_complet ?? "");
  const [civilite, setCivilite] = useState<string>(
    (initial?.civilite as string | undefined) ?? seed.civilite ?? "",
  );
  const [prenom, setPrenom] = useState((initial?.prenom as string | undefined) ?? seed.prenom ?? "");
  const [nomFam, setNomFam] = useState((initial?.nom as string | undefined) ?? seed.nom ?? "");
  const [date, setDate] = useState(initial?.date_naissance ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [tel, setTel] = useState(initial?.telephone ?? "");
  const [adresse, setAdresse] = useState(initial?.adresse ?? "");
  const [epOd, setEpOd] = useState<string>(
    initial?.ep_od != null ? String(initial.ep_od) : "",
  );
  const [epOg, setEpOg] = useState<string>(
    initial?.ep_og != null ? String(initial.ep_og) : "",
  );
  const [extras, setExtras] = useState<ClientExtraValues>(() =>
    initial
      ? extrasFromClient({
          cin: initial.cin ?? null,
          mutuelle: initial.mutuelle ?? null,
          mutuelle_autre: initial.mutuelle_autre ?? null,
          whatsapp: initial.whatsapp ?? null,
          telephone: initial.telephone ?? "",
        })
      : emptyExtras(),
  );
  const [phoneDupConsent, setPhoneDupConsent] = useState(false);
  const [cinDupConsent, setCinDupConsent] = useState(false);
  const [nameDupConsent, setNameDupConsent] = useState(false);

  const telNorm = normalizePhone(tel);
  const phoneDup = telNorm.length >= 4
    ? existing.find(
        (c) => c.id !== currentId && normalizePhone(c.telephone ?? "") === telNorm,
      )
    : null;
  useEffect(() => {
    if (!phoneDup) setPhoneDupConsent(false);
  }, [phoneDup]);

  const cinValue = extras.cin?.trim() ?? "";
  const cinNorm = normalizeCin(cinValue);
  const cinDup = cinNorm.length >= 3
    ? existing.find(
        (c) => c.id !== currentId && normalizeCin(c.cin ?? "") === cinNorm,
      )
    : null;
  useEffect(() => {
    if (!cinDup) setCinDupConsent(false);
  }, [cinDup]);

  const prenomNorm = normalize(prenom);
  const nomNorm = normalize(nomFam);
  const nameDup = prenomNorm.length >= 2 && nomNorm.length >= 2
    ? existing.find((c) => {
        if (c.id === currentId) return false;
        const cp = normalize(c.prenom ?? "");
        const cn = normalize(c.nom ?? "");
        return cp === prenomNorm && cn === nomNorm;
      })
    : null;
  useEffect(() => {
    if (!nameDup) setNameDupConsent(false);
  }, [nameDup]);


  const goTo = (id: string) => navigate({ to: "/dashboard/clients/$id", params: { id } });

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            (phoneDup && !phoneDupConsent) ||
            (cinDup && !cinDupConsent) ||
            (nameDup && !nameDupConsent)
          )
            return;
          const telephone = tel.trim();
          const civ = civilite.trim();
          const pr = prenom.trim();
          const nm = nomFam.trim();
          const nomComplet = composeNomComplet({ civilite: civ, prenom: pr, nom: nm });
          await onSubmit({
            nom_complet: nomComplet,
            civilite: civ || null,
            prenom: pr || null,
            nom: nm || null,
            date_naissance: date,
            email: email.trim(),
            telephone,
            adresse: adresse.trim(),
            ep_od: epOd.trim() === "" ? null : parseFloat(epOd),
            ep_og: epOg.trim() === "" ? null : parseFloat(epOg),
            ...extrasToPayload(extras, telephone),
          });
        }}

      >
        <div className="grid grid-cols-[120px_1fr_1fr] gap-2">
          <div className="space-y-2">
            <Label htmlFor="cl-civ">Civilité</Label>
            <Select value={civilite || "__none"} onValueChange={(v) => setCivilite(v === "__none" ? "" : v)}>
              <SelectTrigger id="cl-civ">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">—</SelectItem>
                {CIVILITES.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="cl-prenom">Prénom</Label>
            <Input id="cl-prenom" value={prenom} onChange={(e) => setPrenom(sanitizeNameInput(e.target.value))} required maxLength={100} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cl-nom">Nom</Label>
            <Input id="cl-nom" value={nomFam} onChange={(e) => setNomFam(sanitizeNameInput(e.target.value))} required maxLength={100} />
          </div>
        </div>
        {nameDup && (
          <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
            <p className="text-xs text-amber-800 dark:text-amber-200">
              Un client avec ce prénom et ce nom existe déjà ({nameDup.nom_complet}).{" "}
              <button
                type="button"
                onClick={() => goTo(nameDup.id)}
                className="underline font-medium hover:no-underline"
              >
                Voir le client existant
              </button>
            </p>
            <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
              <Checkbox
                checked={nameDupConsent}
                onCheckedChange={(c) => setNameDupConsent(c === true)}
                className="mt-0.5"
              />
              <span>
                Je confirme vouloir créer un nouveau client avec ce même prénom et nom.
              </span>
            </label>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="cl-dob">Date de naissance</Label>
          <DateField id="cl-dob" value={date} onChange={setDate} fromYear={1900} toYear={new Date().getFullYear()} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="cl-email">Email</Label>
          <Input id="cl-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="cl-tel">Téléphone</Label>
          <PhoneInput
            id="cl-tel"
            value={tel}
            onChange={setTel}
            invalid={Boolean(phoneDup) && !phoneDupConsent}
          />
          {phoneDup && (
            <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
              <p className="text-xs text-amber-800 dark:text-amber-200">
                Un client avec ce numéro de téléphone existe déjà ({phoneDup.nom_complet}).{" "}
                <button
                  type="button"
                  onClick={() => goTo(phoneDup.id)}
                  className="underline font-medium hover:no-underline"
                >
                  Voir le client existant
                </button>
              </p>
              <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
                <Checkbox
                  checked={phoneDupConsent}
                  onCheckedChange={(c) => setPhoneDupConsent(c === true)}
                  className="mt-0.5"
                />
                <span>
                  Je confirme vouloir créer ce nouveau client avec ce numéro de téléphone déjà utilisé.
                </span>
              </label>
            </div>
          )}
        </div>
        <WhatsappToggleField value={extras} onChange={setExtras} idPrefix="cl" />
        <div className="space-y-2">
          <Label htmlFor="cl-adr">Adresse</Label>
          <Input id="cl-adr" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={500} />
        </div>
        <ClientExtraFields value={extras} onChange={setExtras} idPrefix="cl" />
        <div className="space-y-2 rounded-lg border border-border p-3">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Écarts pupillaires (mm)
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cl-epod" className="text-xs">EP OD</Label>
              <EpHpInput value={epOd} onChange={setEpOd} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cl-epog" className="text-xs">EP OG</Label>
              <EpHpInput value={epOg} onChange={setEpOg} />
            </div>
          </div>
        </div>
        {cinDup && (
          <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
            <p className="text-xs text-amber-800 dark:text-amber-200">
              Un client avec ce CIN existe déjà ({cinDup.nom_complet}).{" "}
              <button
                type="button"
                onClick={() => goTo(cinDup.id)}
                className="underline font-medium hover:no-underline"
              >
                Voir le client existant
              </button>
            </p>
            <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
              <Checkbox
                checked={cinDupConsent}
                onCheckedChange={(c) => setCinDupConsent(c === true)}
                className="mt-0.5"
              />
              <span>
                Je confirme vouloir créer ce nouveau client avec ce CIN déjà utilisé.
              </span>
            </label>
          </div>
        )}
        <DialogFooter>
          <Button
            type="submit"
            disabled={
              submitting ||
              (Boolean(phoneDup) && !phoneDupConsent) ||
              (Boolean(cinDup) && !cinDupConsent) ||
              (Boolean(nameDup) && !nameDupConsent)
            }
          >
            {submitting ? "Enregistrement…" : submitLabel}
          </Button>
        </DialogFooter>

      </form>
    </DialogContent>
  );
}
