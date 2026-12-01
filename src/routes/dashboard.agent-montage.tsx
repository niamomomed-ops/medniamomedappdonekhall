import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ShoppingCart } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { DashboardRoleHeader } from "@/components/DashboardRoleHeader";
import { DeliveryCalendar } from "@/components/DeliveryCalendar";
import { listCommandes, getCurrentMonthlyCount } from "@/lib/commandes.functions";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/agent-montage")({
  component: () => (
    <RoleGuard allow="agent_montage">
      <MontageDashboard />
    </RoleGuard>
  ),
});

function MontageDashboard() {
  const t = useT();
  const navigate = useNavigate();
  const fetchList = useServerFn(listCommandes);
  const fetchMonthlyCount = useServerFn(getCurrentMonthlyCount);
  const { data: rows } = useQuery({
    queryKey: ["commandes-list"],
    queryFn: () => fetchList(),
  });
  const { data: monthlyCount } = useQuery({
    queryKey: ["commandes-monthly-count"],
    queryFn: () => fetchMonthlyCount(),
  });
  const calendarItems = ((rows as any[]) ?? [])
    .filter((c) => !c.deleted_at)
    .map((c) => ({
      date_livraison: c.date_livraison,
      status: c.status as string,
    }));

  const cards = [
    {
      icon: ShoppingCart,
      label: t("nav.commandes"),
      value: t("card.voir"),
      desc: t("card.commandes_desc_montage"),
      to: "/dashboard/commandes" as const,
      color: "text-blue-500",
    },
  ];

  return (
    <DashboardShell
      role="agent_montage"
      title={t("dash.montage_title")}
      subtitle={t("dash.montage_subtitle")}
      accent="bg-amber-500"
    >
      <DashboardRoleHeader role="agent_montage" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {cards.map(({ icon: Icon, label, to, color }: any) => {
          const clickable = Boolean(to);
          return (
            <button
              key={label}
              type="button"
              disabled={!clickable}
              onClick={() => to && navigate({ to })}
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3 lg:p-5 transition-colors ${
                clickable ? "cursor-pointer hover:border-amber-500/40" : "cursor-default"
              }`}
            >
              <Icon className={`h-12 w-12 ${color}`} />
              <span className="text-center text-sm font-bold">{label}</span>
              {monthlyCount && (
                <div className="mt-2 flex items-center gap-3 rounded-xl border-2 border-indigo-500/50 bg-gradient-to-r from-indigo-500/15 to-fuchsia-500/15 px-4 py-3 shadow-sm animate-pulse">
                  <span aria-hidden className="text-2xl">🔢</span>
                  <div className="flex flex-col leading-tight">
                    <span className="text-3xl font-extrabold tabular-nums text-indigo-700 dark:text-indigo-300">
                      {monthlyCount.count}/{monthlyCount.month}
                    </span>
                    <span className="text-[11px] font-medium uppercase tracking-wider text-indigo-600/80 dark:text-indigo-300/80">
                      {t("card.commandes_mois")}
                    </span>
                  </div>
                </div>
              )}
            </button>
          );
        })}

        <div className="rounded-xl border border-border bg-card p-3 sm:col-span-2 lg:col-span-1">
          <div className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {t("card.planning")}
          </div>
          <div className="flex justify-center">
            <DeliveryCalendar
              embedded
              defaultOpen
              excludeStatuses={["finalise", "livree"]}
              items={calendarItems}
              onPick={(iso) =>
                navigate({
                  to: "/dashboard/commandes",
                  search: { date: iso } as any,
                })
              }
            />
          </div>
        </div>
      </div>

    </DashboardShell>
  );
}
