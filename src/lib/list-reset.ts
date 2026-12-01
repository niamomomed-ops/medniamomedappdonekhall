import { useEffect } from "react";

/**
 * Petit bus d'événements : cliquer sur un élément du menu principal doit
 * réinitialiser la liste affichée (filtres, recherche, tri, pagination),
 * même si la route ne change pas (donc pas de remontage du composant).
 */
export const LIST_RESET_EVENT = "app:list-reset";

export function dispatchListReset() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LIST_RESET_EVENT));
}

export function useListReset(onReset: () => void) {
  useEffect(() => {
    const handler = () => onReset();
    window.addEventListener(LIST_RESET_EVENT, handler);
    return () => window.removeEventListener(LIST_RESET_EVENT, handler);
  });
}
