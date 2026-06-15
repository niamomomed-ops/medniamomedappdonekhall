# Prompt 92 — Facture mutuelle par profil entreprise

Spec complexe couvrant DB, UI demande mutuelle, formulaire facture, templates d'impression, numérotation par profil, et liste/filtres. Respect des règles : **aucune migration auto Supabase** — je fournis le SQL, vous l'exécutez.

## 1. Migration SQL (à exécuter manuellement)

Fichier `.lovable/migrations/factures_mutuelle_profils.sql` :

```sql
ALTER TABLE public.factures
  ADD COLUMN IF NOT EXISTS od_addition NUMERIC,
  ADD COLUMN IF NOT EXISTS og_addition NUMERIC,
  ADD COLUMN IF NOT EXISTS addition NUMERIC,
  ADD COLUMN IF NOT EXISTS montant_lettres TEXT,
  ADD COLUMN IF NOT EXISTS payee_espece BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS source_correction TEXT CHECK (source_correction IN ('interne','externe')),
  ADD COLUMN IF NOT EXISTS beneficiaire_nom TEXT,
  ADD COLUMN IF NOT EXISTS profil_id UUID REFERENCES public.entreprise_profils(id),
  ADD COLUMN IF NOT EXISTS demande_mutuelle_id UUID REFERENCES public.demandes_mutuelles(id);

ALTER TABLE public.entreprise_profils
  ADD COLUMN IF NOT EXISTS dernier_num_facture INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS factures_demande_mutuelle_idx
  ON public.factures(demande_mutuelle_id);
```

## 2. Fiche demande mutuelle — bouton Créer/Voir Facture

`src/routes/dashboard.mutuelles.$id.tsx` : ajouter bouton admin-only, visible si `statut ∈ {remplie, livree}`. Texte = « Voir Facture » si une `factures.demande_mutuelle_id = mutuelle.id` existe, sinon « Créer Facture ». Click → navigate `/dashboard/mutuelles/:id/facture`.

## 3. Page formulaire facture mutuelle

Nouvelle route `src/routes/dashboard.mutuelles.$id.facture.tsx` avec sections :
1. **Profil entreprise** — `Select` (par défaut `is_default`). Au changement → recalcule numéro affiché `FAC-${(dernier_num_facture+1).padStart(5,'0')}` (lecture seule).
2. **Client / bénéficiaire** — pré-rempli depuis `demande.beneficiaire_nom || client.nom_complet`. Si `source_correction='externe'` → lecture seule + bandeau d'alerte.
3. **Correction optique** OD/OG (Sph, Cyl, Axe, Add) + lentilles, pré-remplie depuis prescription liée à la commande ; lecture seule si externe.
4. **Description verres** (input texte).
5. **Tarification** : prix monture, prix verre, total auto, `montant_lettres` auto via `src/lib/number-to-french.ts` existant.
6. **Options** : checkbox « Payée en espèce ».
7. Boutons : Aperçu / Imprimer / Enregistrer.

Mode édition : recharge facture existante ; `numero_facture` et `profil_id` **immuables** (champs disabled).

## 4. Server functions

`src/lib/factures.functions.ts` (créer ou étendre) :
- `getFactureByMutuelle(mutuelle_id)`
- `createFactureMutuelle(data)` — lit profil, calcule `FAC-XXXXX`, insert, update `dernier_num_facture` (transaction côté serveur).
- `updateFactureMutuelle(id, partial)` — interdit modifier `numero_facture` et `profil_id`.

## 5. Templates d'impression

`src/components/facture-templates/` :
- `FactureTemplate.tsx` (switch sur `profil.nom` ou un mapping)
- `TemplateKhallouki.tsx`
- `TemplateCabinet.tsx`

Style : fond blanc, pas de pointillés, pas d'image fond, A4. Layout selon ASCII de la spec. Stamp « PAYÉE EN ESPÈCE » conditionnel. Réutilise tokens design existants.

Impression via `window.print()` dans une fenêtre dédiée (réutiliser `src/lib/facture-print.ts` si présent).

## 6. Liste mutuelles — colonnes & filtres

`src/routes/dashboard.mutuelles.index.tsx` :
- Colonnes ajoutées : **Profil** (jointure facture→profil), **N° Facture**.
- Filtres ajoutés : `Select` profil, `Input` recherche N° facture (LIKE).

## 7. Demande mutuelle — bouton « Continuer sans commande »

Dans `src/routes/dashboard.mutuelles.new.tsx` : ajouter bouton (même UX que côté factures) permettant de skip la sélection de commande.

## Détails techniques

- Réutiliser style existant de `dashboard.factures.*` (composants, classes, espacements). Aucun nouveau design system.
- Hook `useEntrepriseProfils` déjà disponible.
- Pagination clients (récente modif) inchangée.
- `payee_espece` rendu en stamp CSS (rotate -8deg, border 3px solid, couleur tokenisée).

## Hors-scope (non modifié)

- Logique métier statuts/livraison des mutuelles
- Section Factures existante (style, flow)
- Fiche commande et flow statuts

Souhaitez-vous que je procède à l'implémentation complète, ou préférez-vous découper en étapes (ex. d'abord SQL + bouton + form, puis templates impression, puis liste/filtres) ?
