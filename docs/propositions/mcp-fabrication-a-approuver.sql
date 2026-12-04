-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude : outils « fabrication_pieces » (lecture) et « fabrication_plan_rattacher » (écriture confirmée).
-- Aucune table, colonne ni donnée modifiée. Aucune politique modifiée.
--
-- Pourquoi une migration : fabrication_droit refuse aujourd'hui tout jeton du connecteur (client_id présent),
-- et les écritures du connecteur ne passent que par mcp_assert_write / mcp_dispatch_write, qui ne connaissent pas le nouvel outil.
--
-- PARTIE A — ADDITIVE (4 fonctions nouvelles)
--   fabrication_droit_interne       : la règle de droits actuelle, recopiée telle quelle, sans la ligne « client_id IS NULL ». Non appelable par l'API.
--   mcp_fabrication_ouvert          : dit quand un jeton du connecteur peut passer. Non appelable par l'API.
--   mcp_fabrication_apercu_assert   : contrôle de droits de l'aperçu (lecture seule).
--   mcp_fabrication_plan_rattacher  : écriture, uniquement à l'intérieur d'une confirmation.
-- PARTIE B — NON ADDITIVE (3 fonctions redéfinies depuis leur définition lue en base le 04/12/2026)
--   fabrication_droit    : même règle pour le bureau et les écrans ; le connecteur passe en LECTURE avec une connexion active,
--                          et en MODIFICATION seulement pendant la confirmation de fabrication_plan_rattacher.
--   mcp_assert_write     : une ligne ajoutée (fabrication_plan_rattacher → droit section.affaires).
--   mcp_dispatch_write   : une branche ajoutée (fabrication_plan_rattacher).
--
-- POINT À TRANCHER : ouvrir la LECTURE fabrication au connecteur ouvre aussi, pour un jeton du connecteur,
-- la lecture des pièces, documents rattachés, signalements et de l'affichage des chantiers (mêmes droits que la personne au bureau).
-- Les heures (droit « heures ») et l'historique (droit « historique ») restent fermés au connecteur. Aucun coût n'est dans ces tables.

-- ============================== PARTIE A — ADDITIVE ==============================

CREATE FUNCTION public.fabrication_droit_interne(_affaire_id uuid, _action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND u.role='ecran_atelier')
 AND _action IN ('lire','modifier','heures','affichage','historique')
 AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id=_affaire_id)
 AND (
   public.has_role(auth.uid(),'admin'::public.app_role)
   OR (
     NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid()
       AND u.role IN ('ecran_atelier','atelier_metier'))
     AND (_action IN ('affichage','historique') OR NOT public.has_role(auth.uid(),'atelier_chef'::public.app_role))
     AND (
       -- BE : le droit fabrication existant demeure requis.
       (public.has_role(auth.uid(),'bureau_etude'::public.app_role)
         AND public.user_has_cap('section.fabrication'))
       OR EXISTS (SELECT 1 FROM public.affaire_roles r
         JOIN public.employes e ON e.id=r.employe_id
         WHERE r.affaire_id=_affaire_id AND r.role='responsable_projet'
         AND e.profile_id=auth.uid() AND e.actif
         AND public.user_has_cap('section.affaires'))
       OR (_action IN ('lire','heures','historique') AND EXISTS (
         SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id=r.employe_id
         WHERE r.affaire_id=_affaire_id AND r.role='charge_affaires'
           AND e.profile_id=auth.uid() AND e.actif
           AND public.user_has_cap('section.affaires')))
       OR (_action IN ('lire','historique')
         AND public.has_role(auth.uid(),'commercial'::public.app_role)
         AND public.user_has_cap('section.affaires')
         AND (public.user_cap_scope('section.affaires')='all' OR EXISTS (
           SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id=r.employe_id
           WHERE r.affaire_id=_affaire_id AND e.profile_id=auth.uid() AND e.actif)))
       OR (_action IN ('affichage','historique')
         AND public.has_role(auth.uid(),'atelier_chef'::public.app_role)
         AND public.user_has_cap('section.fabrication'))
     )
   )
 );
