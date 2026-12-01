import { useMemo, useState } from "react";
import { useListReset } from "@/lib/list-reset";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CreditCard, MessageCircle, CheckCircle2, Pencil, Copy, Search, X, AlertCircle } from "lucide-react";
import { isValidPhone, PHONE_MISSING_LABEL } from "@/lib/phone";
import { Input } from "@/components/ui/input";
import { DashboardShell } from "@/components/DashboardShell";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useAuth } from "@/lib/auth";
import { useFrozen } from "@/hooks/useFrozen";
import {
  listCartes,
  markCarteEnvoyee,
  CARTE_TYPE_VERRE_LABELS,
  type CarteWithRelations,
} from "@/lib/cartes.functions";
import { TYPE_COLORS, TYPE_LABELS } from "@/lib/commande-labels";
import { CarteWhatsappDialog } from "@/components/CarteWhatsappDialog";
import { ClientPhoneMissingChip } from "@/components/ClientPhoneMissingChip";

export const Route = createFileRoute("/dashboard/cartes")({
  component: CartesPage,
});

function CartesPage() {
  const { role } = useAuth();
  if (!role) return null;
  return (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="gestion_carte">
        <DashboardShell
          role={role}
          title="Cartes d'authenticité"
          subtitle="Cartes de correction émises pour les clients"
          accent="bg-primary"
        >
          <CartesList />
        </DashboardShell>
      </AddonGuard>
    </RoleGuard>
  );
}

type Grouped = {
  clientId: string;
  clientNom: string;
  whatsapp: string | null;
  telephone: string | null;
  cartes: CarteWithRelations[];
  latestCreatedAt: string;
};

function groupByClient(rows: CarteWithRelations[]): Grouped[] {
  const map = new Map<string, Grouped>();
  for (const r of rows) {
    const id = r.client_id;
    if (!map.has(id)) {
      map.set(id, {
        clientId: id,
        clientNom: r.clients?.nom_complet ?? "—",
        whatsapp: r.clients?.whatsapp ?? null,
        telephone: r.clients?.telephone ?? null,
        cartes: [],
        latestCreatedAt: r.created_at,
      });
    }
    const g = map.get(id)!;
    g.cartes.push(r);
    if (r.created_at > g.latestCreatedAt) g.latestCreatedAt = r.created_at;
  }
  return [...map.values()];
}

type StatutFilter = "non_envoyee" | "envoyee" | "toutes";
type SortOrder = "date_desc" | "date_asc";

