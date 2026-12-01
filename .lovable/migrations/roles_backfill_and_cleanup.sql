-- À exécuter dans le SQL Editor Lovable Cloud.
-- Aligne user_roles sur personnel pour éviter les blocages d'accès et les
-- débordements de visibilité entre agents.

-- 1) Backfill : insère le rôle dans user_roles pour tout personnel actif qui
--    n'a aucune ligne user_roles.
INSERT INTO public.user_roles (user_id, role)
SELECT p.id, p.role::public.app_role
FROM public.personnel p
WHERE p.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id
  );

-- 2) Nettoyage : supprime toute ligne user_roles.admin pour un utilisateur
--    dont la fiche personnel n'est pas admin (ou est suspendue / absente).
--    Empêche un ancien rôle admin de donner par erreur la visibilité globale
--    à un agent_vente.
DELETE FROM public.user_roles ur
WHERE ur.role = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.personnel p
    WHERE p.id = ur.user_id
      AND p.status = 'active'
      AND p.role = 'admin'
  )
  -- Garde-fou : on ne touche pas aux comptes démo fixes (pas de ligne personnel).
  AND EXISTS (
    SELECT 1 FROM public.personnel p2 WHERE p2.id = ur.user_id
  );

-- 3) Aligne user_roles.agent_vente / agent_montage si personnel.role a changé.
--    Supprime les rôles qui ne correspondent plus, puis (re)insère le bon.
DELETE FROM public.user_roles ur
USING public.personnel p
WHERE ur.user_id = p.id
  AND ur.role <> p.role::public.app_role
  AND ur.role <> 'admin';   -- l'admin a déjà été géré ci-dessus

INSERT INTO public.user_roles (user_id, role)
SELECT p.id, p.role::public.app_role
FROM public.personnel p
WHERE p.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = p.id AND ur.role = p.role::public.app_role
  );

-- 4) Caisses : assure que agent_id est bien renseigné (fallback opened_by).
UPDATE public.caisses
SET agent_id = opened_by
WHERE agent_id IS NULL AND opened_by IS NOT NULL;
