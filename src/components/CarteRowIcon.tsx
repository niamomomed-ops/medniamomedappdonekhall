import { useQuery } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAddon } from "@/hooks/useAddon";

export type CarteMetaRow = {
  commande_id: string;
  statut_envoi: "envoyee" | "non_envoyee" | string;
};

async function fetchCartesByCommande(): Promise<Map<string, CarteMetaRow>> {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await (supabase as any)
      .from("cartes")
      .select("commande_id, statut_envoi")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return new Map();
    all.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const map = new Map<string, CarteMetaRow>();
  for (const r of all) {
    // Une commande peut avoir plusieurs cartes: on agrège.
    // Statut "envoyee" uniquement si TOUTES les cartes de la commande sont envoyées.
    const prev = map.get(r.commande_id);
    const aggregated =
      prev && prev.statut_envoi === "non_envoyee"
        ? "non_envoyee"
        : r.statut_envoi === "envoyee"
          ? "envoyee"
          : "non_envoyee";
    map.set(r.commande_id, { commande_id: r.commande_id, statut_envoi: aggregated });
  }
  return map;
}

export function useCartesByCommande() {
  return useQuery({
    queryKey: ["cartes-by-commande"],
    queryFn: fetchCartesByCommande,
    staleTime: 30_000,
  });
}

export function useCarteCommandeIds() {
  const q = useCartesByCommande();
  return { ...q, data: q.data ? new Set(q.data.keys()) : undefined };
}

export function CarteRowIcon({
  commandeId,
  onClick,
}: {
  commandeId: string;
  onClick?: () => void;
}) {
  const { enabled } = useAddon("gestion_carte");
  const { data } = useCarteCommandeIds();
  if (!enabled) return null;
  if (!data || !data.has(commandeId)) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className="inline-flex h-6 w-6 items-center justify-center rounded text-primary hover:bg-primary/10"
      title="Carte d'authenticité"
    >
      <CreditCard className="h-4 w-4" />
    </button>
  );
}
