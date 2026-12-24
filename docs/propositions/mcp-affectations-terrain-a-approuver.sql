-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude : outils « affecter_personne_etape » et « retirer_personne_etape » (planning terrain, écritures confirmées).
-- Aucune table, colonne, donnée ni politique modifiée. planning_terrain_ecrire_autorise, planning_terrain_affecter et toutes les
-- fonctions planning_* restent inchangées : l'écran Planning n'est pas concerné, et un jeton du connecteur reste refusé partout
-- ailleurs que dans les deux fonctions ci-dessous.
--
-- PARTIE A — ADDITIVE (3 fonctions nouvelles)
--   mcp_terrain_ouvert          : garde interne. Vrai seulement pour un jeton du connecteur, PENDANT la confirmation de l'un des
--                                 deux outils (ligne de mcp_write_dispatch_context de la transaction, même outil, même compte,
--                                 même client), connexion non révoquée, api.mcp + api.mcp.write, drapeaux mcp_v1 + mcp_v2_write,
--                                 logistique.etape.edit en périmètre global, ET rôle admin ou logistique (has_role).
--   app_affecter_personne_etape : crée les lignes d'affectation, même contenu que planning_terrain_affecter.
--   app_retirer_personne_etape  : supprime les lignes, comme le bouton « Retirer » de l'écran Planning (suppression de la ligne).
--   Les deux fonctions d'écriture s'exécutent avec les droits de leur propriétaire (SECURITY DEFINER), comme
--   planning_terrain_affecter : c'est ce qui permet de NE TOUCHER À AUCUNE politique de la table assignations. Les politiques
--   restrictives terrain_restrict_insert / update / delete continuent de refuser tout jeton du connecteur en écriture directe.
-- PARTIE B — NON ADDITIVE (2 fonctions redéfinies en entier depuis leur définition lue en base le 24/12/2026)
--   mcp_assert_write   : deux noms d'outils ajoutés (droit logistique.etape.edit) + contrôle du rôle admin ou logistique pour eux.
--   mcp_dispatch_write : deux branches ajoutées. Propriétaire (mcp_business_rls) et droits d'exécution conservés.
--   mcp_execute_write_locked, mcp_write_preview : inchangées.

-- Garde : arrêt si l'une des deux fonctions redéfinies a changé depuis la lecture du 24/12/2026.
DO $garde$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.mcp_assert_write(text)'::regprocedure) IS DISTINCT FROM '516b8f521ca2b9889282a900be45c657' THEN
    RAISE EXCEPTION 'mcp_assert_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure) IS DISTINCT FROM 'cff0f9d9bf3e65fe881671fb5613aada' THEN
    RAISE EXCEPTION 'mcp_dispatch_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde$;

-- ============================== PARTIE A — ADDITIVE ==============================

CREATE FUNCTION public.mcp_terrain_ouvert(_tool text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NOT NULL
  AND _tool IN ('affecter_personne_etape','retirer_personne_etape')
  AND EXISTS (SELECT 1 FROM public.mcp_write_dispatch_context d
    WHERE d.txid=txid_current() AND d.tool=_tool AND d.user_id=auth.uid() AND d.client_id=auth.jwt()->>'client_id')
  AND EXISTS (SELECT 1 FROM public.mcp_connections c
    WHERE c.user_id=auth.uid() AND c.client_id=auth.jwt()->>'client_id' AND c.revoked_at IS NULL)
  AND public.user_has_cap('api.mcp') AND public.user_has_cap('api.mcp.write')
  AND public.is_feature_flag_enabled('mcp_v1') AND public.is_feature_flag_enabled('mcp_v2_write')
  AND public.user_has_cap('logistique.etape.edit') AND public.user_cap_scope('logistique.etape.edit')='all'
  AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.has_role(auth.uid(),'logistique'::public.app_role));
