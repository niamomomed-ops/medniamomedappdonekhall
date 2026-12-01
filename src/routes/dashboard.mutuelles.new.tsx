import { useT } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Check, Search } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CorrectionInput } from "@/components/CorrectionInput";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination } from "@/components/ui/AppPagination";
import { usePagination } from "@/hooks/usePagination";
import { useAuth, type AppRole } from "@/lib/auth";
import { listClientsForMutuelle } from "@/lib/clients.functions";
import { listCommandesForClient } from "@/lib/prescriptions.functions";
import { createDemandeMutuelle } from "@/lib/mutuelles.functions";
import {
  BeneficiaireFormBlock,
  emptyBeneficiaire,
  isBeneficiaireValid,
  resolveBeneficiaireOrganisme,
  OrganismePicker,
  type BeneficiaireValues,
} from "@/components/BeneficiaireFormBlock";
import { MUTUELLE_OPTIONS } from "@/components/ClientExtraFields";
import { cn } from "@/lib/utils";

const searchSchema = z.object({ client_id: z.string().uuid().optional() });

export const Route = createFileRoute("/dashboard/mutuelles/new")({
  validateSearch: (s) => searchSchema.parse(s),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <MutuelleNewPage />
    </RoleGuard>
  ),
});

const fmt = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const TYPE_LABELS: Record<string, string> = {
  vision_loin: "Vision de loin",
  vision_pres: "Vision de près",
  double_foyer: "Double foyer",
  progressif: "Progressif",
  lentilles: "Lentilles",
};

const SC_TYPE_LABELS: Record<string, string> = {
  vl: "Vision de loin (VL)",
  vp: "Vision de près (VP)",
  vl_vp: "VL + VP",
  autre: "Autre",
};

type SansCommandeValues = {
  type: "" | "vl" | "vp" | "vl_vp" | "autre";
  type_autre: string;
  a_remplir_admin: boolean;
  od_s: string;
  od_c: string;
  od_a: string;
  og_s: string;
  og_c: string;
  og_a: string;
  addition: string;
  total: string;
  organisme: string;
  organisme_autre: string;
};

const emptySansCommande = (): SansCommandeValues => ({
  type: "",
  type_autre: "",
  a_remplir_admin: false,
  od_s: "",
  od_c: "",
  od_a: "",
  og_s: "",
  og_c: "",
  og_a: "",
  addition: "",
  total: "",
  organisme: "",
  organisme_autre: "",
});

