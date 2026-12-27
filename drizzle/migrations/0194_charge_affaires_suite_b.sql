-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude, lot « chargé d'affaires, suite » (version 2.14.0).
-- PARTIE B — NON ADDITIVE : à appliquer APRÈS la partie A. 4 fonctions redéfinies en entier, mot pour mot depuis leur
-- définition lue en base le 27/12/2026 ; uniquement des ajouts, aucune ligne existante modifiée. Propriétaires et droits conservés.
--   mcp_assert_write         : 6 noms d'outils ajoutés avec leur droit.
--   mcp_dispatch_write       : 6 branches ajoutées avant « Outil interdit ».
--   mcp_execute_write_locked : 2 cas ajoutés (note de frais sans affaire ; rappel sans affaire, empreinte relue sous verrou).
--   merge_clients            : les rappels commerciaux suivent la fiche gardée.

DO $garde$
BEGIN
  IF to_regprocedure('public.mcp_charge_affaires_2_prete()') IS NULL THEN
    RAISE EXCEPTION 'Appliquer d''abord la partie A : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.mcp_assert_write(text)'::regprocedure)) IS DISTINCT FROM '64e479dce7896ce66c7992db10bd2a54' THEN
    RAISE EXCEPTION 'mcp_assert_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure)) IS DISTINCT FROM '9d83abf6a3886803a2084493e09f509a' THEN
    RAISE EXCEPTION 'mcp_dispatch_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)'::regprocedure)) IS DISTINCT FROM '57480c09fc554cf418bf3e6b84f3c20e' THEN
    RAISE EXCEPTION 'mcp_execute_write_locked a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.merge_clients(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '437be79e79dc1d95c6319c48dfa1ba3f' THEN
    RAISE EXCEPTION 'merge_clients a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde$;

-- B1. Seuls changements : les six nouveaux noms d'outils et leur droit.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer','devis_finaliser','devis_marquer_envoye') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher','fabrication_piece_modifier','fabrication_pieces_ajouter','documents_affaire_classer') THEN 'section.affaires' WHEN _tool IN ('affecter_personne_etape','retirer_personne_etape') THEN 'logistique.etape.edit' WHEN _tool='client_enregistrer' THEN 'clients.update' WHEN _tool='opportunite_signer' THEN 'action.sign_opportunite' WHEN _tool='bon_de_commande_enregistrer' THEN CASE WHEN user_has_cap('section.affaires') AND user_cap_scope('section.affaires')='all' THEN 'section.affaires' ELSE 'devis.rediger' END WHEN _tool='budget_client_enregistrer' THEN 'devis.rediger' WHEN _tool='opportunite_raison_perte' THEN 'action.edit_opportunite' WHEN _tool='rappel_commercial_enregistrer' THEN 'clients.update' WHEN _tool='facturation_demander' THEN 'devis.rediger' WHEN _tool='stockage_periode_enregistrer' THEN CASE WHEN user_has_cap('section.affaires') AND user_cap_scope('section.affaires')='all' THEN 'section.affaires' ELSE 'devis.rediger' END WHEN _tool='note_de_frais_creer' THEN 'api.mcp.write' END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; IF _tool IN ('affecter_personne_etape','retirer_personne_etape') AND NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique')) THEN RAISE EXCEPTION 'Rôle admin ou logistique requis pour affecter ou retirer une personne'; END IF; RETURN cap; END $function$
;

