import { useEffect } from "react";
import { useEntreprise } from "@/hooks/useEntreprise";
import { useLogoUrl } from "@/hooks/useLogoUrl";

/**
 * Applique dynamiquement le favicon défini dans le profil entreprise.
 * Met à jour <link rel="icon"> côté client uniquement.
 */
export function FaviconApplier() {
  const { entreprise } = useEntreprise();
  const stored = (entreprise as any)?.favicon_url as string | null | undefined;
  const { data: signedUrl } = useLogoUrl(stored);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!signedUrl) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = signedUrl;
  }, [signedUrl]);

  return null;
}