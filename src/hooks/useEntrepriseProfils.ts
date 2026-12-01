import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEntreprise, type Entreprise, DEFAULT_HORAIRES } from "@/hooks/useEntreprise";

export type EntrepriseProfil = {
  id: string;
  nom: string;
  slogan: string | null;
  logo_url: string | null;
  telephone: string | null;
  whatsapp: string | null;
  telephone_magasin: string | null;
  whatsapp_magasin: string | null;
  email: string | null;
  site_web: string | null;
  adresse: string | null;
  couleur_principale: string | null;
  ice: string | null;
  rc: string | null;
  if_fiscal: string | null;
  ip: string | null;
  cnss: string | null;
  patente: string | null;
  code_inpe: string | null;
  dernier_num_facture?: number | null;
  is_default: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
};

export function useEntrepriseProfils() {
  return useQuery({
    queryKey: ["entreprise_profils"],
    queryFn: async (): Promise<EntrepriseProfil[]> => {
      const { data, error } = await (supabase as any)
        .from("entreprise_profils")
        .select("*")
        .order("is_default", { ascending: false })
        .order("nom", { ascending: true });
      if (error) {
        // Table absente (migration non appliquée) → renvoyer liste vide silencieusement
        if ((error as any).code === "42P01" || /relation .* does not exist/i.test(error.message)) {
          return [];
        }
        throw new Error(error.message);
      }
      return (data ?? []) as EntrepriseProfil[];
    },
    staleTime: 60_000,
  });
}

/**
 * Convertit un profil société en objet Entreprise (forme utilisée par les
 * composants d'impression existants).
 */
export function profilToEntreprise(p: EntrepriseProfil): Entreprise {
  return {
    id: p.id,
    nom: p.nom,
    slogan: p.slogan,
    telephone: p.telephone,
    whatsapp: p.whatsapp,
    telephone_magasin: p.telephone_magasin,
    whatsapp_magasin: p.whatsapp_magasin,
    email: p.email,
    site_web: p.site_web,
    adresse: p.adresse,
    ville: null,
    code_postal: null,
    logo_url: p.logo_url,
    favicon_url: null,
    horaires: DEFAULT_HORAIRES,
    couleur_principale: p.couleur_principale,
    ice: p.ice,
    rc: p.rc,
    if_fiscal: p.if_fiscal,
    ip: p.ip,
    cnss: p.cnss,
    updated_by: p.updated_by ?? null,
    updated_at: p.updated_at ?? null,
  };
}

/**
 * Renvoie l'entreprise "active" pour les impressions :
 * — profil sélectionné si plusieurs profils existent
 * — sinon, profil par défaut
 * — sinon, fallback sur la table entreprise existante
 */
export function useResolvedEntreprise(opts?: { autoDefault?: boolean }) {
  const autoDefault = opts?.autoDefault ?? true;
  const { entreprise } = useEntreprise();
  const { data: profils = [], isLoading } = useEntrepriseProfils();
  const defaultProfil = profils.find((p) => p.is_default) ?? profils[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!autoDefault) return;
    if (!selectedId && defaultProfil) setSelectedId(defaultProfil.id);
  }, [defaultProfil, selectedId, autoDefault]);

  // Quand autoDefault=false et rien de choisi : on n'active AUCUN profil
  // (le sélecteur reste vide et l'impression est bloquée côté UI).
  const selected = selectedId
    ? profils.find((p) => p.id === selectedId) ?? null
    : autoDefault
      ? defaultProfil
      : null;
  const active: Entreprise | null = selected
    ? profilToEntreprise(selected)
    : autoDefault
      ? entreprise
      : null;

  return {
    active,
    profils,
    selectedId: selected?.id ?? null,
    setSelectedId,
    hasMultiple: profils.length > 1,
    isLoading,
  };
}