import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ShoppingBag,
  CheckCircle2,
  FileText,
  Wallet,
  TrendingUp,
  TrendingDown,
  Minus,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROLE_LABELS, type AppRole } from "@/lib/auth";
import { getPersonnelActivity, type PersonnelActivity } from "@/lib/personnel.functions";

export const Route = createFileRoute("/dashboard/admin/personnel/$id")({
  component: () => (
    <RoleGuard allow="admin">
      <PersonnelDetailPage />
    </RoleGuard>
  ),
});

function fmt(n: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);
}

function StatCard({
  icon: Icon,
  label,
  value,
  href,
  accent = "text-foreground",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  href?: string;
  accent?: string;
}) {
  const inner = (
    <div className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className="flex items-center justify-between text-muted-foreground">
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
        <Icon className="h-4 w-4" />
      </div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums ${accent}`}>{value}</div>
    </div>
  );
  return href ? <a href={href} className="block">{inner}</a> : inner;
}

function PersonnelDetailPage() {
  const { id } = Route.useParams();
  const fetchActivity = useServerFn(getPersonnelActivity);
  const [tab, setTab] = useState<"infos" | "activite">("infos");

  const { data, isLoading } = useQuery({
    queryKey: ["personnel-activity", id],
    queryFn: () => fetchActivity({ data: { agentId: id } }),
  });

  const activity = data as PersonnelActivity | undefined;
  const p = activity?.personnel ?? null;
  const isVente = p?.role === "agent_vente";

  return (
    <DashboardShell
      role="admin"
      title={p?.name ?? "Membre"}
      subtitle={p ? ROLE_LABELS[p.role as AppRole] : ""}
      accent="bg-primary"
    >
      <div className="mb-4">
        <Link
          to="/dashboard/admin/personnel"
          className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="mr-1 h-4 w-4" /> Retour au personnel
        </Link>
      </div>

      {isLoading || !p ? (
        <div className="text-muted-foreground">Chargement…</div>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as "infos" | "activite")}>
          <TabsList>
            <TabsTrigger value="infos">Infos</TabsTrigger>
            <TabsTrigger value="activite" disabled={!isVente}>
              Activité
            </TabsTrigger>
          </TabsList>

          <TabsContent value="infos" className="mt-4">
            <div className="grid gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-2">
              <Info label="Nom" value={p.name} />
              <Info label="Email" value={p.email} />
              <Info label="Rôle" value={ROLE_LABELS[p.role as AppRole]} />
              <Info
                label="Statut"
                value={
                  p.status === "active" ? (
                    <Badge variant="secondary">Actif</Badge>
                  ) : (
                    <Badge variant="destructive">Suspendu</Badge>
                  )
                }
              />
              <Info label="Téléphone" value={p.telephone ?? "—"} />
              <Info label="WhatsApp" value={p.whatsapp ?? "—"} />
              <Info
                label="Date de création"
                value={new Date(p.created_at).toLocaleDateString("fr-FR")}
              />
            </div>
          </TabsContent>

          <TabsContent value="activite" className="mt-4">
            {!isVente ? (
              <p className="text-sm text-muted-foreground">
                L'onglet activité n'est disponible que pour les agents de vente.
              </p>
            ) : activity ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <StatCard
                    icon={ShoppingBag}
                    label="Commandes créées"
                    value={activity.totalCommandes}
                    href={`/dashboard/commandes?agent=${id}`}
                  />
                  <StatCard
                    icon={CheckCircle2}
                    label="Commandes livrées"
                    value={activity.livreesCommandes}
                  />
                  <StatCard
                    icon={FileText}
                    label="Demandes mutuelles"
                    value={activity.totalMutuelles}
                    href={`/dashboard/mutuelles?agent=${id}`}
                  />
                  <StatCard
                    icon={Wallet}
                    label="Caisses ouvertes"
                    value={activity.caissesOpenedCount}
                    href={`/dashboard/caisses?agent=${id}`}
                  />
                  <StatCard
                    icon={Wallet}
                    label="Caisses fermées"
                    value={activity.caissesClosedCount}
                    href={`/dashboard/caisses?agent=${id}`}
                  />
                  <StatCard
                    icon={TrendingUp}
                    label="CA total"
                    value={`${fmt(activity.totalCA)} DH`}
                    accent="text-primary"
                  />
                </div>

                <div className="rounded-xl border border-border bg-card p-6">
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Comparaison mensuelle
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Info label="Mois précédent" value={activity.lastMonthCount} />
                    <Info label="Mois en cours" value={activity.thisMonthCount} />
                    <div>
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Variation
                      </div>
                      <div className="mt-1">
                        <VariationBadge pct={activity.variationPct} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </TabsContent>
        </Tabs>
      )}
    </DashboardShell>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-sm">{value}</div>
    </div>
  );
}

function VariationBadge({ pct }: { pct: number | null }) {
  if (pct === null) {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        <Minus className="h-3.5 w-3.5" /> N/A
      </span>
    );
  }
  if (pct > 0) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-600">
        <TrendingUp className="h-3.5 w-3.5" /> +{pct}%
      </span>
    );
  }
  if (pct < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-red-600">
        <TrendingDown className="h-3.5 w-3.5" /> {pct}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
      <Minus className="h-3.5 w-3.5" /> 0%
    </span>
  );
}