function CartesList() {
  const [desktopView, setDesktopView] = useDesktopView("cartes", "grid");
  const { role, user } = useAuth();
  const frozen = useFrozen();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const onlyMine = role === "agent_vente";

  const { data = [], isLoading } = useQuery({
    queryKey: ["cartes", role, user?.id],
    queryFn: () => listCartes({ onlyMine, userId: user?.id ?? null }),
  });

  const [statut, setStatut] = useState<StatutFilter>("non_envoyee");
  const [sortOrder, setSortOrder] = useState<SortOrder>("date_desc");
  const [search, setSearch] = useState("");
  const [onlyMissingPhone, setOnlyMissingPhone] = useState(false);

  useListReset(() => {
    setStatut("non_envoyee");
    setSortOrder("date_desc");
    setSearch("");
    setOnlyMissingPhone(false);
  });

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    // Recherche active : on cherche dans TOUTES les cartes (filtres ignorés).
    let base = term
      ? data
      : statut === "toutes"
        ? data
        : data.filter((c) => c.statut_envoi === statut);
    if (!term && onlyMissingPhone) {
      base = base.filter(
        (c) => !isValidPhone(c.clients?.whatsapp) && !isValidPhone(c.clients?.telephone),
      );
    }
    const searched = term
      ? base.filter((c) => {
          const client = c.clients;
          const cmd = c.commandes;
          const hay = [
            client?.nom_complet,
            client?.telephone,
            client?.whatsapp,
            cmd?.numero_commande,
            CARTE_TYPE_VERRE_LABELS[c.type_verre],
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return hay.includes(term);
        })
      : base;

    // Si un client a une carte VP (vision de près = VL + addition),
    // masquer ses cartes VL pour éviter les doublons.
    const clientsWithVp = new Set(
      searched.filter((c) => c.commandes?.type === "vision_pres").map((c) => c.client_id),
    );
    return searched.filter(
      (c) => !(c.commandes?.type === "vision_loin" && clientsWithVp.has(c.client_id)),
    );
  }, [data, statut, search, onlyMissingPhone]);


  const statutCounts = useMemo(() => ({
    non_envoyee: data.filter((c) => c.statut_envoi === "non_envoyee").length,
    envoyee: data.filter((c) => c.statut_envoi === "envoyee").length,
    toutes: data.length,
  }), [data]);

  const STATUT_CHIPS: { id: StatutFilter; label: string; colorActive: string }[] = [
    { id: "non_envoyee", label: "Pas encore envoyée", colorActive: "bg-amber-500 text-white border-amber-500" },
    { id: "envoyee", label: "Envoyée", colorActive: "bg-emerald-500 text-white border-emerald-500" },
    { id: "toutes", label: "Toutes", colorActive: "bg-primary text-primary-foreground border-primary" },
  ];

  const groups = useMemo(() => {
    const g = groupByClient(filteredRows);
    g.sort((a, b) =>
      sortOrder === "date_desc"
        ? b.latestCreatedAt.localeCompare(a.latestCreatedAt)
        : a.latestCreatedAt.localeCompare(b.latestCreatedAt),
    );
    return g;
  }, [filteredRows, sortOrder]);

  const { page, setPage, visible, total, pagerProps } = usePagination(
    groups,
    [statut, sortOrder, search, onlyMissingPhone],
    { pageSize: 10, pageSizeKey: "cartes" },
  );

  const markMut = useMutation({
    mutationFn: (id: string) => markCarteEnvoyee(id),
    onSuccess: () => {
      toast.success("Carte marquée comme envoyée");
      qc.invalidateQueries({ queryKey: ["cartes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [waTarget, setWaTarget] = useState<Grouped | null>(null);
  const [copyTarget, setCopyTarget] = useState<Grouped | null>(null);


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Statut</label>
            <div className="flex flex-wrap items-center gap-2">
              {STATUT_CHIPS.map((chip) => {
                const active = statut === chip.id;
                const count = statutCounts[chip.id];
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatut(chip.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? chip.colorActive
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {chip.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Tri</label>
            <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as SortOrder)}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="date_desc">Date (plus récent)</SelectItem>
                <SelectItem value="date_asc">Date (plus ancien)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="relative min-w-[220px] flex-1 space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Recherche</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Client, téléphone, N° commande…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-white pl-8 pr-8 dark:bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Effacer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Téléphone</label>
            <button
              type="button"
              onClick={() => setOnlyMissingPhone((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                onlyMissingPhone
                  ? "border-amber-500 bg-amber-500 text-white"
                  : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
              }`}
              title="Afficher uniquement les clients dont le n° de téléphone est absent ou erroné"
            >
              <AlertCircle className="h-3 w-3" /> Tél. absent
            </button>
          </div>
        </div>
        <div className="text-sm text-muted-foreground">
          {total} client{total > 1 ? "s" : ""}
        </div>
      </div>

      {groups.length > 0 && (
        <Pagination
          {...pagerProps}
          className="mt-0"
        />
      )}

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-lg border border-border bg-card ${desktopView === "list" ? "lg:block" : ""}`}>
        <Table>
          <TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Cartes</TableHead><TableHead>Statut</TableHead><TableHead>Dernière émission</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {visible.map((g) => {
              const allSent = g.cartes.every((c) => c.statut_envoi === "envoyee");
              const hasValidNum = isValidPhone(g.whatsapp) || isValidPhone(g.telephone);
              return <TableRow key={g.clientId}>
                <TableCell className="font-medium">{g.clientNom}</TableCell>
                <TableCell>{g.cartes.map((c) => `${c.commandes?.numero_commande ?? "—"} · ${CARTE_TYPE_VERRE_LABELS[c.type_verre]}`).join(", ")}</TableCell>
                <TableCell><Badge variant="outline">{allSent ? "Envoyée" : "Non envoyée"}</Badge></TableCell>
                <TableCell>{g.latestCreatedAt.slice(0, 10)}</TableCell>
                <TableCell><div className="flex justify-end gap-1">
                  {!allSent && !frozen && hasValidNum && <Button size="sm" variant="outline" title="WhatsApp" onClick={() => setWaTarget(g)}><MessageCircle className="h-4 w-4" /></Button>}
                  {!allSent && !frozen && <Button size="sm" variant="outline" disabled={markMut.isPending} onClick={() => g.cartes.filter((c) => c.statut_envoi !== "envoyee").forEach((c) => markMut.mutate(c.id))}><CheckCircle2 className="h-4 w-4" /> Marquer envoyée</Button>}
                  {g.cartes[0] && <Button size="sm" variant="ghost" title="Ouvrir la carte" onClick={() => navigate({ to: "/dashboard/commandes/carte/$id", params: { id: g.cartes[0].commande_id } })}><Pencil className="h-4 w-4" /></Button>}
                </div></TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
      </div>
      <div className={`space-y-3 ${desktopView === "grid" ? "lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "lg:hidden"}`}>
        {visible.map((g) => {
          const allSent = g.cartes.every((c) => c.statut_envoi === "envoyee");
          const types = [
            ...new Set(g.cartes.map((c) => CARTE_TYPE_VERRE_LABELS[c.type_verre])),
          ].join(", ");
          const minIssue = g.cartes.map((c) => c.date_issue).sort()[0];
          const maxExp = g.cartes.map((c) => c.date_expiration).sort().slice(-1)[0];
          const hasValidNum = isValidPhone(g.whatsapp) || isValidPhone(g.telephone);

          const latestCommandeId = g.cartes[0]?.commande_id ?? null;

          return (
            <div
              key={g.clientId}
              className={`rounded-lg border p-4 ${
                !hasValidNum
                  ? "border-red-300 bg-red-50/60 dark:border-red-800 dark:bg-red-950/20"
                  : "border bg-card"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-primary" />
                    <span className="font-semibold">{g.clientNom}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {types} · Issue {minIssue} → Expiration {maxExp}
                  </div>
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">

                  {allSent ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    >
                      Envoyée
                    </Badge>
                  ) : (
                    <Badge variant="outline">Non envoyée</Badge>
                  )}
                  {!allSent && !frozen && !hasValidNum && latestCommandeId && (
                    <ClientPhoneMissingChip
                      clientId={g.clientId}
                      telephone={g.telephone}
                      whatsapp={g.whatsapp}
                      showChip={false}
                      onSaved={() =>
                        navigate({
                          to: "/dashboard/commandes/carte/$id",
                          params: { id: latestCommandeId },
                        })
                      }
                    />
                  )}
                  {!allSent && !frozen && hasValidNum && (
                    <Button size="sm" variant="outline" onClick={() => setWaTarget(g)}>
                      <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                    </Button>
                  )}
                  {!allSent && !frozen && hasValidNum && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-foreground"
                      title="Copier le message"
                      onClick={() => setCopyTarget(g)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  )}


                  {!allSent && !frozen && (
                    <Button
                      size="sm"
                      onClick={() =>
                        g.cartes
                          .filter((c) => c.statut_envoi !== "envoyee")
                          .forEach((c) => markMut.mutate(c.id))
                      }
                      disabled={markMut.isPending}
                    >
                      <CheckCircle2 className="mr-1 h-4 w-4" /> Marquer envoyée
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {g.cartes.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded border bg-background px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">
                        {c.commandes?.numero_commande ?? "—"} ·{" "}
                        {CARTE_TYPE_VERRE_LABELS[c.type_verre]}
                      </span>
                      {c.commandes?.type && (
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            TYPE_COLORS[c.commandes.type] ?? "bg-violet-500 text-white"
                          }`}
                        >
                          {TYPE_LABELS[c.commandes.type] ?? c.commandes.type}
                        </span>
                      )}
                    </div>
                      <div className="text-xs text-muted-foreground">
                        Issue {c.date_issue} · Exp. {c.date_expiration}
                      </div>
                    </div>
                    {!frozen && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          navigate({
                            to: "/dashboard/commandes/carte/$id",
                            params: { id: c.commande_id },
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {groups.length > 0 && (
        <Pagination
          {...pagerProps}
        />
      )}

      <CarteWhatsappDialog
        open={Boolean(waTarget)}
        onOpenChange={(o) => { if (!o) setWaTarget(null); }}
        clientNom={waTarget?.clientNom ?? null}
        telephone={waTarget?.telephone ?? null}
        whatsapp={waTarget?.whatsapp ?? null}
      />
      <CarteWhatsappDialog
        open={Boolean(copyTarget)}
        onOpenChange={(o) => { if (!o) setCopyTarget(null); }}
        clientNom={copyTarget?.clientNom ?? null}
        telephone={copyTarget?.telephone ?? null}
        whatsapp={copyTarget?.whatsapp ?? null}
        mode="copy"
      />

    </div>
  );
}
