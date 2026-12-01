-- Global monthly position for commandes (independent of agent).
-- Ensures column, trigger, RPC and backfill are all consistent.

ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS monthly_position integer;

-- (Re)create trigger function: assigns the next global position for the
-- month of NEW.created_at. SECURITY DEFINER bypasses RLS so the MAX scan
-- sees ALL rows, not just those visible to the current agent.
CREATE OR REPLACE FUNCTION public.set_commande_monthly_position()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.monthly_position IS NULL THEN
    SELECT COALESCE(MAX(monthly_position), 0) + 1
      INTO NEW.monthly_position
      FROM public.commandes
     WHERE date_trunc('month', created_at)
         = date_trunc('month', COALESCE(NEW.created_at, now()));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_commande_monthly_position ON public.commandes;
CREATE TRIGGER trg_set_commande_monthly_position
BEFORE INSERT ON public.commandes
FOR EACH ROW
EXECUTE FUNCTION public.set_commande_monthly_position();

-- Global count RPC for the current month (used by the dashboard chip).
CREATE OR REPLACE FUNCTION public.commandes_current_month_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(COUNT(*), 0)::int
    FROM public.commandes
   WHERE date_trunc('month', created_at) = date_trunc('month', now());
$$;

GRANT EXECUTE ON FUNCTION public.commandes_current_month_count() TO authenticated, anon;

-- Backfill: recompute monthly_position globally for ALL existing rows,
-- ordering by created_at ASC within each month. This overwrites any older
-- per-agent numbering that may have been stored.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY date_trunc('month', created_at)
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.commandes
)
UPDATE public.commandes c
SET monthly_position = r.rn
FROM ranked r
WHERE c.id = r.id
  AND (c.monthly_position IS DISTINCT FROM r.rn);
