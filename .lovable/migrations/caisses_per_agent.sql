-- Per-agent caisses & transactions (à exécuter dans le SQL Editor de Lovable Cloud)

-- 1. Backfill agent_id depuis opened_by (anciens enregistrements)
UPDATE public.caisses
SET agent_id = opened_by
WHERE agent_id IS NULL AND opened_by IS NOT NULL;

-- 2. RLS caisses : agent ne voit/gère que les siennes ; admin voit tout
ALTER TABLE public.caisses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "caisses_select_own_or_admin" ON public.caisses;
CREATE POLICY "caisses_select_own_or_admin" ON public.caisses
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR agent_id = auth.uid()
    OR opened_by = auth.uid()
  );

DROP POLICY IF EXISTS "caisses_insert_self_or_admin" ON public.caisses;
CREATE POLICY "caisses_insert_self_or_admin" ON public.caisses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS "caisses_update_own_or_admin" ON public.caisses;
CREATE POLICY "caisses_update_own_or_admin" ON public.caisses
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR agent_id = auth.uid()
    OR opened_by = auth.uid()
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR agent_id = auth.uid()
    OR opened_by = auth.uid()
  );

-- 3. RLS transactions : restreintes aux transactions des caisses de l'agent
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tx_select_own_caisse_or_admin" ON public.transactions;
CREATE POLICY "tx_select_own_caisse_or_admin" ON public.transactions
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.caisses c
      WHERE c.id = transactions.caisse_id
        AND (c.agent_id = auth.uid() OR c.opened_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "tx_insert_own_caisse_or_admin" ON public.transactions;
CREATE POLICY "tx_insert_own_caisse_or_admin" ON public.transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.caisses c
      WHERE c.id = transactions.caisse_id
        AND c.status = 'open'
        AND (c.agent_id = auth.uid() OR c.opened_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "tx_update_own_caisse_or_admin" ON public.transactions;
CREATE POLICY "tx_update_own_caisse_or_admin" ON public.transactions
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.caisses c
      WHERE c.id = transactions.caisse_id
        AND (c.agent_id = auth.uid() OR c.opened_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "tx_delete_own_caisse_or_admin" ON public.transactions;
CREATE POLICY "tx_delete_own_caisse_or_admin" ON public.transactions
  FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.caisses c
      WHERE c.id = transactions.caisse_id
        AND (c.agent_id = auth.uid() OR c.opened_by = auth.uid())
    )
  );

-- 4. Index pour perf
CREATE INDEX IF NOT EXISTS caisses_agent_id_idx ON public.caisses(agent_id);
CREATE INDEX IF NOT EXISTS transactions_caisse_id_idx ON public.transactions(caisse_id);
