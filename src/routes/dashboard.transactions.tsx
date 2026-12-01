import { useEffect, useMemo, useState } from "react";
import { useFrozen } from "@/hooks/useFrozen";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownCircle, ArrowLeft, ArrowUpCircle, Download, FileText, Pencil, Plus, Trash2, X } from "lucide-react";
import { exportTransactionsCsv, exportTransactionsPdf } from "@/lib/transactions-export";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
  createTransaction,
  deleteTransaction,
  getCurrentOpenCaisse,
  listAgentCaisseStatus,
  listTransactions,
  updateTransaction,
} from "@/lib/transactions.functions";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { TransactionDialog } from "@/components/TransactionDialog";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { cn } from "@/lib/utils";
import { TransactionReceiptButton } from "@/components/TransactionReceiptButton";
import { ReceiptDialog } from "@/components/ReceiptDialog";

export const Route = createFileRoute("/dashboard/transactions")({
  head: () => ({
    meta: [
      { title: "Transactions | Gestion caisse" },
      { name: "description", content: "Liste des entrées et sorties de caisse." },
      { property: "og:title", content: "Transactions | Gestion caisse" },
      { property: "og:description", content: "Liste des entrées et sorties de caisse." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    nouvelle:
      search.nouvelle === 1 || search.nouvelle === "1" ? 1 : undefined,
  }),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente", "agent_montage"]}>
      <TransactionsPage />
    </RoleGuard>
  ),
});

type Tx = {
  id: string;
  caisse_id: string;
  type: "entree" | "sortie";
  amount: number;
  description: string | null;
  created_at: string;
  created_by: string | null;
  created_by_user: { name: string; email: string } | null;
  agent_id: string | null;
  agent_user: { name: string; email: string } | null;
  caisse_status: string | null;
};

type SortKey = "date_desc" | "date_asc" | "amount_desc" | "amount_asc";

function TransactionsPage() {
  const [desktopView, setDesktopView] = useDesktopView("transactions");
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const frozen = useFrozen();
  const isAdmin = role === "admin";
  const isMontage = role === "agent_montage";
  const isVente = role === "agent_vente";
  const canSelectAgent = isAdmin || isMontage;

  const fetchOpen = useServerFn(getCurrentOpenCaisse);
  const fetchList = useServerFn(listTransactions);
  const fetchAgents = useServerFn(listAgentCaisseStatus);
  const doCreate = useServerFn(createTransaction);
  const doUpdate = useServerFn(updateTransaction);
  const doDelete = useServerFn(deleteTransaction);

  const { data: openCaisse, isLoading: openCaisseLoading } = useQuery({
    queryKey: ["caisse-open"],
    queryFn: () => fetchOpen(),
    enabled: isVente,
  });

  const { data: txs, isLoading } = useQuery({
    queryKey: ["transactions", canSelectAgent ? "all" : "self"],
    queryFn: () => fetchList({ data: {} }),
  });

  const { data: agentList } = useQuery({
    queryKey: ["agent-caisse-status"],
    queryFn: () => fetchAgents(),
    enabled: canSelectAgent,
    refetchInterval: 30_000,
  });

  const createMut = useMutation({
    mutationFn: (input: {
      type: "entree" | "sortie";
      amount: number;
      description?: string;
      target_agent_id?: string;
    }) => doCreate({ data: input }),
    onSuccess: () => {
      toast.success("Transaction enregistrée");
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMut = useMutation({
    mutationFn: (input: {
      id: string;
      type: "entree" | "sortie";
      amount: number;
      description?: string;
    }) => doUpdate({ data: input }),
    onSuccess: () => {
      toast.success("Transaction mise à jour");
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => doDelete({ data: { id } }),
    onSuccess: () => {
      toast.success("Transaction supprimée");
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [open, setOpen] = useState(false);
  const [createdReceipt, setCreatedReceipt] = useState<{ transaction: Tx; agentName: string | null } | null>(null);
  const [receiptPrintBlocked, setReceiptPrintBlocked] = useState(false);
  const { nouvelle } = Route.useSearch();
  useEffect(() => {
    if (nouvelle === 1) setOpen(true);
  }, [nouvelle]);
  const [editing, setEditing] = useState<Tx | null>(null);
  const [toDelete, setToDelete] = useState<Tx | null>(null);

  // Filters & sort
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [agentId, setAgentId] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<"" | "entree" | "sortie">("");
  const [createdById, setCreatedById] = useState<string>("");
  const [sort, setSort] = useState<SortKey>("date_desc");

  const backTo = role ? ROLE_HOME[role] : "/dashboard/admin";
  const guardRole =
    role === "agent_vente" ? "agent_vente" : role === "agent_montage" ? "agent_montage" : "admin";
  const noOpen = isVente && !openCaisseLoading && !openCaisse;
  const addDisabled = isVente ? (openCaisseLoading || !openCaisse) : false;
  const addTitle = noOpen ? "Aucune caisse ouverte" : undefined;

  // Liste unique des utilisateurs ayant effectué une transaction (pour le filtre).
  const createdByOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of ((txs as Tx[] | undefined) ?? [])) {
      if (t.created_by && t.created_by_user && !map.has(t.created_by)) {
        map.set(t.created_by, t.created_by_user.name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [txs]);

  const list = useMemo(() => {
    let all = ((txs as Tx[] | undefined) ?? []).filter((t) => {
      if (canSelectAgent && agentId && t.agent_id !== agentId) return false;
      if (typeFilter && t.type !== typeFilter) return false;
      if (createdById && t.created_by !== createdById) return false;
      if (dateFrom) {
        const from = new Date(dateFrom + "T00:00:00");
        if (new Date(t.created_at) < from) return false;
      }
      if (dateTo) {
        const to = new Date(dateTo + "T23:59:59.999");
        if (new Date(t.created_at) > to) return false;
      }
      return true;
    });
    all = [...all].sort((a, b) => {
      switch (sort) {
        case "date_asc":
          return +new Date(a.created_at) - +new Date(b.created_at);
        case "amount_desc":
          return Number(b.amount) - Number(a.amount);
        case "amount_asc":
          return Number(a.amount) - Number(b.amount);
        case "date_desc":
        default:
          return +new Date(b.created_at) - +new Date(a.created_at);
      }
    });
    return all;
  }, [txs, canSelectAgent, agentId, typeFilter, createdById, dateFrom, dateTo, sort]);

  const recap = useMemo(() => {
    let entrees = 0;
    let sorties = 0;
    for (const t of list) {
      const n = Number(t.amount) || 0;
      if (t.type === "entree") entrees += n;
      else sorties += n;
    }
    return { count: list.length, entrees, sorties, net: entrees - sorties };
  }, [list]);

  const { page, setPage, visible, total } = usePagination(list, [
    canSelectAgent,
    agentId,
    typeFilter,
    createdById,
    dateFrom,
    dateTo,
    sort,
  ]);

  const SORT_LABELS: Record<SortKey, string> = {
    date_desc: "Date (plus récent)",
    date_asc: "Date (plus ancien)",
    amount_desc: "Montant (élevé → bas)",
    amount_asc: "Montant (bas → élevé)",
  };

  const exportFilters = useMemo(
    () => ({
      dateFrom,
      dateTo,
      agentName:
        canSelectAgent && agentId
          ? ((agentList ?? []).find((a) => a.id === agentId)?.name ?? "—")
          : "",
      typeLabel: typeFilter === "entree" ? "Entrée" : typeFilter === "sortie" ? "Sortie" : "",
      createdByName: createdById
        ? (createdByOptions.find((u) => u.id === createdById)?.name ?? "—")
        : "",
      sortLabel: SORT_LABELS[sort],
    }),
    [dateFrom, dateTo, canSelectAgent, agentId, agentList, typeFilter, createdById, createdByOptions, sort],
  );

  const hasFilters =
    (canSelectAgent && agentId) || typeFilter || createdById || dateFrom || dateTo;
  const clearFilters = () => {
    setAgentId("");
    setTypeFilter("");
    setCreatedById("");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <DashboardShell
      role={guardRole}
      title="Transactions"
      subtitle={
        canSelectAgent
          ? "Toutes les entrées et sorties d'argent."
          : "Entrées et sorties d'argent liées à la caisse ouverte."
      }
      accent={
        guardRole === "admin"
          ? "bg-primary"
          : guardRole === "agent_montage"
            ? "bg-amber-500"
            : "bg-emerald-500"
      }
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
        <Dialog open={open} onOpenChange={setOpen}>
          {!frozen && (
            <DialogTrigger asChild>
              <Button disabled={addDisabled} title={addTitle}>
                <Plus className="mr-2 h-4 w-4" /> Ajouter une transaction
              </Button>
            </DialogTrigger>
          )}
          {open && (
            <TransactionDialog
              mode="create"
              submitting={createMut.isPending}
              canSelectAgent={canSelectAgent}
              agents={agentList ?? []}
              onSubmit={async (input) => {
                 const created = await createMut.mutateAsync(input);
                 const agentName = input.target_agent_id
                   ? agentList?.find((a) => a.id === input.target_agent_id)?.name ?? null
                   : ((txs as Tx[] | undefined) ?? []).find((t) => t.caisse_id === created.caisse_id)?.agent_user?.name ?? null;
                setOpen(false);
                 if (!isMontage) {
                   setReceiptPrintBlocked(false);
                   setCreatedReceipt({ transaction: created as Tx, agentName });
                 }
              }}
            />
          )}
        </Dialog>
        {!isMontage && createdReceipt && (
          <ReceiptDialog
            open
            onOpenChange={(isOpen) => { if (!isOpen) setCreatedReceipt(null); }}
            autoPrint={!receiptPrintBlocked}
            onPrintBlocked={() => setReceiptPrintBlocked(true)}
            title={createdReceipt.transaction.type === "entree" ? "Reçu entrée" : "Reçu sortie"}
            commandeId={null}
            numeroCommande={null}
            clientName={null}
            telephone={null}
            total={Number(createdReceipt.transaction.amount)}
            verse={Number(createdReceipt.transaction.amount)}
            reste={0}
            dateCreation={createdReceipt.transaction.created_at}
            salesAgentName={
              ((txs as Tx[] | undefined) ?? []).find((t) => t.id === createdReceipt.transaction.id)?.agent_user?.name
              ?? createdReceipt.agentName
            }
            transaction={{
              type: createdReceipt.transaction.type,
              description: createdReceipt.transaction.description,
              amount: Number(createdReceipt.transaction.amount),
            }}
          />
        )}
      </div>

      {isVente && noOpen && (
        <div className="mb-4 rounded-lg border border-dashed border-border bg-card/50 p-4 text-sm text-muted-foreground">
          Aucune caisse ouverte. Ouvrez une caisse pour enregistrer des
          transactions.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3">
        {canSelectAgent && (
          <div className="space-y-1">
            <Label htmlFor="f-agent" className="text-xs">Agent</Label>
            <select
              id="f-agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="">Tous les agents</option>
              {(agentList ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="f-from" className="text-xs">Du</Label>
          <DateField
            id="f-from"
            value={dateFrom}
            onChange={setDateFrom}
            className="w-[180px]"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-to" className="text-xs">Au</Label>
          <DateField
            id="f-to"
            value={dateTo}
            onChange={setDateTo}
            className="w-[180px]"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-type" className="text-xs">Type</Label>
          <select
            id="f-type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "" | "entree" | "sortie")}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">Tous les types</option>
            <option value="entree">Entrée</option>
            <option value="sortie">Sortie</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-by" className="text-xs">Effectué par</Label>
          <select
            id="f-by"
            value={createdById}
            onChange={(e) => setCreatedById(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">Tous les utilisateurs</option>
            {createdByOptions.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-sort" className="text-xs">Tri</Label>
          <select
            id="f-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="date_desc">Date (plus récent)</option>
            <option value="date_asc">Date (plus ancien)</option>
            <option value="amount_desc">Montant (élevé → bas)</option>
            <option value="amount_asc">Montant (bas → élevé)</option>
          </select>
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="mr-1 h-4 w-4" /> Réinitialiser
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={list.length === 0}
            onClick={async () => {
              try {
                await exportTransactionsPdf(list, exportFilters);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            <FileText className="mr-1 h-4 w-4" /> PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={list.length === 0}
            onClick={() => exportTransactionsCsv(list, exportFilters)}
          >
            <Download className="mr-1 h-4 w-4" /> CSV
          </Button>
          <span className="text-sm text-muted-foreground">
            {total} transaction{total > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">Transactions</div>
          <div className="mt-1 text-lg font-semibold">{recap.count}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">Total entrées</div>
          <div className="mt-1 text-lg font-semibold text-emerald-600">
            +{recap.entrees.toLocaleString("fr-FR", { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">Total sorties</div>
          <div className="mt-1 text-lg font-semibold text-destructive">
            −{recap.sorties.toLocaleString("fr-FR", { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">Résultat net</div>
          <div
            className={cn(
              "mt-1 text-lg font-semibold",
              recap.net >= 0 ? "text-emerald-600" : "text-destructive",
            )}
          >
            {recap.net >= 0 ? "+" : "−"}
            {Math.abs(recap.net).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>


      <Pagination
        currentPage={page}
        totalItems={total}
        pageSize={10}
        onPageChange={setPage}
        className="mb-2 mt-0"
      />

      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      {/* Mobile : cartes */}
      <div className={`space-y-3 ${desktopView === "grid" ? "md:hidden lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "md:hidden"}`}>
        {isLoading && (
          <div className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}
        {!isLoading && visible.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
            Aucune transaction.
          </div>
        )}
        {visible.map((t) => (
          <div key={t.id} className="rounded-xl border border-border bg-card p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="min-w-0">
                {t.type === "entree" ? (
                  <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20">
                    <ArrowDownCircle className="mr-1 h-3.5 w-3.5" /> Entrée
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    <ArrowUpCircle className="mr-1 h-3.5 w-3.5" /> Sortie
                  </Badge>
                )}
              </div>
              <div
                className={cn(
                  "shrink-0 text-base font-semibold",
                  t.type === "entree" ? "text-emerald-600" : "text-foreground",
                )}
              >
                {t.type === "sortie" ? "−" : "+"}
                {Number(t.amount).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="mt-2 break-words text-sm">{t.description ?? "—"}</div>

            <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
              {canSelectAgent && (
                <div>Agent (caisse) : {t.agent_user?.name ?? "—"}</div>
              )}
              <div>Effectué par : {t.created_by_user?.name ?? "—"}</div>
              <div>{new Date(t.created_at).toLocaleString("fr-FR")}</div>
            </div>

            <div className="mt-2 flex items-center justify-end gap-2 border-t border-border pt-2">
              {!isMontage && <TransactionReceiptButton
                type={t.type}
                description={t.description}
                amount={Number(t.amount)}
                dateCreation={t.created_at}
                salesAgentName={t.agent_user?.name ?? null}
              />}
              {!frozen && t.caisse_status === "open" && (
                <>
                <Button variant="outline" size="sm" onClick={() => setEditing(t)}>
                  <Pencil className="mr-1 h-4 w-4" /> Modifier
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setToDelete(t)}
                >
                  <Trash2 className="mr-1 h-4 w-4" /> Supprimer
                </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card ${desktopView === "list" ? "md:block" : "md:block lg:hidden"}`}>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Montant</TableHead>
              <TableHead>Description</TableHead>
              {canSelectAgent && <TableHead>Agent (caisse)</TableHead>}
              <TableHead>Effectué par</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="w-[100px] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={canSelectAgent ? 7 : 6} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={canSelectAgent ? 7 : 6} className="text-center text-muted-foreground">
                  Aucune transaction.
                </TableCell>
              </TableRow>
            )}
            {visible.map((t) => (
              <TableRow key={t.id} className="group">
                <TableCell>
                  {t.type === "entree" ? (
                    <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20">
                      <ArrowDownCircle className="mr-1 h-3.5 w-3.5" /> Entrée
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <ArrowUpCircle className="mr-1 h-3.5 w-3.5" /> Sortie
                    </Badge>
                  )}
                </TableCell>
                <TableCell
                  className={`font-medium ${
                    t.type === "entree" ? "text-emerald-600" : "text-foreground"
                  }`}
                >
                  {t.type === "sortie" ? "−" : "+"}
                  {Number(t.amount).toLocaleString("fr-FR", {
                    minimumFractionDigits: 2,
                  })}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {t.description ?? "—"}
                </TableCell>
                {canSelectAgent && (
                  <TableCell className="text-sm">
                    {t.agent_user ? (
                      <span title={t.agent_user.email}>{t.agent_user.name}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell className="text-sm">
                  {t.created_by_user ? (
                    <span title={t.created_by_user.email}>{t.created_by_user.name}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(t.created_at).toLocaleString("fr-FR")}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                    {!isMontage && <TransactionReceiptButton
                      compact
                      type={t.type}
                      description={t.description}
                      amount={Number(t.amount)}
                      dateCreation={t.created_at}
                      salesAgentName={t.agent_user?.name ?? null}
                    />}
                    {!frozen && t.caisse_status === "open" && (
                      <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setEditing(t)}
                        aria-label="Modifier"
                        title="Modifier"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => setToDelete(t)}
                        aria-label="Supprimer"
                        title="Supprimer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Pagination
        currentPage={page}
        totalItems={total}
        pageSize={10}
        onPageChange={setPage}
      />

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <TransactionDialog
            mode="edit"
            initial={{
              type: editing.type,
              amount: String(editing.amount),
              description: editing.description ?? "",
            }}
            submitting={updateMut.isPending}
            canSelectAgent={false}
            agents={[]}
            onSubmit={async (input) => {
              await updateMut.mutateAsync({
                id: editing.id,
                type: input.type,
                amount: input.amount,
                description: input.description,
              });
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <DeleteConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Supprimer cette transaction ?"
        description="Cette action est irréversible et recalculera le solde de la caisse."
        onConfirm={async () => {
          if (!toDelete) return;
          await deleteMut.mutateAsync(toDelete.id);
          setToDelete(null);
        }}
      />
    </DashboardShell>
  );
}