$function$;
REVOKE ALL ON FUNCTION public.fabrication_droit_interne(uuid,text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.mcp_fabrication_ouvert(_action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NOT NULL
 AND EXISTS (SELECT 1 FROM public.mcp_connections c WHERE c.user_id=auth.uid()
   AND c.client_id=auth.jwt()->>'client_id' AND c.revoked_at IS NULL)
 AND public.user_has_cap('api.mcp') AND public.is_feature_flag_enabled('mcp_v1')
 AND (
   (_action='lire' AND public.user_has_cap('section.affaires'))
   OR (_action='modifier' AND EXISTS (SELECT 1 FROM public.mcp_write_dispatch_context d
     WHERE d.txid=txid_current() AND d.tool='fabrication_plan_rattacher'
       AND d.user_id=auth.uid() AND d.client_id=auth.jwt()->>'client_id'))
 );
$function$;
REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.mcp_fabrication_apercu_assert(_affaire uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 PERFORM public.mcp_assert_write('fabrication_plan_rattacher');
 IF NOT public.fabrication_droit_interne(_affaire,'modifier') THEN
   RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE='42501';
 END IF;
 IF EXISTS (SELECT 1 FROM public.affaires WHERE id=_affaire AND archived_at IS NOT NULL) THEN
   RAISE EXCEPTION 'Chantier archivé : modification impossible';
 END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.mcp_fabrication_apercu_assert(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_fabrication_apercu_assert(uuid) TO authenticated, service_role;

CREATE FUNCTION public.mcp_fabrication_plan_rattacher(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_piece uuid := NULLIF(_p->>'piece_id','')::uuid; v_usage text := COALESCE(NULLIF(_p->>'usage',''),'plan');
  v_depot jsonb; v_doc uuid; v_lien uuid; v_nom text; v_fichier boolean := _p ? 'storage_path'; v_deja boolean := false;
BEGIN
  IF NOT mcp_dispatch_actif() THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
  IF v_usage NOT IN ('plan','3d','photo','document') THEN RAISE EXCEPTION 'Usage refusé (plan, 3d, photo ou document)'; END IF;
  PERFORM fabrication_assert(_affaire_id,'modifier');
  IF v_piece IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fabrication_pieces WHERE id=v_piece AND affaire_id=_affaire_id AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Pièce absente de ce chantier ou supprimée'; END IF;
  IF v_fichier THEN
    v_depot := mcp_document_affaire_ajouter(_affaire_id, _p - 'piece_id' - 'usage' - 'document_id');
    v_doc := (v_depot->>'document_id')::uuid; v_deja := COALESCE((v_depot->>'doublon')::boolean,false);
  ELSE
    v_doc := NULLIF(_p->>'document_id','')::uuid;
    IF v_doc IS NULL OR NOT EXISTS(SELECT 1 FROM affaire_documents WHERE id=v_doc AND affaire_id=_affaire_id AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Document du chantier introuvable'; END IF;
  END IF;
  SELECT filename INTO v_nom FROM affaire_documents WHERE id=v_doc;
  BEGIN
    v_lien := fabrication_document_rattacher(_affaire_id,v_piece,v_doc,v_usage);
  EXCEPTION WHEN OTHERS THEN
    -- Sans fichier déposé, rien à conserver : l'erreur remonte telle quelle.
    IF NOT v_fichier THEN RAISE; END IF;
    RETURN jsonb_build_object('document_id',v_doc,'piece_id',v_piece,'usage',v_usage,'filename',v_nom,'rattache',false,'document_deja_present',v_deja,
      'erreur_rattachement','Fichier conservé dans les documents du chantier ; rattachement à refaire : '||SQLERRM);
  END;
  RETURN jsonb_build_object('document_id',v_doc,'piece_id',v_piece,'usage',v_usage,'filename',v_nom,'rattache',true,'document_deja_present',v_deja,'lien_id',v_lien);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_fabrication_plan_rattacher(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_fabrication_plan_rattacher(uuid,jsonb) TO authenticated, service_role;

-- ============================ PARTIE B — NON ADDITIVE ============================

-- B1. fabrication_droit : la règle est désormais dans fabrication_droit_interne (recopiée ci-dessus, inchangée).
CREATE OR REPLACE FUNCTION public.fabrication_droit(_affaire_id uuid, _action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT (auth.jwt()->>'client_id' IS NULL OR public.mcp_fabrication_ouvert(_action))
 AND public.fabrication_droit_interne(_affaire_id,_action);
$function$;

-- B2. mcp_assert_write : seul ajout = 'fabrication_plan_rattacher' à côté de 'documents_affaire_televerser'.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher') THEN 'section.affaires' END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; RETURN cap; END $function$;

-- B3. mcp_dispatch_write : seul ajout = la branche fabrication_plan_rattacher, avant « ELSE RAISE EXCEPTION 'Outil interdit' ».
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne') THEN RAISE EXCEPTION 'Statut gagné/perdu réservé à l''application'; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'motif',NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$;

-- Contrôle final : propriétaire et droits d'exécution inchangés.
DO $controle$ BEGIN
  IF (SELECT proowner::regrole::text FROM pg_proc WHERE oid='public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure) <> 'mcp_business_rls' THEN
    RAISE EXCEPTION 'mcp_dispatch_write : propriétaire modifié'; END IF;
  IF has_function_privilege('authenticated','public.mcp_dispatch_write(text,jsonb,uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.mcp_fabrication_plan_rattacher(uuid,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.fabrication_droit_interne(uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.mcp_fabrication_ouvert(text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.fabrication_droit(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Droits d''exécution inattendus'; END IF;
END $controle$;
