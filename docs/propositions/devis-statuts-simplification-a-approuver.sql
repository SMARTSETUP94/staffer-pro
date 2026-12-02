-- PROPOSITION À APPROUVER — non appliquée.
-- Statuts des devis : Brouillon → Finalisé → Envoyé → Signé, sorties Refusé et Remplacé (décision de Gabin, 02/12/2026).
--
-- CHOIX TECHNIQUES (à valider) :
--  * aucune valeur n'est retirée de l'enum devis_redaction_statut. « a_valider » reste, inutilisée.
--    « transfere » reste la valeur ENREGISTRÉE du statut affiché « Envoyé » : la renommer casserait 22 fonctions
--    et la version publiée. Les 9 devis « transfere » n'ont donc AUCUNE ligne modifiée : ils s'affichent « Envoyé ».
--  * le numéro ProGBat n'est plus un statut : l'enregistrer ne change plus le statut.
--
-- ADDITIF : 1 colonne (devis.a_relire_le), 1 fonction nouvelle (devis_repasser_brouillon).
-- NON ADDITIF (comportement modifié de fonctions existantes, redéfinies depuis leur définition relue le 02/12) :
--  * devis_statut_changer : refuse désormais « → à valider » ; la finalisation efface la mention « À relire » ;
--  * devis_soumettre (2 signatures) : ne change plus le statut, pose « À relire » et fusionne la note ;
--  * devis_enregistrer_transfert : n'écrit plus statut_redaction ; accepté sur un devis Finalisé ou Envoyé.
-- DONNÉES : les devis « a_valider » (2 aujourd'hui : 9492-R1, 9591-R2) repassent en brouillon avec la mention
--  « À relire » et une ligne au journal des statuts. Aucun montant, aucune version, aucun autre devis touché.
-- Rien n'est supprimé, sauf par devis_repasser_brouillon qui retire le figé de la finalisation annulée
--  (totaux figés, dates figées, coûts figés) — recréé à la finalisation suivante.

-- 1. Mention « À relire » -------------------------------------------------------------------------
ALTER TABLE public.devis ADD COLUMN a_relire_le timestamptz;
COMMENT ON COLUMN public.devis.a_relire_le IS
  'Mention « À relire » posée par devis_soumettre (Claude) sur un brouillon ; effacée à la finalisation. Remplace le statut a_valider (DEPRECATED, valeur d''enum conservée inutilisée).';

-- 2. Changement de statut : plus de « à valider » ; la finalisation efface « À relire » -----------
CREATE OR REPLACE FUNCTION public.devis_statut_changer(_devis_id uuid, _statut devis_redaction_statut)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; v_calc jsonb;
BEGIN
  PERFORM devis_assert_ecriture(_devis_id, false);
  SELECT * INTO d FROM devis WHERE id=_devis_id FOR UPDATE;
  IF d.est_modele THEN RAISE EXCEPTION 'Un modèle n''a pas de statut'; END IF;
  IF _statut='a_valider' THEN
    RAISE EXCEPTION 'Le statut « À valider » n''existe plus : finalisez le devis (les contrôles sont rejoués à la finalisation)';
  ELSIF _statut='brouillon' AND d.statut_redaction='a_valider' THEN
    UPDATE devis SET statut_redaction='brouillon', updated_at=now() WHERE id=_devis_id;
  ELSIF _statut='valide' AND d.statut_redaction IN ('brouillon','a_valider') THEN
    IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Validation réservée au chargé d''affaires de l''affaire ou à un admin' USING ERRCODE='42501'; END IF;
    -- Les forfaits sans prix sont désormais des avertissements confirmables, contrôlés par le trigger commun.
    v_calc := devis_calculer_interne(_devis_id);
    INSERT INTO devis_snapshot_couts(devis_id, cout_total, marge, fige_le, detail)
      VALUES (_devis_id, (v_calc->>'cout_total')::numeric, v_calc->'marge', now(),
              jsonb_build_object('decomposition',v_calc->'decomposition','marge_pct',v_calc->'marge_pct',
                                 'cout_complet',v_calc->'cout_complet','couts_manquants',v_calc->'couts_manquants','net_ht',v_calc->'net_ht'))
      ON CONFLICT (devis_id) DO UPDATE SET cout_total=EXCLUDED.cout_total, marge=EXCLUDED.marge, fige_le=EXCLUDED.fige_le, detail=EXCLUDED.detail;
    UPDATE devis SET statut_redaction='valide', valide_par=auth.uid(), valide_le=now(), a_relire_le=NULL,
      totaux_snapshot=v_calc - 'cout_total' - 'marge' - 'cout_complet' - 'marge_pct' - 'decomposition' - 'couts_manquants',
      montant_ht=coalesce((v_calc->>'net_ht')::numeric,(v_calc->>'total_ht')::numeric),
      dates_snapshot=(SELECT jsonb_build_object('date_opportunite',a.created_at::date,'date_devis',d.date_devis,'date_validite',d.date_validite,
         'date_visite_technique',a.date_visite_technique,'date_montage',a.date_montage,'date_evenement_debut',a.date_evenement_debut,
         'date_evenement_fin',a.date_evenement_fin,'date_demontage',a.date_demontage) FROM affaires a WHERE a.id=d.affaire_id),
      updated_at=now()
    WHERE id=_devis_id;
  ELSIF _statut IN ('refuse','remplace') AND d.statut_redaction IN ('brouillon','a_valider','valide','transfere') THEN
    IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Changement réservé à l''application' USING ERRCODE='42501'; END IF;
    IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
    UPDATE devis SET statut_redaction=_statut, updated_at=now() WHERE id=_devis_id;
  ELSE
    RAISE EXCEPTION 'Transition non autorisée : % → %', d.statut_redaction, _statut;
  END IF;
END $function$;

-- 3. devis_soumettre : pose « À relire » et enregistre la note, sans changer le statut -------------
-- Les contrôles « Avant de valider » ne sont plus joués ici : ils restent au passage en Finalisé (humain).
CREATE OR REPLACE FUNCTION public.devis_soumettre(_devis_id uuid, _note text, _confirmer_avertissements boolean, _empreinte_controles text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.devis_assert_ecriture(_devis_id);  -- droits + brouillon uniquement
  PERFORM set_config('app.devis_rpc','on',true);
  UPDATE public.devis SET a_relire_le=now(), updated_at=now() WHERE id=_devis_id;
  PERFORM public.devis_note_fusionner(_devis_id,_note);
  RETURN jsonb_build_object('devis_id',_devis_id,'statut_redaction','brouillon','a_relire',true);
END $function$;

CREATE OR REPLACE FUNCTION public.devis_soumettre(_devis_id uuid, _note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.devis_soumettre(_devis_id,_note,false,NULL);
END $function$;

-- 4. Numéro ProGBat : une information, plus un statut ---------------------------------------------
CREATE OR REPLACE FUNCTION public.devis_enregistrer_transfert(_devis_id uuid, _numero text, _total_progbat numeric, _motif text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; v_net numeric; v_ecart numeric; v_num text := upper(trim(coalesce(_numero,''))); v_def boolean; v_etape text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  PERFORM mcp_assert_legacy_oauth_write('devis_enregistrer_transfert');
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Transfert réservé au chargé d''affaires de l''affaire ou à un admin' USING ERRCODE='42501'; END IF;
  v_def := v_num ~ '^D-\d{6}-\d{4}$';
  IF NOT v_def AND v_num !~ '^S\d{6}$' THEN
    RAISE EXCEPTION 'Numéro ProGBat invalide : S + 6 chiffres (brouillon ProGBat) ou D-AAAAMM-NNNN (devis finalisé)'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN
    RAISE EXCEPTION 'Seul un devis finalisé ou envoyé peut recevoir un numéro ProGBat'; END IF;
  IF d.numero_progbat IS NULL THEN v_etape := CASE WHEN v_def THEN 'definitif' ELSE 'import' END;
  ELSIF d.numero_progbat ~ '^S\d{6}$' THEN
    IF NOT v_def THEN RAISE EXCEPTION 'Import déjà enregistré (%) : saisir le numéro définitif D-AAAAMM-NNNN attribué à la finalisation', d.numero_progbat; END IF;
    v_etape := 'finalisation';
  ELSE RAISE EXCEPTION 'Transfert déjà enregistré (%)', d.numero_progbat; END IF;
  IF EXISTS (SELECT 1 FROM devis WHERE numero_progbat=v_num AND id<>_devis_id AND redige_dans_staffing AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Ce numéro ProGBat est déjà attribué à un autre devis'; END IF;
  IF _total_progbat IS NULL OR _total_progbat < 0 THEN RAISE EXCEPTION 'Total HT ProGBat obligatoire'; END IF;
  v_net := coalesce((d.totaux_snapshot->>'net_ht')::numeric, (devis_calculer_interne(_devis_id)->>'net_ht')::numeric);
  v_ecart := round(_total_progbat,2) - round(v_net,2);
  IF v_ecart <> 0 AND nullif(trim(coalesce(_motif,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Écart de % € entre ProGBat et Staffing : motif obligatoire', replace(to_char(v_ecart,'FM999999990.00'),'.',','); END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  -- Le statut n'est plus touché : « Envoyé » ne vient que de « Marquer envoyé » (devis_marquer_envoye).
  UPDATE devis SET numero_progbat=v_num,
         numero_progbat_provisoire=CASE v_etape WHEN 'import' THEN v_num WHEN 'finalisation' THEN d.numero_progbat ELSE numero_progbat_provisoire END,
         total_progbat=round(_total_progbat,2), ecart_progbat_motif=CASE WHEN v_ecart<>0 THEN trim(_motif) END,
         transfere_progbat_le=CASE WHEN v_etape='finalisation' THEN transfere_progbat_le ELSE now() END,
         transfere_progbat_par=CASE WHEN v_etape='finalisation' THEN transfere_progbat_par ELSE auth.uid() END,
         progbat_finalise_le=CASE WHEN v_def THEN now() END, progbat_finalise_par=CASE WHEN v_def THEN auth.uid() END,
         updated_at=now()
   WHERE id=_devis_id;
  RETURN jsonb_build_object('devis_id',_devis_id,'etape',v_etape,'numero_progbat',v_num,'definitif',v_def,'net_ht_staffing',round(v_net,2),
    'total_progbat',round(_total_progbat,2),'ecart',v_ecart,'statut_redaction',d.statut_redaction);
END $function$;

-- 5. Repasser un devis Finalisé en Brouillon (motif obligatoire, journalisé) -----------------------
CREATE FUNCTION public.devis_repasser_brouillon(_devis_id uuid, _motif text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d record; v_texte text := nullif(btrim(coalesce(_motif,'')),''); v_pieces int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Retour en brouillon réservé à l''application' USING ERRCODE='42501'; END IF;
  IF length(coalesce(v_texte,'')) < 3 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF;
  IF length(v_texte) > 1000 THEN RAISE EXCEPTION 'Motif trop long (1 000 caractères au plus)'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN
    RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire' USING ERRCODE='42501'; END IF;
  IF d.statut_redaction='brouillon' THEN RAISE EXCEPTION 'Ce devis est déjà en brouillon'; END IF;
  IF d.statut_redaction IN ('transfere','signe') OR d.date_envoi IS NOT NULL OR d.numero_progbat IS NOT NULL
     OR d.transfere_progbat_le IS NOT NULL OR d.pennylane_quote_id IS NOT NULL OR d.pennylane_transfere_le IS NOT NULL
     OR d.date_signature IS NOT NULL OR d.signe_vers_fabrication_le IS NOT NULL THEN
    RAISE EXCEPTION 'Déjà envoyé au client : faites une nouvelle version'; END IF;
  IF d.statut_redaction<>'valide' THEN RAISE EXCEPTION 'Seul un devis finalisé peut repasser en brouillon'; END IF;
  SELECT count(*) INTO v_pieces FROM fabrication_pieces p WHERE p.supprime_le IS NULL AND (p.devis_famille_id=_devis_id
     OR p.devis_ligne_id IN (SELECT l.id FROM devis_lignes l WHERE l.devis_id=_devis_id));
  IF v_pieces > 0 THEN
    RAISE EXCEPTION '% pièce(s) de fabrication ont été reprises de ce devis : faites une nouvelle version', v_pieces; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  INSERT INTO devis_statuts_journal(devis_id,affaire_id,de,vers,motif_code,motif_texte,consequences,auteur)
  VALUES(_devis_id,d.affaire_id,'valide','brouillon','autre',v_texte,
    jsonb_build_object('action','repasser_brouillon','finalise_le',d.valide_le,'finalise_par',d.valide_par,
      'net_ht_fige',coalesce(d.totaux_snapshot->>'net_ht',d.totaux_snapshot->>'total_ht')),auth.uid());
  -- État normal d'un brouillon : plus rien de figé ; la finalisation suivante rejoue les contrôles et refige tout.
  DELETE FROM devis_snapshot_couts WHERE devis_id=_devis_id;
  UPDATE devis SET statut_redaction='brouillon', valide_par=NULL, valide_le=NULL, totaux_snapshot=NULL, dates_snapshot=NULL, updated_at=now()
   WHERE id=_devis_id;
  RETURN jsonb_build_object('devis_id',_devis_id,'statut_redaction','brouillon');
END $$;
REVOKE ALL ON FUNCTION public.devis_repasser_brouillon(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_repasser_brouillon(uuid,text) TO authenticated, service_role;

-- 6. Données : les devis « à valider » repassent en brouillon, mention « À relire », trace au journal ---
-- Auteur de la trace : Gabin (décision du 02/12/2026). Aucun montant ni version modifié.
DO $$
BEGIN
  PERFORM set_config('app.devis_rpc','on',true);
  INSERT INTO public.devis_statuts_journal(devis_id,affaire_id,de,vers,motif_code,motif_texte,consequences,auteur)
  SELECT id,affaire_id,'a_valider','brouillon','autre',
    'Statut « À valider » supprimé (décision de Gabin, 02/12/2026) : retour en brouillon avec la mention « À relire »',
    jsonb_build_object('action','suppression_a_valider'),'afcb9389-edb4-4ce0-b82c-e302a0aff71a'
  FROM public.devis WHERE statut_redaction='a_valider';
  UPDATE public.devis SET statut_redaction='brouillon', a_relire_le=now() WHERE statut_redaction='a_valider';
END $$;
