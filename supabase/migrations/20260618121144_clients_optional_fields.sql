ALTER TABLE public.clients ALTER COLUMN date_naissance DROP NOT NULL;
ALTER TABLE public.clients ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.clients ALTER COLUMN adresse DROP NOT NULL;
DO $$
DECLARE cname text;
BEGIN
  SELECT conname INTO cname
  FROM pg_constraint
  WHERE conrelid = 'public.clients'::regclass
    AND contype = 'u'
    AND pg_get_constraintdef(oid) ILIKE '%(email)';
  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.clients DROP CONSTRAINT %I', cname);
  END IF;
END $$;
