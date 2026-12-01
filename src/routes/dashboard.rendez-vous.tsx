import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Copy, Check, Printer, ArrowUpDown } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { DateField } from "@/components/ui/date-field";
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useAuth } from "@/lib/auth";
import { useFrozen } from "@/hooks/useFrozen";
import {
  listRendezVous,
  markRdvRappele,
  type RdvRow,
} from "@/lib/rendez-vous.functions";
import {
  formatFrDate,
  formatRdvCell,
  shiftIso,
  todayIso,
  RDV_REMINDER_LEAD_DAYS,
} from "@/lib/rdv";
import { openRdvPrint } from "@/lib/rdv-print";
import { pickupWhatsappNumber } from "@/lib/whatsapp-pickup";
import { useEntreprise, type Entreprise } from "@/hooks/useEntreprise";
import { buildSignature } from "@/lib/whatsapp-messages";

export const Route = createFileRoute("/dashboard/rendez-vous")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon={"rendez_vous" as any} fallback="/dashboard">
        <RendezVousPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

type Preset = "today" | "custom";
type SortOrder = "sooner" | "later";

function buildRdvMessage(row: RdvRow, entreprise: Entreprise | null | undefined): string {
  const nom = (row.client_nom ?? "").trim() || "Cher client";
  const societe = entreprise?.nom || "notre magasin";
  const isYearly = row.rdv_duree_mois >= 12;

  if (isYearly) {
    const fr =
      `Bonjour ${nom}, nous espérons que vous allez bien. ` +
      `Cela fait déjà un an depuis votre dernière commande chez ${societe}. ` +
      `Nous vous invitons à passer pour un contrôle gratuit de votre vue et de vos verres, afin de vérifier que votre correction est toujours adaptée. ` +
      `Au plaisir de vous revoir.`;
    const ar =
      `مرحباً ${nom}، نتمنى أن تكونوا بخير. ` +
      `مرّت سنة على آخر طلبية لديكم في ${societe}. ` +
      `ندعوكم للمرور لفحص مجاني لنظركم وزجاج نظارتكم للتأكد من أن التصحيح لا يزال مناسباً. ` +
      `نتشرف باستقبالكم.`;
    return `${fr}\n\n${ar}${buildSignature(entreprise ?? null)}`;
  }

  const fr =
    `Bonjour ${nom}, nous espérons que vous allez bien. ` +
    `Dans le cadre du suivi de votre correction visuelle chez ${societe}, nous vous invitons à passer à l'agence pour un contrôle et vérifier que tout est en ordre. ` +
    `Bien cordialement.`;
  const ar =
    `مرحباً ${nom}، نتمنى أن تكونوا بخير. ` +
    `في إطار متابعة تصحيح نظركم لدى ${societe}، ندعوكم للمرور إلى المحل للقيام بفحص والتأكد من أن كل شيء على ما يرام. ` +
    `مع تحياتنا.`;
  return `${fr}\n\n${ar}${buildSignature(entreprise ?? null)}`;
}

