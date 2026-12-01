import { useAddon } from "@/hooks/useAddon";

/**
 * Retourne true si l'addon "mode_gele" est actif (application en lecture seule).
 * Utilisé pour masquer les boutons d'ajout/modification/suppression.
 */
export function useFrozen(): boolean {
  const { enabled } = useAddon("mode_gele");
  return enabled;
}
