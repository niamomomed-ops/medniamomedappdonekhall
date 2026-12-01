import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ActiveAgent = {
  id: string;
  name: string;
  role: "agent_vente" | "agent_montage" | "admin";
};

/** Liste les agents de vente actifs (utilisée pour les filtres admin). */
export function useActiveAgents(role: "agent_vente" | "agent_montage" | "all" = "agent_vente") {
  return useQuery({
    queryKey: ["active-agents", role],
    queryFn: async (): Promise<ActiveAgent[]> => {
      let q = supabase
        .from("personnel")
        .select("id, name, role")
        .eq("status", "active")
        .order("name");
      if (role !== "all") q = q.eq("role", role);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return (data ?? []) as ActiveAgent[];
    },
    staleTime: 5 * 60 * 1000,
  });
}

/** Map id → nom pour un affichage rapide. */
export function useAgentNameMap() {
  const { data } = useActiveAgents("all");
  const map = new Map<string, string>();
  for (const a of data ?? []) map.set(a.id, a.name);
  return map;
}