-- B2. Seuls changements : les six nouvelles branches avant « Outil interdit ».
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','perdu') THEN RAISE EXCEPTION 'Statut gagné réservé à l''application'; END IF; IF _tool='mettre_a_jour_opportunite' AND patch->>'statut_opportunite'='perdu' THEN IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN RAISE EXCEPTION 'Passage en perdu refusé hors conversation : demande explicite de l''utilisateur requise'; END IF; IF length(trim(COALESCE(_p->>'motif',''))) NOT BETWEEN 1 AND 1900 THEN RAISE EXCEPTION 'Motif obligatoire pour clore en perdu (1 à 1900 caractères)'; END IF; IF a.statut_opportunite IN ('perdu','gagne','termine') THEN RAISE EXCEPTION 'Opportunité déjà gagnée, perdue ou clôturée'; END IF; IF EXISTS(SELECT 1 FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL AND (d.statut_redaction='signe' OR (NOT d.redige_dans_staffing AND d.statut='signe'))) THEN RAISE EXCEPTION 'Un devis est signé sur cette opportunité : passage en perdu refusé'; END IF; IF _p->>'prochaine_action' IS NOT NULL OR _p->>'jalon' IS NOT NULL THEN RAISE EXCEPTION 'Pas de prochaine action ni de jalon avec un passage en perdu'; END IF; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',CASE WHEN patch->>'statut_opportunite'='perdu' THEN 'Clôturée perdue via Claude (MCP) – motif : '||trim(_p->>'motif') ELSE _p->>'motif' END,NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p); ELSIF _tool='fabrication_pieces_ajouter' THEN result:=mcp_fabrication_pieces_ajouter(_affaire_id,_p); ELSIF _tool='affecter_personne_etape' THEN result:=app_affecter_personne_etape(_affaire_id,_p); ELSIF _tool='retirer_personne_etape' THEN result:=app_retirer_personne_etape(_affaire_id,_p); ELSIF _tool='client_enregistrer' THEN result:=mcp_client_enregistrer(_affaire_id,_p); ELSIF _tool='documents_affaire_classer' THEN result:=mcp_documents_affaire_classer(_affaire_id,_p); ELSIF _tool='devis_finaliser' THEN result:=mcp_devis_finaliser_confirme(_affaire_id,_p); ELSIF _tool='devis_marquer_envoye' THEN result:=mcp_devis_marquer_envoye_confirme(_affaire_id,_p); ELSIF _tool='opportunite_signer' THEN result:=mcp_opportunite_signer_confirme(_affaire_id,_p); ELSIF _tool='bon_de_commande_enregistrer' THEN result:=mcp_bon_de_commande_confirme(_affaire_id,_p); ELSIF _tool='budget_client_enregistrer' THEN result:=mcp_budget_client_confirme(_affaire_id,_p); ELSIF _tool='opportunite_raison_perte' THEN result:=mcp_opportunite_raison_perte_confirme(_affaire_id,_p); ELSIF _tool='rappel_commercial_enregistrer' THEN result:=mcp_rappel_commercial_confirme(_affaire_id,_p); ELSIF _tool='facturation_demander' THEN result:=mcp_facturation_demander_confirme(_affaire_id,_p); ELSIF _tool='stockage_periode_enregistrer' THEN result:=mcp_stockage_periode_confirme(_affaire_id,_p); ELSIF _tool='note_de_frais_creer' THEN result:=mcp_note_de_frais_confirme(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$
;

-- B3. Seuls changements : les cas note_de_frais_creer et rappel_commercial_enregistrer avant le cas général.
CREATE OR REPLACE FUNCTION public.mcp_execute_write_locked(_confirmation_id uuid, _tool text, _arguments_hash text, _payload jsonb, _diff jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.mcp_write_confirmations; cap text; output jsonb; kh text; a public.affaires; current_snapshot text; existing public.mcp_write_external_keys;
BEGIN BEGIN
cap:=mcp_assert_write(_tool);
IF user_cap_scope(cap) IS DISTINCT FROM 'all' THEN RAISE EXCEPTION 'Périmètre global requis pour les écritures MCP'; END IF;
SELECT * INTO c FROM mcp_write_confirmations WHERE id=_confirmation_id AND user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' FOR UPDATE;
IF NOT FOUND OR c.tool<>_tool OR c.arguments_hash<>_arguments_hash OR c.payload_hash<>encode(extensions.digest(_payload::text,'sha256'),'hex') THEN RAISE EXCEPTION 'Confirmation invalide ou arguments modifiés'; END IF;
IF _tool='creer_opportunite' THEN IF c.affaire_id IS NOT NULL OR c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Cible création incohérente'; END IF;
ELSIF _tool='traiter_demande' THEN
IF c.etape_id IS NOT NULL OR c.snapshot IS NULL OR jsonb_array_length(COALESCE(_payload->'email_ids_resolus','[]'::jsonb))=0 THEN RAISE EXCEPTION 'Cible et état initial obligatoires'; END IF;
IF _payload->>'action'='rattacher' THEN
IF c.affaire_id IS NULL OR c.affaire_id IS DISTINCT FROM NULLIF(_payload->>'opportunite_id','')::uuid THEN RAISE EXCEPTION 'Opportunité cible incohérente'; END IF;
SELECT * INTO a FROM affaires WHERE id=c.affaire_id AND archived_at IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF;
ELSIF c.affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible écart incohérente'; END IF;
current_snapshot:=mcp_demandes_empreinte(ARRAY(SELECT jsonb_array_elements_text(_payload->'email_ids_resolus')::uuid),true);
ELSIF _tool='note_de_frais_creer' THEN
IF c.etape_id IS NOT NULL OR c.affaire_id IS DISTINCT FROM NULLIF(_payload->>'affaire_id','')::uuid THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
c.snapshot:=NULL;
ELSIF _tool='rappel_commercial_enregistrer' THEN
IF c.etape_id IS NOT NULL OR c.snapshot IS NULL OR c.affaire_id IS DISTINCT FROM NULLIF(_payload->>'affaire_id','')::uuid THEN RAISE EXCEPTION 'Cible et état initial obligatoires'; END IF;
IF c.executed_at IS NULL AND c.snapshot IS DISTINCT FROM mcp_rappel_empreinte(_payload,true) THEN RAISE EXCEPTION 'Données changées: demander un nouvel aperçu'; END IF;
c.snapshot:=NULL;
ELSE
IF c.affaire_id IS NULL OR c.snapshot IS NULL THEN RAISE EXCEPTION 'Cible et état initial obligatoires'; END IF;
SELECT * INTO a FROM affaires WHERE id=c.affaire_id AND archived_at IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF;
IF _tool='creer_etape_logistique' AND (_payload->>'affaire_id')::uuid IS DISTINCT FROM c.affaire_id THEN RAISE EXCEPTION 'Chantier de création incohérent'; END IF;
IF _tool IN ('devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN
IF c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Étape inattendue'; END IF;
SELECT updated_at::text INTO current_snapshot FROM devis WHERE id=NULLIF(_payload->>'devis_id','')::uuid AND affaire_id=c.affaire_id AND supprime_le IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Devis et affaire incohérents'; END IF;
ELSIF _tool IN ('modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN
IF c.etape_id IS NULL THEN RAISE EXCEPTION 'Étape obligatoire'; END IF;
SELECT updated_at::text INTO current_snapshot FROM affaire_etapes_logistiques WHERE id=c.etape_id AND affaire_id=c.affaire_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Étape et chantier incohérents'; END IF;
ELSE IF c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Étape inattendue'; END IF; current_snapshot:=a.updated_at::text; END IF;
END IF;
IF c.executed_at IS NOT NULL THEN RETURN c.result || jsonb_build_object('idempotent',true); END IF;
IF c.expires_at<=now() THEN RAISE EXCEPTION 'Confirmation expirée'; END IF;
IF c.snapshot IS NOT NULL AND (CASE WHEN _tool='traiter_demande' THEN c.snapshot IS DISTINCT FROM current_snapshot ELSE c.snapshot::timestamptz IS DISTINCT FROM current_snapshot::timestamptz END) THEN RAISE EXCEPTION 'Données changées: demander un nouvel aperçu'; END IF;
IF _payload->>'cle_externe' IS NOT NULL THEN
kh:=encode(extensions.digest(auth.uid()::text||':'||(auth.jwt()->>'client_id')||':'||(_payload->>'cle_externe'),'sha256'),'hex');
PERFORM pg_advisory_xact_lock(hashtextextended(_tool||kh,0));
SELECT * INTO existing FROM mcp_write_external_keys WHERE tool=_tool AND key_hash=kh;
IF FOUND THEN IF existing.request_hash IS DISTINCT FROM _arguments_hash OR (_tool<>'creer_opportunite' AND existing.affaire_id IS DISTINCT FROM c.affaire_id) THEN RAISE EXCEPTION 'Clé externe déjà utilisée avec un contenu différent'; END IF; output:=existing.result||jsonb_build_object('doublon_cle_externe',true); END IF;
END IF;
IF output IS NULL THEN
  INSERT INTO public.mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),_tool,auth.uid(),auth.jwt()->>'client_id');
  output:=mcp_dispatch_write(_tool,_payload,c.affaire_id,c.etape_id);
  DELETE FROM public.mcp_write_dispatch_context WHERE txid=txid_current();
END IF;
IF kh IS NOT NULL THEN INSERT INTO mcp_write_external_keys(tool,key_hash,affaire_id,etape_id,result,request_hash) VALUES(_tool,kh,(output->>'affaire_id')::uuid,CASE WHEN _tool='creer_etape_logistique' THEN (output->>'id')::uuid END,output,_arguments_hash) ON CONFLICT DO NOTHING; END IF;
UPDATE mcp_write_confirmations SET executed_at=now(),result=output WHERE id=c.id;
INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id,diff,nb_lignes) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'executed',c.id,COALESCE(c.affaire_id,(output->>'affaire_id')::uuid),COALESCE(c.etape_id,CASE WHEN _tool='creer_etape_logistique' THEN (output->>'id')::uuid END),COALESCE(mcp_safe_diff(_diff),'{}'::jsonb)||CASE WHEN _tool='traiter_demande' THEN jsonb_build_object('action',_payload->>'action','email_ids',_payload->'email_ids_resolus') ELSE '{}'::jsonb END,CASE WHEN _tool='traiter_demande' THEN jsonb_array_length(_payload->'email_ids_resolus') ELSE 1 END);
IF _tool LIKE 'devis\_%' THEN INSERT INTO devis_mcp_journal(devis_id,affaire_id,outil,mode,arguments,apercu,resultat,statut,auteur,client_id) VALUES(COALESCE(NULLIF(output->>'devis_id','')::uuid,NULLIF(_payload->>'devis_id','')::uuid),COALESCE(c.affaire_id,(output->>'affaire_id')::uuid),_tool,_payload->>'mode',_payload,COALESCE(_diff,'{}'::jsonb),output,'execute',auth.uid(),auth.jwt()->>'client_id'); END IF;
RETURN output||jsonb_build_object('statut','executed');
EXCEPTION WHEN OTHERS THEN IF _tool LIKE 'devis\_%' THEN INSERT INTO devis_mcp_journal(devis_id,affaire_id,outil,mode,arguments,apercu,resultat,statut,auteur,client_id) VALUES(NULLIF(_payload->>'devis_id','')::uuid,c.affaire_id,_tool,_payload->>'mode',_payload,COALESCE(_diff,'{}'::jsonb),jsonb_build_object('error',SQLERRM),'refuse',auth.uid(),auth.jwt()->>'client_id'); END IF; INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'refused',_confirmation_id,c.affaire_id,c.etape_id); RETURN jsonb_build_object('error',SQLERRM,'statut','refused'); END; END $function$
;

