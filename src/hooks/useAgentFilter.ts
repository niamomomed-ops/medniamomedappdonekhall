import { useState, useCallback } from "react";

/**
 * Filtre "Agent de vente" persistant par page (commandes/mutuelles/caisses).
 * Supporte aussi le query param ?agent=uuid à l'arrivée.
 */
export function useAgentFilter(pageKey: "commandes" | "mutuelles" | "caisses") {
  const storageKey = `agent-filter:${pageKey}`;

  const [selectedAgent, setSelectedAgentState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    // Le filtre ne persiste plus au refresh : seul le query param ?agent= compte.
    sessionStorage.removeItem(storageKey);
    const url = new URL(window.location.href);
    return url.searchParams.get("agent");
  });


  const setSelectedAgent = useCallback((id: string | null) => {
    setSelectedAgentState(id);
  }, []);

  const clearFilter = useCallback(() => setSelectedAgentState(null), []);

  return { selectedAgent, setSelectedAgent, clearFilter };
}
