-- Permettre à tous les rôles internes (admin, agent_vente, agent_montage)
-- de lire la table versements pour calculer le reste des commandes.
GRANT SELECT ON public.versements TO authenticated;

DROP POLICY IF EXISTS "versements_select_auth" ON public.versements;
CREATE POLICY "versements_select_auth" ON public.versements
  FOR SELECT TO authenticated USING (true);
