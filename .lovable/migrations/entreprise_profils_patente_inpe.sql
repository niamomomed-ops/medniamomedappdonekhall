-- Ajout des champs Patente et Code INPE sur les profils société
-- À exécuter manuellement dans le SQL Editor Supabase.

ALTER TABLE public.entreprise_profils
  ADD COLUMN IF NOT EXISTS patente TEXT,
  ADD COLUMN IF NOT EXISTS code_inpe TEXT;

-- Vérification :
-- SELECT id, nom, patente, code_inpe, dernier_num_facture
-- FROM public.entreprise_profils ORDER BY nom;
