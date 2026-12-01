import { useAddon } from "@/hooks/useAddon";
import { useAuth } from "@/lib/auth";

/**
 * Addon « Cacher caisse » : quand il est activé, les agents de vente ne voient
 * plus le total de leur caisse, ne peuvent plus ouvrir la fiche caisse ni le
 * journal, et le récapitulatif de fermeture est masqué.
 * Les administrateurs ne sont pas concernés.
 */
export function useCaisseMasquee(): boolean {
  return useCaisseMasqueeState().masquee;
}

export function useCaisseMasqueeState(): { masquee: boolean; isLoading: boolean } {
  const { role } = useAuth();
  const { enabled, isLoading } = useAddon("cacher_caisse");
  return { masquee: enabled && role === "agent_vente", isLoading };
}
