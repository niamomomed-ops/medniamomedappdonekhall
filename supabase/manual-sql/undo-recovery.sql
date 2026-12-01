-- À exécuter manuellement dans l'éditeur SQL de la base connectée.
-- Une seule transaction PostgreSQL restaure commande, encaissement et historique.
CREATE OR REPLACE FUNCTION public.undo_recovery(p_transaction_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_cmd public.commandes%ROWTYPE;
  v_delivery public.order_history%ROWTYPE;
  v_payment public.versements%ROWTYPE;
  v_count integer;
  v_label text;
  v_reste numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid() AND ur.role = 'admin'
  ) OR EXISTS (
    SELECT 1 FROM public.personnel p WHERE p.id = auth.uid()
      AND (p.role <> 'admin' OR p.status <> 'active')
  ) THEN
    RAISE EXCEPTION 'Action réservée à l’administrateur.';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND OR v_tx.type <> 'entree' OR v_tx.is_manual IS DISTINCT FROM false
     OR v_tx.description NOT LIKE 'Règlement récupération — % — %' THEN
    RAISE EXCEPTION 'Cette ligne n’est pas un règlement de récupération annulable.';
  END IF;

  v_label := split_part(v_tx.description, ' — ', 2);
  SELECT count(*) INTO v_count FROM public.commandes c
    WHERE c.numero_commande = v_label OR c.id::text = v_label;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Impossible d’identifier la commande sans ambiguïté.';
  END IF;
  SELECT * INTO v_cmd FROM public.commandes c
    WHERE c.numero_commande = v_label OR c.id::text = v_label FOR UPDATE;
  IF v_cmd.status <> 'livree' OR v_cmd.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'La commande n’est plus livrée : annulation impossible.';
  END IF;

  SELECT * INTO v_delivery FROM public.order_history h
    WHERE h.commande_id = v_cmd.id AND h.new_status = 'livree'
    ORDER BY h.changed_at DESC, h.id DESC LIMIT 1;
  IF NOT FOUND OR v_delivery.old_status NOT IN ('finalise', 'en_reception')
    OR abs(extract(epoch FROM (v_tx.created_at - v_delivery.changed_at))) > 120 THEN
    RAISE EXCEPTION 'La livraison liée à ce règlement est introuvable ou trop ancienne par rapport au paiement.';
  END IF;
  -- Une correction ou un changement postérieur rendrait le retour incohérent.
  IF EXISTS (SELECT 1 FROM public.order_history h WHERE h.commande_id = v_cmd.id
    AND h.changed_at > v_delivery.changed_at AND h.new_status <> 'dette_recuperation') THEN
    RAISE EXCEPTION 'La commande a changé après la livraison : annulation impossible.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.versements v WHERE v.commande_id = v_cmd.id
    AND v.created_at > v_tx.created_at) THEN
    RAISE EXCEPTION 'Un autre paiement a eu lieu après la récupération.';
  END IF;
  -- La livraison peut aussi avoir marqué une demande mutuelle comme livrée.
  -- Sans lien explicite vers cette livraison, ne jamais modifier celle-ci à l’aveugle.
  IF EXISTS (SELECT 1 FROM public.demande_mutuelle_commandes dmc
    JOIN public.demandes_mutuelles dm ON dm.id = dmc.demande_id
    WHERE dmc.commande_id = v_cmd.id AND dm.livree = true
      AND dm.livree_at >= v_delivery.changed_at - interval '2 minutes') THEN
    RAISE EXCEPTION 'Une demande mutuelle a aussi été livrée : vérifiez-la avant d’annuler.';
  END IF;

  -- Le versement est créé avant la transaction dans deliverCommande. En cas de
  -- doublon indistinguable, refuser plutôt que supprimer un autre encaissement.
  SELECT count(*) INTO v_count FROM public.versements v
    WHERE v.commande_id = v_cmd.id AND v.caisse_id = v_tx.caisse_id
      AND v.amount = v_tx.amount AND v.created_by IS NOT DISTINCT FROM v_tx.created_by
      AND v.created_at BETWEEN v_tx.created_at - interval '2 minutes' AND v_tx.created_at;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Versement lié introuvable ou ambigu : aucune donnée modifiée.';
  END IF;
  SELECT * INTO v_payment FROM public.versements v
    WHERE v.commande_id = v_cmd.id AND v.caisse_id = v_tx.caisse_id
      AND v.amount = v_tx.amount AND v.created_by IS NOT DISTINCT FROM v_tx.created_by
      AND v.created_at BETWEEN v_tx.created_at - interval '2 minutes' AND v_tx.created_at
    FOR UPDATE;

  v_reste := greatest(0, v_cmd.montant - v_cmd.avance -
    (SELECT coalesce(sum(v.amount), 0) FROM public.versements v
     WHERE v.commande_id = v_cmd.id AND v.id <> v_payment.id));

  DELETE FROM public.transactions WHERE id = v_tx.id;
  DELETE FROM public.versements WHERE id = v_payment.id;
  DELETE FROM public.dettes WHERE commande_id = v_cmd.id;
  DELETE FROM public.order_history WHERE commande_id = v_cmd.id
    AND new_status = 'dette_recuperation' AND changed_at >= v_delivery.changed_at;
  DELETE FROM public.order_history WHERE id = v_delivery.id;
  UPDATE public.commandes SET status = v_delivery.old_status, reste = v_reste,
    livraison_via_qr = false
    WHERE id = v_cmd.id;
END;
$$;

REVOKE ALL ON FUNCTION public.undo_recovery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_recovery(uuid) TO authenticated;