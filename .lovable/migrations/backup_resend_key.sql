-- Ajoute une clé Resend personnelle + adresse "from" aux réglages de sauvegarde
ALTER TABLE public.backup_settings
  ADD COLUMN IF NOT EXISTS resend_api_key text,
  ADD COLUMN IF NOT EXISTS resend_from text;
