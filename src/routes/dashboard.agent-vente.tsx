import { useEffect, useRef } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Contact, ShoppingCart, Wallet, ArrowLeftRight, Coins, ClipboardList, Eye } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { DashboardRoleHeader } from "@/components/DashboardRoleHeader";
import { AgentRevenueCard } from "@/components/AgentRevenueCard";
import { useAddon } from "@/hooks/useAddon";
import { useFrozen } from "@/hooks/useFrozen";
import { useCaisseMasquee } from "@/hooks/useCaisseMasquee";
import { getDettesClientsCount } from "@/lib/dettes.functions";
import { ensureMyCaisseAutoOpened } from "@/lib/caisses.functions";
import { useT } from "@/lib/i18n";


export const Route = createFileRoute("/dashboard/agent-vente")({
  component: () => (
    <RoleGuard allow="agent_vente">
      <SalesDashboard />
    </RoleGuard>
  ),
});

function SalesDashboard() {
  const t = useT();
  const navigate = useNavigate();
  const saisieHist = useAddon("saisie_historique");
  const campagnes = useAddon("campagnes_ophtalmo");
  const frozen = useFrozen();
  const caisseMasquee = useCaisseMasquee();
  const fetchDettesCount = useServerFn(getDettesClientsCount);
  const qc = useQueryClient();
  const ensureAutoOpen = useServerFn(ensureMyCaisseAutoOpened);
  const triedAutoOpen = useRef(false);
  useEffect(() => {
    if (triedAutoOpen.current) return;
    triedAutoOpen.current = true;
    ensureAutoOpen()
      .then((res: any) => {
        if (res?.opened) {
          qc.invalidateQueries({ queryKey: ["open-caisse-summary"] });
          qc.invalidateQueries({ queryKey: ["caisses"] });
          qc.invalidateQueries({ queryKey: ["caisse-open-status"] });
        }
      })
      .catch(() => {});
  }, [ensureAutoOpen, qc]);
  const { data: dettesCount = 0 } = useQuery({
    queryKey: ["dettes-clients-count"],
    queryFn: () => fetchDettesCount(),
    refetchInterval: 60_000,
  });
  const cards: Array<{
    icon: typeof ShoppingCart;
    label: string;
    value: string;
    desc: string;
    to: any;
    color: string;
    badge?: number;
  }> = [
    { icon: ShoppingCart, label: t("nav.commandes"), value: t("card.gerer"), desc: t("card.commandes_desc_vente"), to: "/dashboard/commandes" as const, color: "text-blue-500" },
    { icon: Contact, label: t("nav.clients"), value: t("card.gerer"), desc: t("card.clients_desc"), to: "/dashboard/clients" as const, color: "text-emerald-500" },
    { icon: ArrowLeftRight, label: t("nav.transactions"), value: t("card.gerer"), desc: t("card.transactions_desc"), to: "/dashboard/transactions" as const, color: "text-teal-500" },
    { icon: Coins, label: t("nav.dettes"), value: t("card.suivre"), desc: t("card.dettes_desc"), to: "/dashboard/dettes" as const, color: "text-rose-500", badge: dettesCount },
  ];
  if (!caisseMasquee) {
    cards.splice(2, 0, { icon: Wallet, label: t("nav.caisses"), value: t("card.gerer"), desc: t("card.caisses_desc_vente"), to: "/dashboard/caisses" as const, color: "text-amber-500" });
  }
  if (saisieHist.enabled && !frozen) {
    cards.push({
      icon: ClipboardList,
      label: t("nav.anciennes_commandes"),
      value: t("card.ancienne_add"),
      desc: t("card.ancienne_desc"),
      to: "/dashboard/commandes/ancienne" as const,
      color: "text-slate-500",
    });
  }
  if (campagnes.enabled) {
    cards.push({
      icon: Eye,
      label: "Campagnes Ophtalmo",
      value: t("card.gerer"),
      desc: "Campagnes de dépistage et consultations",
      to: "/dashboard/campagnes" as const,
      color: "text-cyan-500",
    });
  }
  return (
    <DashboardShell
      role="agent_vente"
      title={t("dash.vente_title")}
      subtitle={t("dash.vente_subtitle")}
      accent="bg-emerald-500"
    >
      <DashboardRoleHeader role="agent_vente" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {cards.map(({ icon: Icon, label, to, color, badge }) => {
          const clickable = Boolean(to);
          return (
            <button
              key={label}
              type="button"
              disabled={!clickable}
              onClick={() => to && navigate({ to })}
              className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3 lg:p-5 transition-colors ${
                clickable ? "cursor-pointer hover:border-emerald-500/40" : "cursor-default"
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

      <AgentRevenueCard scope="me" />
    </DashboardShell>

  );
}