$function$;
REVOKE ALL ON FUNCTION public.mcp_terrain_ouvert(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.app_affecter_personne_etape(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.affaire_etapes_logistiques; k text; ident uuid; j date;
  v_etape uuid; v_emp uuid; v_role text := COALESCE(NULLIF(_p->>'role',''),'equipier'); v_jours date[];
  v_auj date := (now() AT TIME ZONE 'Europe/Paris')::date;
  v_crees date[] := '{}'; v_deja date[] := '{}'; v_ids uuid[] := '{}';
BEGIN
  IF NOT public.mcp_terrain_ouvert('affecter_personne_etape') THEN
    RAISE EXCEPTION 'Affectation par le connecteur refusée : confirmation et rôle admin ou logistique requis' USING ERRCODE='42501'; END IF;
  FOR k IN SELECT jsonb_object_keys(_p) LOOP
    IF k NOT IN ('etape_id','etape_maj','employe_id','jours','role') THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP;
  v_etape := NULLIF(_p->>'etape_id','')::uuid; v_emp := NULLIF(_p->>'employe_id','')::uuid;
  IF v_etape IS NULL OR v_emp IS NULL OR jsonb_typeof(_p->'jours') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Étape, personne et jours obligatoires'; END IF;
  IF v_role NOT IN ('chef_equipe','equipier') THEN RAISE EXCEPTION 'Rôle invalide (equipier ou chef_equipe)'; END IF;
  SELECT * INTO e FROM affaire_etapes_logistiques WHERE id=v_etape FOR UPDATE;
  IF e.id IS NULL OR e.affaire_id IS DISTINCT FROM _affaire_id THEN RAISE EXCEPTION 'Étape introuvable sur ce chantier'; END IF;
  IF e.statut::text='annule' THEN RAISE EXCEPTION 'Étape annulée : affectation refusée'; END IF;
  IF e.updated_at IS DISTINCT FROM (_p->>'etape_maj')::timestamptz THEN RAISE EXCEPTION 'Étape modifiée depuis l''aperçu : demander un nouvel aperçu'; END IF;
  IF NOT EXISTS(SELECT 1 FROM employes WHERE id=v_emp AND actif) THEN RAISE EXCEPTION 'Personne inexistante ou inactive'; END IF;
  SELECT array_agg(DISTINCT d::date ORDER BY d::date) INTO v_jours FROM jsonb_array_elements_text(_p->'jours') d;
  IF v_jours IS NULL OR cardinality(v_jours) NOT BETWEEN 1 AND 31 OR cardinality(v_jours)<>jsonb_array_length(_p->'jours') THEN
    RAISE EXCEPTION 'Jours : 1 à 31 dates distinctes'; END IF;
  FOREACH j IN ARRAY v_jours LOOP
    IF j<e.date_debut OR j>COALESCE(e.date_fin,e.date_debut) THEN RAISE EXCEPTION 'Jour % hors de l''étape', j; END IF;
    IF j<v_auj THEN RAISE EXCEPTION 'Jour % déjà passé : aucune affectation dans le passé', j; END IF;
  END LOOP;
  FOREACH j IN ARRAY v_jours LOOP
    SELECT id INTO ident FROM assignations WHERE etape_logistique_id=v_etape AND date=j AND employe_id=v_emp LIMIT 1;
    IF ident IS NOT NULL THEN v_deja := v_deja || j;
    ELSE
      -- Même ligne que planning_terrain_affecter (origine « employe »).
      INSERT INTO assignations(affaire_id,employe_id,dispos_intervenant_id,date,demi_journee,heures,terrain,etape_logistique_id,source_terrain,role_terrain,created_by,heure_debut,heure_fin)
      VALUES(e.affaire_id,v_emp,NULL,j,'JOURNEE',0,true,v_etape,'manuelle',v_role,auth.uid(),e.heure_debut,e.heure_fin) RETURNING id INTO ident;
      v_crees := v_crees || j; v_ids := v_ids || ident;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('etape_id',v_etape,'employe_id',v_emp,'role',v_role,'jours_crees',to_jsonb(v_crees),
    'jours_deja_affectes',to_jsonb(v_deja),'assignation_ids',to_jsonb(v_ids),'nb_crees',cardinality(v_crees));
END $function$;
REVOKE ALL ON FUNCTION public.app_affecter_personne_etape(uuid,jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.app_affecter_personne_etape(uuid,jsonb) TO authenticated;

CREATE FUNCTION public.app_retirer_personne_etape(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.affaire_etapes_logistiques; k text; j date; n integer;
  v_etape uuid; v_emp uuid; v_jours date[]; v_ids uuid[]; v_attendus uuid[]; v_retires date[]; v_refus text;
  v_auj date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
  IF NOT public.mcp_terrain_ouvert('retirer_personne_etape') THEN
    RAISE EXCEPTION 'Retrait par le connecteur refusé : confirmation et rôle admin ou logistique requis' USING ERRCODE='42501'; END IF;
  FOR k IN SELECT jsonb_object_keys(_p) LOOP
    IF k NOT IN ('etape_id','etape_maj','employe_id','jours','assignation_ids') THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP;
  v_etape := NULLIF(_p->>'etape_id','')::uuid; v_emp := NULLIF(_p->>'employe_id','')::uuid;
  IF v_etape IS NULL OR v_emp IS NULL OR jsonb_typeof(_p->'jours') IS DISTINCT FROM 'array' OR jsonb_typeof(_p->'assignation_ids') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Étape, personne, jours et lignes obligatoires'; END IF;
  SELECT * INTO e FROM affaire_etapes_logistiques WHERE id=v_etape FOR UPDATE;
  IF e.id IS NULL OR e.affaire_id IS DISTINCT FROM _affaire_id THEN RAISE EXCEPTION 'Étape introuvable sur ce chantier'; END IF;
  IF e.updated_at IS DISTINCT FROM (_p->>'etape_maj')::timestamptz THEN RAISE EXCEPTION 'Étape modifiée depuis l''aperçu : demander un nouvel aperçu'; END IF;
  SELECT array_agg(DISTINCT d::date ORDER BY d::date) INTO v_jours FROM jsonb_array_elements_text(_p->'jours') d;
  IF v_jours IS NULL OR cardinality(v_jours) NOT BETWEEN 1 AND 31 OR cardinality(v_jours)<>jsonb_array_length(_p->'jours') THEN
    RAISE EXCEPTION 'Jours : 1 à 31 dates distinctes'; END IF;
  FOREACH j IN ARRAY v_jours LOOP
    IF j<e.date_debut OR j>COALESCE(e.date_fin,e.date_debut) THEN RAISE EXCEPTION 'Jour % hors de l''étape', j; END IF;
    IF j<v_auj THEN RAISE EXCEPTION 'Jour % déjà passé : aucun retrait dans le passé', j; END IF;
  END LOOP;
  -- Uniquement les lignes de CETTE étape et de CETTE personne, verrouillées.
  SELECT array_agg(s.id ORDER BY s.id) INTO v_ids FROM (
    SELECT a.id FROM assignations a WHERE a.etape_logistique_id=v_etape AND a.employe_id=v_emp AND a.date=ANY(v_jours) ORDER BY a.id FOR UPDATE) s;
  IF v_ids IS NULL THEN RAISE EXCEPTION 'Aucune affectation de cette personne sur cette étape aux jours demandés'; END IF;
  SELECT array_agg(x::uuid ORDER BY x::uuid) INTO v_attendus FROM jsonb_array_elements_text(_p->'assignation_ids') x;
  IF v_ids IS DISTINCT FROM v_attendus THEN RAISE EXCEPTION 'Affectations modifiées depuis l''aperçu : demander un nouvel aperçu'; END IF;
  SELECT string_agg(to_char(a.date,'DD/MM/YYYY')||' : '||CASE
      WHEN NOT a.terrain OR a.historique_terrain THEN 'ligne hors planning terrain'
      WHEN a.source_terrain IS DISTINCT FROM 'manuelle' THEN 'affectation importée, non saisie à la main'
      WHEN a.statut_confirmation::text IN ('confirmee','refusee') OR a.confirmee_le IS NOT NULL OR a.refusee_le IS NOT NULL THEN 'la personne a déjà répondu'
      ELSE 'des heures sont saisies' END, ' ; ' ORDER BY a.date)
    INTO v_refus FROM assignations a WHERE a.id=ANY(v_ids) AND (
      NOT a.terrain OR a.historique_terrain OR a.source_terrain IS DISTINCT FROM 'manuelle'
      OR a.statut_confirmation::text IN ('confirmee','refusee') OR a.confirmee_le IS NOT NULL OR a.refusee_le IS NOT NULL
      OR EXISTS(SELECT 1 FROM heures_saisies h WHERE h.assignation_id=a.id OR (h.employe_id=a.employe_id AND h.affaire_id=a.affaire_id AND h.date=a.date)));
  IF v_refus IS NOT NULL THEN RAISE EXCEPTION 'Retrait refusé, à faire dans l''écran Planning — %', v_refus; END IF;
  SELECT array_agg(a.date ORDER BY a.date) INTO v_retires FROM assignations a WHERE a.id=ANY(v_ids);
  -- Comme le bouton « Retirer » de l'écran Planning : suppression de la ligne.
  DELETE FROM assignations WHERE id=ANY(v_ids); GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('etape_id',v_etape,'employe_id',v_emp,'jours_retires',to_jsonb(v_retires),'assignation_ids',to_jsonb(v_ids),'nb_retires',n);
END $function$;
REVOKE ALL ON FUNCTION public.app_retirer_personne_etape(uuid,jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.app_retirer_personne_etape(uuid,jsonb) TO authenticated;

-- ============================ PARTIE B — NON ADDITIVE ============================

-- B1. mcp_assert_write : deux noms ajoutés (→ logistique.etape.edit) et, pour eux seuls, le contrôle du rôle admin ou logistique.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher','fabrication_piece_modifier') THEN 'section.affaires' WHEN _tool IN ('affecter_personne_etape','retirer_personne_etape') THEN 'logistique.etape.edit' END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; IF _tool IN ('affecter_personne_etape','retirer_personne_etape') AND NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique')) THEN RAISE EXCEPTION 'Rôle admin ou logistique requis pour affecter ou retirer une personne'; END IF; RETURN cap; END $function$;

-- B2. mcp_dispatch_write : deux branches ajoutées. Propriétaire et droits d'exécution conservés.
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','perdu') THEN RAISE EXCEPTION 'Statut gagné réservé à l''application'; END IF; IF _tool='mettre_a_jour_opportunite' AND patch->>'statut_opportunite'='perdu' THEN IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN RAISE EXCEPTION 'Passage en perdu refusé hors conversation : demande explicite de l''utilisateur requise'; END IF; IF length(trim(COALESCE(_p->>'motif',''))) NOT BETWEEN 1 AND 1900 THEN RAISE EXCEPTION 'Motif obligatoire pour clore en perdu (1 à 1900 caractères)'; END IF; IF a.statut_opportunite IN ('perdu','gagne','termine') THEN RAISE EXCEPTION 'Opportunité déjà gagnée, perdue ou clôturée'; END IF; IF EXISTS(SELECT 1 FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL AND (d.statut_redaction='signe' OR (NOT d.redige_dans_staffing AND d.statut='signe'))) THEN RAISE EXCEPTION 'Un devis est signé sur cette opportunité : passage en perdu refusé'; END IF; IF _p->>'prochaine_action' IS NOT NULL OR _p->>'jalon' IS NOT NULL THEN RAISE EXCEPTION 'Pas de prochaine action ni de jalon avec un passage en perdu'; END IF; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',CASE WHEN patch->>'statut_opportunite'='perdu' THEN 'Clôturée perdue via Claude (MCP) – motif : '||trim(_p->>'motif') ELSE _p->>'motif' END,NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p); ELSIF _tool='affecter_personne_etape' THEN result:=app_affecter_personne_etape(_affaire_id,_p); ELSIF _tool='retirer_personne_etape' THEN result:=app_retirer_personne_etape(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$;
