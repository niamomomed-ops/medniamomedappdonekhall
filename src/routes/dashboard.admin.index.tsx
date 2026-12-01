import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Users, Wallet, ArrowLeftRight, Contact, Truck, ShoppingCart, Coins, BarChart3, LineChart, PieChart, Eye } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { DashboardRoleHeader } from "@/components/DashboardRoleHeader";
import { AgentsOverview } from "@/components/AgentsOverview";
import { AgentRevenueCard } from "@/components/AgentRevenueCard";
import { getDettesClientsCount } from "@/lib/dettes.functions";
import { useT } from "@/lib/i18n";
import { useAddon } from "@/hooks/useAddon";


export const Route = createFileRoute("/dashboard/admin/")({
  component: AdminDashboard,
});

function AdminDashboard() {
  const t = useT();
  const navigate = useNavigate();
  const fetchDettesCount = useServerFn(getDettesClientsCount);
  const { data: dettesCount = 0 } = useQuery({
    queryKey: ["dettes-clients-count"],
    queryFn: () => fetchDettesCount(),
    refetchInterval: 60_000,
  });
  const { enabled: statsCommandesEnabled } = useAddon("stats_commandes");
  const { enabled: campagnesEnabled } = useAddon("campagnes_ophtalmo");
  const cards = [
    { icon: ShoppingCart, label: t("nav.commandes"), value: t("card.gerer"), desc: t("card.commandes_desc_admin"), to: "/dashboard/commandes" as const, color: "text-blue-500" },
    { icon: Contact, label: t("nav.clients"), value: t("card.gerer"), desc: t("card.clients_desc"), to: "/dashboard/clients" as const, color: "text-emerald-500" },
    { icon: Wallet, label: t("nav.caisses"), value: t("card.gerer"), desc: t("card.caisses_desc_admin"), to: "/dashboard/caisses" as const, color: "text-amber-500" },
    { icon: Users, label: t("nav.personnel"), value: t("card.gerer"), desc: t("card.personnel_desc"), to: "/dashboard/admin/personnel" as const, color: "text-purple-500" },
    { icon: ArrowLeftRight, label: t("nav.transactions"), value: t("card.gerer"), desc: t("card.transactions_desc"), to: "/dashboard/transactions" as const, color: "text-teal-500" },
    { icon: Truck, label: t("nav.fournisseurs"), value: t("card.gerer"), desc: t("card.fournisseurs_desc"), to: "/dashboard/fournisseurs" as const, color: "text-orange-500" },
    { icon: Coins, label: t("nav.dettes"), value: t("card.suivre"), desc: t("card.dettes_desc"), to: "/dashboard/dettes" as const, color: "text-rose-500", badge: dettesCount },
    { icon: BarChart3, label: t("nav.stats_agents"), value: t("card.analyser"), desc: t("card.stats_agents_desc"), to: "/dashboard/mes-stats" as const, color: "text-indigo-500" },
    { icon: LineChart, label: t("nav.statistiques"), value: t("card.analyser"), desc: t("card.stats_desc"), to: "/dashboard/admin/statistiques" as const, color: "text-sky-500" },
    ...(statsCommandesEnabled
      ? [{ icon: PieChart, label: "Stats commandes", value: t("card.analyser"), desc: "Volume, statuts, agents, types", to: "/dashboard/admin/commandes-stats" as const, color: "text-fuchsia-500" }]
      : []),
    ...(campagnesEnabled
      ? [{ icon: Eye, label: "Campagnes Ophtalmo", value: t("card.gerer"), desc: "Campagnes de dépistage et consultations", to: "/dashboard/campagnes" as const, color: "text-cyan-500" }]
      : []),
  ];

  return (
    <DashboardShell
      role="admin"
      title={t("dash.admin_title")}
      subtitle={t("dash.admin_subtitle")}
      accent="bg-primary"
    >
      <DashboardRoleHeader role="admin" />


      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {cards.map(({ icon: Icon, label, to, color, badge }: any) => {
          const clickable = Boolean(to);
          return (
            <button
              key={label}
              type="button"
              disabled={!clickable}
              onClick={() => to && navigate({ to })}
              className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3 lg:p-5 transition-colors ${
                clickable ? "cursor-pointer hover:border-primary/40" : "cursor-default"
              }`}
            >
              {typeof badge === "number" && badge > 0 && (
                <span className="absolute right-2 top-2 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
              <Icon className={`h-12 w-12 ${color}`} />
              <span className="text-center text-sm font-bold">{label}</span>
            </button>
          );
        })}
      </div>

      <AgentRevenueCard scope="global" title={t("dash.ca_global")} />
      <AgentsOverview />

    </DashboardShell>
  );
}