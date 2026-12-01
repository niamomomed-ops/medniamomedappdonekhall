-- Supprime la civilité en tête des noms stockés (M., Mr., Mme., Mlle., Enf., Dr., Pr.)
UPDATE public.clients
SET nom_complet = trim(regexp_replace(nom_complet, '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+', '', 'i'))
WHERE nom_complet ~* '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+';

UPDATE public.demande_mutuelles
SET beneficiaire_nom = trim(regexp_replace(beneficiaire_nom, '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+', '', 'i'))
WHERE beneficiaire_nom ~* '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+';

UPDATE public.factures
SET nom_facture = trim(regexp_replace(nom_facture, '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+', '', 'i'))
WHERE nom_facture ~* '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+';

UPDATE public.factures
SET beneficiaire_nom = trim(regexp_replace(beneficiaire_nom, '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+', '', 'i'))
WHERE beneficiaire_nom ~* '^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+';