-- B4. Seul changement : la mise à jour des rappels avant la suppression de la fiche source.
CREATE OR REPLACE FUNCTION public.merge_clients(source_id uuid, target_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_affaires int := 0;
  v_emails int := 0;
  v_contacts int := 0;
  v_source_domaines text[];
  v_target_domaines text[];
BEGIN
  -- Permission check: admin only
  IF NOT public.user_has_capability(auth.uid(), 'clients.merge') THEN
    RAISE EXCEPTION 'Permission refusée: capability clients.merge requise';
  END IF;

  IF source_id = target_id THEN
    RAISE EXCEPTION 'source_id et target_id doivent être différents';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = source_id) THEN
    RAISE EXCEPTION 'Client source introuvable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = target_id) THEN
    RAISE EXCEPTION 'Client cible introuvable';
  END IF;

  -- Merge domains arrays (union, dedup)
  SELECT domaines_email INTO v_source_domaines FROM public.clients WHERE id = source_id;
  SELECT domaines_email INTO v_target_domaines FROM public.clients WHERE id = target_id;

  UPDATE public.clients
     SET domaines_email = ARRAY(
           SELECT DISTINCT unnest(COALESCE(v_target_domaines, '{}') || COALESCE(v_source_domaines, '{}'))
         ),
         updated_at = now()
   WHERE id = target_id;

  -- Reassign affaires
  UPDATE public.affaires SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_affaires = ROW_COUNT;

  -- Reassign emails_entrants
  UPDATE public.emails_entrants SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_emails = ROW_COUNT;

  -- Reassign contacts
  UPDATE public.client_contacts SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_contacts = ROW_COUNT;

  -- Les rappels commerciaux suivent la fiche gardée.
  UPDATE public.rappels_commerciaux SET client_id = target_id WHERE client_id = source_id;

  -- Delete source
  DELETE FROM public.clients WHERE id = source_id;

  RETURN jsonb_build_object(
    'success', true,
    'target_id', target_id,
    'source_id', source_id,
    'affaires_transferees', v_affaires,
    'emails_transferes', v_emails,
    'contacts_transferes', v_contacts
  );
END;
$function$
;