const toNum = (v: string): number | null => {
  const s = v.trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

type Client = {
  id: string;
  nom_complet: string;
  mutuelle: string | null;
  mutuelle_autre: string | null;
  telephone?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
};

type CommandeRow = {
  id: string;
  numero_commande: string | null;
  type: string;
  montant: number;
  created_at: string;
  prescription_id: string | null;
  prescriptions?: { type?: string | null } | null;
};

function organismeOf(c: Client | null): string {
  if (!c?.mutuelle) return "—";
  return c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle;
}

function MutuelleNewPage() {
  const t = useT();
  const { role } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const shellRole: AppRole = role === "admin" ? "admin" : "agent_vente";

  const fetchClients = useServerFn(listClientsForMutuelle);
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;
  const isAdmin = role === "admin";
  const fetchCmds = useServerFn(listCommandesForClient);
  const doCreate = useServerFn(createDemandeMutuelle);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [query, setQuery] = useState("");
  const [client, setClient] = useState<Client | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Bénéficiaire (étape 3)
  const [benef, setBenef] = useState<BeneficiaireValues>(emptyBeneficiaire());
  const [overrideOrg, setOverrideOrg] = useState<{ organisme: string; organisme_autre: string }>({ organisme: "", organisme_autre: "" });

  // Demande sans commande (étape 2)
  const [sansCmd, setSansCmd] = useState<SansCommandeValues>(emptySansCommande());

  const clientsQ = useQuery({
    queryKey: ["clients-all-mutuelle"],
    queryFn: () => fetchClients(),
  });
  const allClients = (clientsQ.data as Client[] | undefined) ?? [];
  const filteredClients = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return allClients;
    return allClients.filter((c) =>
      [c.nom_complet, c.telephone ?? ""].join(" ").toLowerCase().includes(term),
    );
  }, [allClients, query]);

  const CLIENT_PAGE_SIZE = 10;
  const { page, setPage, visible } = usePagination(filteredClients, [query], {
    pageSize: CLIENT_PAGE_SIZE,
    syncUrl: false,
  });

  // Pré-sélection client depuis ?client_id=
  useEffect(() => {
    if (!search.client_id || client) return;
    const found = allClients.find((c) => c.id === search.client_id);
    if (found) {
      setClient(found);
      setSelected(new Set());
      setStep(2);
    }
  }, [search.client_id, allClients, client]);

  const cmdsQ = useQuery({
    queryKey: ["mutuelle-cmds", client?.id],
    queryFn: () => fetchCmds({ data: { client_id: client!.id } }),
    enabled: !!client,
  });
  const cmds = (cmdsQ.data as any[] | undefined) ?? [];

  const cmdDetailsQ = useQuery({
    queryKey: ["mutuelle-cmd-details", client?.id, cmds.map((c: any) => c.id).join(",")],
    queryFn: async () => {
      const ids = cmds.map((c: any) => c.id);
      if (ids.length === 0) return [];
      const { supabase } = await import("@/integrations/supabase/client");
      const { data, error } = await supabase
        .from("commandes")
        .select("id, numero_commande, type, montant, created_at, prescription_id, prescriptions(type)")
        .in("id", ids);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: !!client && cmds.length > 0,
  });
  const cmdRows = (cmdDetailsQ.data as CommandeRow[] | undefined) ?? [];

  const CMD_PAGE_SIZE = 10;
  const {
    page: cmdPage,
    setPage: setCmdPage,
    visible: visibleCmds,
  } = usePagination(cmdRows, [client?.id], {
    pageSize: CMD_PAGE_SIZE,
    syncUrl: false,
  });

  // Chips "Déjà remboursé" : demandes mutuelles existantes par commande
  const existingDemandesQ = useQuery({
    queryKey: ["mutuelle-existing-for-cmds", cmdRows.map((c) => c.id).join(",")],
    queryFn: async () => {
      const ids = cmdRows.map((c) => c.id);
      if (ids.length === 0) return {} as Record<string, Array<{ id: string; numero_demande: string }>>;
      const { supabase } = await import("@/integrations/supabase/client");
      const { data, error } = await (supabase as any)
        .from("demande_mutuelle_commandes")
        .select("commande_id, demandes_mutuelles(id, numero_demande)")
        .in("commande_id", ids);
      if (error) throw new Error(error.message);
      const map: Record<string, Array<{ id: string; numero_demande: string }>> = {};
      for (const r of (data ?? []) as any[]) {
        const d = r.demandes_mutuelles;
        if (!d) continue;
        (map[r.commande_id] ||= []).push({ id: d.id, numero_demande: d.numero_demande });
      }
      return map;
    },
    enabled: cmdRows.length > 0,
  });
  const existingMap = existingDemandesQ.data ?? {};

  const selectedRows = cmdRows.filter((c) => selected.has(c.id));
  const total = selectedRows.reduce((acc, c) => acc + Number(c.montant ?? 0), 0);
  const sources = new Set(
    selectedRows.map((c) => (c.prescriptions?.type === "externe" ? "externe" : "interne")),
  );
  const sourceLabel = sources.size === 2 ? "Mixte" : sources.has("externe") ? "Externe (MDC)" : "Interne";

  const beneficiaireValid = isBeneficiaireValid(benef);

  const sansCmdValid = useMemo(() => {
    if (!sansCmd.type) return false;
    if (sansCmd.type === "autre" && !sansCmd.type_autre.trim()) return false;
    const totalN = toNum(sansCmd.total);
    if (totalN == null || totalN <= 0) return false;
    if (!sansCmd.a_remplir_admin) {
      const hasOD = [sansCmd.od_s, sansCmd.od_c, sansCmd.od_a].some((v) => v.trim() !== "");
      const hasOG = [sansCmd.og_s, sansCmd.og_c, sansCmd.og_a].some((v) => v.trim() !== "");
      if (!hasOD && !hasOG) return false;
    }
    if (!client?.mutuelle) {
      if (!sansCmd.organisme) return false;
      if (sansCmd.organisme === "Autre" && !sansCmd.organisme_autre.trim()) return false;
    }
    return true;
  }, [sansCmd, client]);

  const buildSansCommandePayload = () => {
    const totalN = toNum(sansCmd.total) ?? 0;
    return {
      type: sansCmd.type as "vl" | "vp" | "vl_vp" | "autre",
      type_autre: sansCmd.type === "autre" ? sansCmd.type_autre.trim() : null,
      a_remplir_admin: sansCmd.a_remplir_admin,
      od_sphere: toNum(sansCmd.od_s),
      od_cylindre: toNum(sansCmd.od_c),
      od_axe: (toNum(sansCmd.od_c) ?? 0) === 0 ? 0 : toNum(sansCmd.od_a),
      og_sphere: toNum(sansCmd.og_s),
      og_cylindre: toNum(sansCmd.og_c),
      og_axe: (toNum(sansCmd.og_c) ?? 0) === 0 ? 0 : toNum(sansCmd.og_a),
      addition: toNum(sansCmd.addition),
      total: totalN,
      organisme: sansCmd.organisme || null,
      organisme_autre:
        sansCmd.organisme === "Autre" ? sansCmd.organisme_autre.trim() || null : null,
    };
  };

  const clientHasOrg = !!client?.mutuelle;
  const needOrgOverride = !!client && !clientHasOrg && selectedRows.length > 0;
  const overrideOrgValid =
    !needOrgOverride ||
    (overrideOrg.organisme.trim().length > 0 &&
      (overrideOrg.organisme !== "Autre" || overrideOrg.organisme_autre.trim().length > 0));

  const createMut = useMutation({
    mutationFn: () =>
      doCreate({
        data: {
          client_id: client!.id,
          commande_ids: Array.from(selected),
          beneficiaire: benef.on
            ? {
                nom: benef.nom.trim(),
                date_naissance: benef.date,
                organisme: resolveBeneficiaireOrganisme(benef),
              }
            : null,
          sans_commande: selected.size === 0 ? buildSansCommandePayload() : null,
          client_organisme_override: needOrgOverride && overrideOrg.organisme
            ? {
                organisme: overrideOrg.organisme,
                organisme_autre:
                  overrideOrg.organisme === "Autre"
                    ? overrideOrg.organisme_autre.trim() || null
                    : null,
              }
            : null,
        },
      }),
    onSuccess: (res: { id: string; numero_demande: string }) => {
      toast.success(`${t("toast.mutuelle_created")} — ${res.numero_demande}`);
      navigate({ to: "/dashboard/mutuelles" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <DashboardShell
      role={shellRole}
      title="Nouvelle demande mutuelle"
      subtitle="Sélectionnez un client et les commandes concernées."
      accent="bg-primary"
    >
      <button
        type="button"
        onClick={() => navigate({ to: "/dashboard/mutuelles" })}
        className="mb-4 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="mr-1 h-4 w-4" /> Retour à la liste
      </button>

      <div className="mb-6 flex items-center gap-2 text-sm">
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                step >= n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {n}
            </span>
            <span className={step === n ? "font-semibold" : "text-muted-foreground"}>
              {n === 1 ? "Client" : n === 2 ? "Commandes" : "Récapitulatif"}
            </span>
            {n < 3 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {step === 1 && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher un client (nom, téléphone)…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9"
            />
          </div>
          <Pagination
            currentPage={page}
            totalItems={filteredClients.length}
            pageSize={CLIENT_PAGE_SIZE}
            onPageChange={setPage}
            className="mt-0 mb-3"
          />
          <div className="divide-y divide-border">
            {clientsQ.isLoading && <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>}
            {!clientsQ.isLoading && filteredClients.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">Aucun client.</p>
            )}
            {visible.map((c) => {
              const owned = isAdmin || !c.created_by || c.created_by === currentUserId;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!owned}
                  onClick={() => {
                    if (!owned) return;
                    setClient(c);
                    setSelected(new Set());
                    setStep(2);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between px-2 py-2.5 text-left text-sm",
                    owned
                      ? "hover:bg-muted/40"
                      : "cursor-not-allowed opacity-50",
                  )}
                  title={owned ? undefined : `Client d'un autre agent${c.created_by_name ? ` (${c.created_by_name})` : ""}`}
                >
                  <div>
                    <p className="font-medium">
                      {c.nom_complet}
                      {!owned && c.created_by_name && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          · {c.created_by_name}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.telephone ?? "—"} · Mutuelle : {organismeOf(c)}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </button>
              );
            })}
          </div>
          <Pagination
            currentPage={page}
            totalItems={filteredClients.length}
            pageSize={CLIENT_PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}

      {step === 2 && client && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
            <p>
              <span className="text-muted-foreground">Client :</span>{" "}
              <span className="font-medium">{client.nom_complet}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Organisme :</span>{" "}
              <span className="font-medium">{organismeOf(client)}</span>
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-2 text-sm font-medium">
              Commandes du client
            </div>
            {cmdDetailsQ.isLoading && (
              <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
            )}
            {!cmdDetailsQ.isLoading && cmdRows.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Aucune commande pour ce client.
              </p>
            )}
            {cmdRows.length > 0 && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="w-10 px-3 py-2"></th>
                        <th className="px-3 py-2 text-left">N° Commande</th>
                        <th className="px-3 py-2 text-left">Déjà remboursé ?</th>
                        <th className="px-3 py-2 text-left">Type de vision</th>
                        <th className="px-3 py-2 text-right">Montant</th>
                        <th className="px-3 py-2 text-right">Date</th>
                        <th className="px-3 py-2 text-right">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibleCmds.map((c) => {
                        const checked = selected.has(c.id);
                        const isExterne = c.prescriptions?.type === "externe";
                        const existing = existingMap[c.id] ?? [];
                        const toggle = (v: boolean) => {
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (v) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          });
                        };
                        return (
                          <tr
                            key={c.id}
                            className="cursor-pointer hover:bg-muted/30"
                            onClick={() => toggle(!checked)}
                          >
                            <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                              <Checkbox checked={checked} onCheckedChange={(v) => toggle(!!v)} />
                            </td>
                            <td className="px-3 py-2.5 font-medium">{c.numero_commande ?? "—"}</td>
                            <td className="px-3 py-2.5">
                              {existing.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {existing.map((d) => (
                                    <a
                                      key={d.id}
                                      href={`/dashboard/mutuelles/${d.id}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700 hover:bg-red-200"
                                    >
                                      ⚠ Déjà remboursé — {d.numero_demande}
                                    </a>
                                  ))}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground">
                              {TYPE_LABELS[c.type] ?? c.type}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              {fmt(Number(c.montant ?? 0))}
                            </td>
                            <td className="px-3 py-2.5 text-right text-xs text-muted-foreground">
                              {new Date(c.created_at).toLocaleDateString("fr-FR")}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right text-xs font-semibold ${
                                isExterne ? "text-red-600" : "text-emerald-600"
                              }`}
                            >
                              {isExterne ? "Externe" : "Interne"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={cmdPage}
                  totalItems={cmdRows.length}
                  pageSize={CMD_PAGE_SIZE}
                  onPageChange={setCmdPage}
                  className="mt-2 mb-1"
                />
              </>
            )}
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Changer de client
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button disabled={selected.size === 0} onClick={() => setStep(3)}>
                Continuer ({selected.size}) <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Demande sans commande */}
          <div className="rounded-xl border border-dashed border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Demande sans commande</h3>
                <p className="text-xs text-muted-foreground">
                  Renseignez ces informations si aucune commande n'est sélectionnée.
                </p>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Type *</Label>
                <Select
                  value={sansCmd.type || undefined}
                  onValueChange={(v) =>
                    setSansCmd((s) => ({ ...s, type: v as SansCommandeValues["type"] }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vl">Vision de loin (VL)</SelectItem>
                    <SelectItem value="vp">Vision de près (VP)</SelectItem>
                    <SelectItem value="vl_vp">VL + VP</SelectItem>
                    <SelectItem value="autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {sansCmd.type === "autre" && (
                <div className="space-y-1.5">
                  <Label>Précisez *</Label>
                  <Input
                    value={sansCmd.type_autre}
                    onChange={(e) => setSansCmd((s) => ({ ...s, type_autre: e.target.value }))}
                    placeholder="ex: Lentilles, …"
                  />
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <Checkbox
                id="sc-admin"
                checked={sansCmd.a_remplir_admin}
                onCheckedChange={(v) =>
                  setSansCmd((s) => ({
                    ...s,
                    a_remplir_admin: !!v,
                    ...(v
                      ? {
                          od_s: "",
                          od_c: "",
                          od_a: "",
                          og_s: "",
                          og_c: "",
                          og_a: "",
                          addition: "",
                        }
                      : {}),
                  }))
                }
              />
              <Label htmlFor="sc-admin" className="cursor-pointer text-sm">
                À remplir par l'Admin
              </Label>
            </div>

            <div className="mt-4 space-y-3 rounded-lg border border-border bg-background p-3">
              <h4 className="text-sm font-semibold">Correction optique</h4>
              <SansCmdCorrectionRow
                label="OD"
                s={sansCmd.od_s}
                c={sansCmd.od_c}
                a={sansCmd.od_a}
                onS={(v) => setSansCmd((p) => ({ ...p, od_s: v }))}
                onC={(v) => setSansCmd((p) => ({ ...p, od_c: v }))}
                onA={(v) => setSansCmd((p) => ({ ...p, od_a: v }))}
                disabled={sansCmd.a_remplir_admin}
              />
              <SansCmdCorrectionRow
                label="OG"
                s={sansCmd.og_s}
                c={sansCmd.og_c}
                a={sansCmd.og_a}
                onS={(v) => setSansCmd((p) => ({ ...p, og_s: v }))}
                onC={(v) => setSansCmd((p) => ({ ...p, og_c: v }))}
                onA={(v) => setSansCmd((p) => ({ ...p, og_a: v }))}
                disabled={sansCmd.a_remplir_admin}
              />
              <div className="space-y-1.5">
                <Label>ADD (addition)</Label>
                <CorrectionInput
                  value={sansCmd.addition}
                  onChange={(v) => setSansCmd((s) => ({ ...s, addition: v }))}
                  step={0.25}
                  decimals={2}
                  min={0}
                  allowNegative={false}
                  showPositiveSign
                  disabled={sansCmd.a_remplir_admin}
                  className="max-w-[220px]"
                />
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <Label>Total (DH) *</Label>
              <Input
                lang="en"
                type="number"
                min="0"
                step="0.01"
                value={sansCmd.total}
                onChange={(e) =>
                  setSansCmd((s) => ({ ...s, total: e.target.value.replace(",", ".") }))
                }
                className="max-w-[220px]"
              />
            </div>

            {!client?.mutuelle && (
              <div className="mt-4 space-y-2">
                <Label>Mutuelle *</Label>
                <div className="flex flex-wrap gap-2">
                  {MUTUELLE_OPTIONS.map((opt) => {
                    const active = sansCmd.organisme === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setSansCmd((s) => ({ ...s, organisme: active ? "" : opt }))
                        }
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-foreground hover:bg-muted",
                        )}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {sansCmd.organisme === "Autre" && (
                  <Input
                    className="mt-2"
                    value={sansCmd.organisme_autre}
                    onChange={(e) =>
                      setSansCmd((s) => ({ ...s, organisme_autre: e.target.value }))
                    }
                    placeholder="Préciser la mutuelle"
                    maxLength={150}
                  />
                )}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <Button
                variant="outline"
                disabled={!sansCmdValid}
                onClick={() => {
                  setSelected(new Set());
                  setStep(3);
                }}
              >
                Continuer sans commande <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}


      {step === 3 && client && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Bloc gauche — Infos client */}
            <div className="rounded-xl border border-border bg-card p-4 text-sm">
              <div className="grid gap-1.5">
                <Row label="Numéro demande" value="MUT-XXXXX (généré à la création)" />
                <Row label="Client" value={client.nom_complet} />
                {clientHasOrg ? (
                  <Row label="Organisme" value={organismeOf(client)} />
                ) : selectedRows.length > 0 ? (
                  <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">Organisme (absent — à sélectionner)</div>
                    <OrganismePicker
                      organisme={overrideOrg.organisme}
                      organismeAutre={overrideOrg.organisme_autre}
                      onChange={(patch) =>
                        setOverrideOrg((s) => ({
                          organisme: patch.organisme ?? s.organisme,
                          organisme_autre: patch.organismeAutre ?? s.organisme_autre,
                        }))
                      }
                      label="Choisir l'organisme *"
                    />
                  </div>
                ) : (
                  <Row label="Organisme" value={organismeOf(client)} />
                )}
                <Row label="Source" value={sourceLabel} />
                <Row
                  label={selectedRows.length === 0 ? "Total (sans commande)" : "Total commandes"}
                  value={`${fmt(
                    selectedRows.length === 0 ? toNum(sansCmd.total) ?? 0 : total,
                  )} DH`}
                />
              </div>
            </div>

            {/* Bloc droit — Toggle + formulaire bénéficiaire */}
            <div className="rounded-xl border border-border bg-card p-4">
              <BeneficiaireFormBlock values={benef} onChange={setBenef} />
            </div>
          </div>

          {/* Bloc commandes / sans commande — pleine largeur */}
          {selectedRows.length > 0 ? (
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Commandes concernées
              </p>
              <ul className="space-y-1.5">
                {selectedRows.map((c) => {
                  const isExterne = c.prescriptions?.type === "externe";
                  return (
                    <li key={c.id} className="flex items-center gap-3 rounded-md border border-border p-2 text-sm">
                      <span className="w-24 font-medium">{c.numero_commande ?? "—"}</span>
                      <span className="flex-1">{TYPE_LABELS[c.type] ?? c.type}</span>
                      <span className="tabular-nums">{fmt(Number(c.montant ?? 0))} DH</span>
                      <span
                        className={`w-20 text-right text-xs font-semibold ${
                          isExterne ? "text-red-600" : "text-emerald-600"
                        }`}
                      >
                        {isExterne ? "Externe" : "Interne"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card p-4 text-sm">
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Demande sans commande
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Row
                  label="Type"
                  value={
                    sansCmd.type === "autre"
                      ? sansCmd.type_autre || "Autre"
                      : SC_TYPE_LABELS[sansCmd.type] ?? "—"
                  }
                />
                <Row label="Total" value={`${fmt(toNum(sansCmd.total) ?? 0)} DH`} />
              </div>
              {sansCmd.a_remplir_admin ? (
                <p className="mt-3 inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                  ✏️ Correction à remplir par l'admin
                </p>
              ) : (
                <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
                  <p>
                    <b className="text-foreground">OD</b> · Sph {sansCmd.od_s || "—"} / Cyl{" "}
                    {sansCmd.od_c || "—"} / Axe {sansCmd.od_a || "—"}
                  </p>
                  <p>
                    <b className="text-foreground">OG</b> · Sph {sansCmd.og_s || "—"} / Cyl{" "}
                    {sansCmd.og_c || "—"} / Axe {sansCmd.og_a || "—"}
                  </p>
                  <p>
                    <b className="text-foreground">ADD</b> · {sansCmd.addition || "—"}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Modifier
            </Button>
            <Button
              onClick={() => createMut.mutate()}
              disabled={createMut.isPending || !beneficiaireValid || !overrideOrgValid}
            >
              <Check className="mr-2 h-4 w-4" />
              Soumettre la demande
            </Button>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}


function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function SansCmdCorrectionRow({
  label,
  s,
  c,
  a,
  onS,
  onC,
  onA,
  disabled,
}: {
  label: string;
  s: string;
  c: string;
  a: string;
  onS: (v: string) => void;
  onC: (v: string) => void;
  onA: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label} — Sph / Cyl / Axe</Label>
      <div className="grid grid-cols-3 gap-2">
        <CorrectionInput value={s} onChange={onS} step={0.25} decimals={2} disabled={disabled} placeholder="Sph" showPositiveSign />
        <CorrectionInput
          value={c}
          onChange={(v) => {
            onC(v);
          }}
          step={0.25}
          decimals={2}
          disabled={disabled}
          placeholder="Cyl"
          showPositiveSign
        />
        <CorrectionInput
          value={a}
          onChange={onA}
          step={1}
          decimals={0}
          min={0}
          max={180}
          allowNegative={false}
          disabled={disabled || (() => { const n = parseFloat(c.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
          placeholder="Axe"
        />
      </div>
    </div>
  );
}