function waHref(row: RdvRow, entreprise: Entreprise | null | undefined): string | null {
  const num = pickupWhatsappNumber(row.telephone, row.whatsapp);
  if (!num) return null;
  const digits = num.replace(/[^\d]/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildRdvMessage(row, entreprise))}`;
}

function RendezVousPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const frozen = useFrozen();
  const qc = useQueryClient();
  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const { entreprise } = useEntreprise();

  const fetchAll = useServerFn(listRendezVous);
  const doMark = useServerFn(markRdvRappele);

  const { data, isLoading } = useQuery({
    queryKey: ["rendez-vous"],
    queryFn: () => fetchAll(),
  });
  const rows = (data as RdvRow[] | undefined) ?? [];

  const [preset, setPreset] = useState<Preset>("today");
  const [dateFrom, setDateFrom] = useState<string>(todayIso());
  const [dateTo, setDateTo] = useState<string>(todayIso());
  const [sortOrder, setSortOrder] = useState<SortOrder>("sooner");
  const [copied, setCopied] = useState<string | null>(null);

  const range = useMemo(() => {
    if (preset === "today") {
      const t = todayIso();
      return { from: t, to: t };
    }
    return { from: dateFrom, to: dateTo };
  }, [preset, dateFrom, dateTo]);

  const inWindow = (r: RdvRow, from: string, to: string) => {
    // Include when [from..to] intersects the visible reminder window
    // [reminder - LEAD .. reminder]
    const windowStart = shiftIso(r.reminder_date, -RDV_REMINDER_LEAD_DAYS);
    const windowEnd = r.reminder_date;
    return windowStart <= to && windowEnd >= from;
  };

  const sortByDate = (a: RdvRow, b: RdvRow) => {
    const dir = sortOrder === "sooner" ? 1 : -1;
    return a.reminder_date < b.reminder_date ? -dir : dir;
  };

  const rappelList = useMemo(
    () =>
      rows
        .filter((r) => !r.rappele_at && inWindow(r, range.from, range.to))
        .sort(sortByDate),
    [rows, range, sortOrder],
  );
  const rappelesList = useMemo(
    () =>
      rows
        .filter((r) => r.rappele_at && inWindow(r, range.from, range.to))
        .sort(sortByDate),
    [rows, range, sortOrder],
  );

  const markMut = useMutation({
    mutationFn: (id: string) => doMark({ data: { commande_id: id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rendez-vous"] });
      qc.invalidateQueries({ queryKey: ["rdv-today-count"] });
      toast.success("Marqué comme rappelé");
    },
    onError: (e: Error) => toast.error(e.message),
  });


  async function copyMessage(row: RdvRow) {
    try {
      await navigator.clipboard.writeText(buildRdvMessage(row, entreprise));
      setCopied(row.commande_id);
      setTimeout(() => setCopied(null), 1500);
      toast.success("Message copié");
    } catch {
      toast.error("Impossible de copier");
    }
  }

  function exportPdf(tabTitle: string, list: RdvRow[]) {
    const rangeLabel =
      preset === "today"
        ? `Aujourd'hui (${formatFrDate(todayIso())})`
        : `${formatFrDate(dateFrom)} → ${formatFrDate(dateTo)}`;
    openRdvPrint({ title: `Rendez-vous — ${tabTitle}`, rangeLabel, rows: list });
  }

  const renderFilters = (tabTitle: string, list: RdvRow[]) => (
    <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Filtre :</span>
        <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
          <SelectTrigger className="h-8 w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Aujourd'hui</SelectItem>
            <SelectItem value="custom">Plage personnalisée</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-2">
          <DateField value={dateFrom} onChange={setDateFrom} />
          <span className="text-muted-foreground">→</span>
          <DateField value={dateTo} onChange={setDateTo} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
        <Select
          value={sortOrder}
          onValueChange={(v) => setSortOrder(v as SortOrder)}
        >
          <SelectTrigger className="h-8 w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sooner">Plus proche d'abord</SelectItem>
            <SelectItem value="later">Plus loin d'abord</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={() => exportPdf(tabTitle, list)}
          className="ml-auto"
        >
          <Printer className="mr-2 h-4 w-4" /> Exporter PDF
        </Button>
      </div>
    </div>
  );

  return (
    <DashboardShell
      role={guardRole}
      title="Rendez-vous"
      subtitle="Rappels des rendez-vous clients."
      accent="bg-primary"
    >
      <BackButton fallback="/dashboard" />
      <Tabs defaultValue="a_rappeler" className="mt-4">
        <TabsList>
          <TabsTrigger value="a_rappeler">
            À rappeler ({rappelList.length})
          </TabsTrigger>
          <TabsTrigger value="rappeles">
            Rappelés ({rappelesList.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="a_rappeler">
          {renderFilters("À rappeler", rappelList)}
          <RdvList
            title="À rappeler"
            rows={rappelList}
            isLoading={isLoading}
            navigate={navigate}
            renderActions={(r) => (
              <div className="flex flex-wrap justify-end gap-2 print:hidden">
                {waHref(r, entreprise) && (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={waHref(r, entreprise)!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> WhatsApp
                    </a>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyMessage(r)}
                >
                  {copied === r.commande_id ? (
                    <>
                      <Check className="mr-1.5 h-3.5 w-3.5" /> Copié
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Copier
                    </>
                  )}
                </Button>
                {!frozen && (
                  <Button
                    size="sm"
                    onClick={() => markMut.mutate(r.commande_id)}
                    disabled={markMut.isPending}
                  >
                    <Check className="mr-1.5 h-3.5 w-3.5" /> Marquer rappelé
                  </Button>
                )}
              </div>
            )}
          />
        </TabsContent>

        <TabsContent value="rappeles">
          {renderFilters("Rappelés", rappelesList)}
          <RdvList
            title="Rappelés"
            rows={rappelesList}
            isLoading={isLoading}
            navigate={navigate}
            renderActions={() => null}
          />
        </TabsContent>
      </Tabs>
    </DashboardShell>
  );
}

function RdvList({
  title,
  rows,
  isLoading,
  navigate,
  renderActions,
}: {
  title: string;
  rows: RdvRow[];
  isLoading: boolean;
  navigate: ReturnType<typeof useNavigate>;
  renderActions: (r: RdvRow) => React.ReactNode;
}) {
  const [desktopView, setDesktopView] = useDesktopView("rendez-vous");
  const paged = usePagination(rows, [rows.length], { pageSize: 10 });
  return (
    <div>
      <div className="print:hidden">
        <Pagination
          currentPage={paged.page}
          totalItems={paged.total}
          pageSize={10}
          onPageChange={paged.setPage}
        />
      </div>
      <h2 className="mb-2 hidden text-lg font-bold print:block">
        {title} — {rows.length} client{rows.length > 1 ? "s" : ""}
      </h2>
      <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
      <div className={`hidden overflow-x-auto rounded-xl border border-border bg-card print:block ${desktopView === "list" ? "md:block" : "md:block lg:hidden"}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead>Commande</TableHead>
              <TableHead>Rendez-vous</TableHead>
              <TableHead className="text-right print:hidden">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  Aucun rendez-vous.
                </TableCell>
              </TableRow>
            )}
            {paged.visible.map((r) => (
              <TableRow key={r.commande_id}>
                <TableCell className="font-medium">
                  <Link
                    to="/dashboard/clients/$id"
                    params={{ id: r.client_id }}
                    className="hover:underline"
                  >
                    {r.client_nom}
                  </Link>
                </TableCell>
                <TableCell>
                  <Link
                    to="/dashboard/commandes/$id"
                    params={{ id: r.commande_id }}
                    className="text-primary hover:underline"
                  >
                    #{r.numero_commande ?? "—"}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {formatRdvCell(r.reminder_date)}
                </TableCell>
                <TableCell className="text-right print:hidden">
                  {renderActions(r)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className={`space-y-3 print:hidden ${desktopView === "grid" ? "md:hidden lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "md:hidden"}`}>
        {isLoading && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}
        {!isLoading && rows.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucun rendez-vous.
          </div>
        )}
        {paged.visible.map((r) => (
          <div
            key={r.commande_id}
            className="rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <Link
                to="/dashboard/clients/$id"
                params={{ id: r.client_id }}
                className="text-base font-bold text-foreground hover:underline"
              >
                {r.client_nom}
              </Link>
              <Link
                to="/dashboard/commandes/$id"
                params={{ id: r.commande_id }}
                className="shrink-0 text-sm text-primary hover:underline"
              >
                #{r.numero_commande ?? "—"}
              </Link>
            </div>
            <p className="mt-1 text-sm">
              <span className="font-semibold text-foreground">Rendez-vous :</span>{" "}
              <span className="text-amber-700 dark:text-amber-400">
                {formatRdvCell(r.reminder_date)}
              </span>
            </p>
            <div className="mt-3">{renderActions(r)}</div>
          </div>
        ))}
      </div>

      <div className="print:hidden">
        <Pagination
          currentPage={paged.page}
          totalItems={paged.total}
          pageSize={10}
          onPageChange={paged.setPage}
        />
      </div>
    </div>
  );
}
