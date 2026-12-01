import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAgentsOverview } from "@/lib/personnel.functions";
import { Users, ShoppingCart, FileText, Wallet, ArrowRight } from "lucide-react";

type AgentStat = {
  agent_id: string;
  agent_nom: string;
  nb_commandes: number;
  commandes_en_cours: number;
  commandes_livrees: number;
  ca_total: number;
  net_commandes?: number;
  net_transactions?: number;
  nb_mutuelles: number;
  nb_caisses: number;
};


const fmt = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export function AgentsOverview() {
  const navigate = useNavigate();
  const fetchOverview = useServerFn(getAgentsOverview);
  const { data, isLoading } = useQuery({
    queryKey: ["agents-overview"],
    queryFn: fetchOverview,
  });

  if (isLoading) {
    return (
      <div className="mt-8 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Chargement des statistiques par agent…
      </div>
    );
  }

  if (!data || data.length === 0) return null;

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center gap-2">
        <Users className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Vue par agent de vente</h2>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {data.map((a) => (
          <div key={a.agent_id} className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">{a.agent_nom}</h3>
              <span className="text-base font-bold text-foreground">{fmt(Number(a.ca_total ?? 0))} DH CA</span>
            </div>
            {(a.net_commandes !== undefined || a.net_transactions !== undefined) && (
              <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border/60 p-2">
                  <div className="text-[10px] uppercase text-muted-foreground">Net commandes</div>
                  <div className="text-sm font-semibold tabular-nums">{fmt(Number(a.net_commandes ?? 0))}</div>
                </div>
                <div className="rounded-md border border-border/60 p-2">
                  <div className="text-[10px] uppercase text-muted-foreground">Net transactions</div>
                  <div
                    className={`text-sm font-semibold tabular-nums ${
                      Number(a.net_transactions ?? 0) < 0 ? "text-red-600" : ""
                    }`}
                  >
                    {Number(a.net_transactions ?? 0) >= 0 ? "+" : "−"}
                    {fmt(Math.abs(Number(a.net_transactions ?? 0)))}
                  </div>
                </div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums">{a.commandes_en_cours ?? 0}</div>
                <div className="text-[10px] uppercase text-muted-foreground">En cours</div>
              </div>
              <div className="rounded-md bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums text-emerald-600">{a.commandes_livrees ?? 0}</div>
                <div className="text-[10px] uppercase text-muted-foreground">Livrées</div>
              </div>
              <div className="rounded-md bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums">{a.nb_mutuelles ?? 0}</div>
                <div className="text-[10px] uppercase text-muted-foreground">Mutuelles</div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => navigate({ to: "/dashboard/commandes", search: { agent: a.agent_id } as any })}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-muted"
              >
                <ShoppingCart className="h-3 w-3" /> Commandes <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ to: "/dashboard/mutuelles", search: { agent: a.agent_id } as any })}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-muted"
              >
                <FileText className="h-3 w-3" /> Mutuelles <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ to: "/dashboard/caisses", search: { agent: a.agent_id } as any })}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-muted"
              >
                <Wallet className="h-3 w-3" /> Caisses <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
