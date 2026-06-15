-- Prompt 92 — Facture mutuelle par profil entreprise
-- À exécuter manuellement dans le SQL Editor Supabase.

ALTER TABLE public.factures
  ADD COLUMN IF NOT EXISTS od_addition NUMERIC,
  ADD COLUMN IF NOT EXISTS og_addition NUMERIC,
  ADD COLUMN IF NOT EXISTS montant_lettres TEXT,
  ADD COLUMN IF NOT EXISTS payee_espece BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS source_correction TEXT CHECK (source_correction IN ('interne','externe')),
  ADD COLUMN IF NOT EXISTS beneficiaire_nom TEXT,
  ADD COLUMN IF NOT EXISTS profil_id UUID REFERENCES public.entreprise_profils(id),
  ADD COLUMN IF NOT EXISTS demande_mutuelle_id UUID REFERENCES public.demandes_mutuelles(id) ON DELETE SET NULL;

ALTER TABLE public.entreprise_profils
  ADD COLUMN IF NOT EXISTS dernier_num_facture INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS factures_demande_mutuelle_idx
  ON public.factures(demande_mutuelle_id);

CREATE INDEX IF NOT EXISTS factures_profil_idx
  ON public.factures(profil_id);

-- Vérification :
-- SELECT id, numero_facture, profil_id, demande_mutuelle_id, payee_espece, source_correction
-- FROM public.factures LIMIT 10;
