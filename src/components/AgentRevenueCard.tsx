import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calculator, ShoppingCart, ArrowLeftRight } from "lucide-react";
import { getMyRevenue, getGlobalRevenue, type RevenueBreakdown } from "@/lib/agent-revenue.functions";

const fmt = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

type Props = {
  scope?: "me" | "global";
  title?: string;
};

export function AgentRevenueCard({ scope = "me", title }: Props) {
  const fetchMine = useServerFn(getMyRevenue);
  const fetchGlobal = useServerFn(getGlobalRevenue);
  const { data, isLoading } = useQuery<RevenueBreakdown>({
    queryKey: ["agent-revenue", scope],
    queryFn: () => (scope === "global" ? fetchGlobal() : fetchMine()),
    refetchInterval: 60_000,
  });

  const label = title ?? (scope === "global" ? "Chiffre d'affaires global" : "Mon chiffre d'affaires");

  return (
    <section className="mt-6">
      <div className="mb-3 flex items-center gap-2">
        <Calculator className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">{label}</h2>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShoppingCart className="h-4 w-4 text-blue-500" /> Net commandes
          </div>
          <div className="mt-1 text-xl font-bold tabular-nums">
            {isLoading || !data ? "…" : fmt(data.netCommandes)}
          </div>
          {data && (
            <div className="mt-1 text-[11px] text-muted-foreground">
              {fmt(data.totalMontants)} − {fmt(data.totalRestes)}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ArrowLeftRight className="h-4 w-4 text-teal-500" /> Net transactions
          </div>
          <div
            className={`mt-1 text-xl font-bold tabular-nums ${
              data && data.netTransactions < 0 ? "text-red-600" : ""
            }`}
          >
            {isLoading || !data
              ? "…"
              : `${data.netTransactions >= 0 ? "+" : "−"}${fmt(Math.abs(data.netTransactions))}`}
          </div>
          {data && (
            <div className="mt-1 text-[11px] text-muted-foreground">
              +{fmt(data.totalEntrees)} / −{fmt(data.totalSorties)}
            </div>
          )}
        </div>
        <div
          className={`rounded-xl border p-4 ${
            data && data.caTotal < 0
              ? "border-red-500/40 bg-red-500/5"
              : "border-emerald-500/40 bg-emerald-500/5"
          }`}
        >
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Calculator className="h-4 w-4 text-emerald-600" /> CA total
          </div>
          <div
            className={`mt-1 text-2xl font-extrabold tabular-nums ${
              data && data.caTotal < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {isLoading || !data ? "…" : fmt(data.caTotal)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Net commandes + Net transactions</div>
        </div>
      </div>
    </section>
  );
}
