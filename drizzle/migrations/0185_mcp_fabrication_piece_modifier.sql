-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude : outil « fabrication_piece_modifier » (écriture confirmée : quantité, dimensions, finition, emplacement,
-- note atelier d'une pièce, et ses métiers si la liste est fournie).
-- Aucune table, colonne ni donnée modifiée. Aucune politique modifiée. Aucun droit du bureau ni des écrans modifié.
--
-- Pourquoi une migration : les écritures du connecteur ne passent que par mcp_assert_write / mcp_dispatch_write, qui ne
-- connaissent pas le nouvel outil, et fabrication_droit n'ouvre la MODIFICATION à un jeton du connecteur que pendant la
-- confirmation de fabrication_plan_rattacher.
--
-- PARTIE A — ADDITIVE (1 fonction nouvelle)
--   mcp_fabrication_piece_modifier : écriture, uniquement à l'intérieur d'une confirmation. Elle appelle les deux fonctions
--     du bureau, inchangées : fabrication_piece_enregistrer (avec la version de la pièce relevée à l'aperçu) puis,
--     seulement si une liste de métiers est fournie, fabrication_metiers_enregistrer.
-- PARTIE B — NON ADDITIVE (3 fonctions redéfinies en entier depuis leur définition lue en base le 04/12/2026 au soir)
--   mcp_fabrication_ouvert : la modification est ouverte au connecteur pendant la confirmation de
--                            fabrication_plan_rattacher OU de fabrication_piece_modifier (un nom d'outil ajouté).
--   mcp_assert_write       : un nom ajouté (fabrication_piece_modifier → droit section.affaires, comme fabrication_plan_rattacher).
--   mcp_dispatch_write     : une branche ajoutée (fabrication_piece_modifier).
--
-- Ce qui reste fermé au connecteur : création, suppression, renommage, code / repère, lien 3D, groupes et repères,
-- heures, validation ou réouverture d'un métier, affichage du chantier, historique.

-- ============================== PARTIE A — ADDITIVE ==============================

CREATE FUNCTION public.mcp_fabrication_piece_modifier(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_piece uuid := NULLIF(_p->>'piece_id','')::uuid; v_version integer := NULLIF(_p->>'version_liste','')::integer;
  v_val jsonb := _p->'valeurs'; v_metiers integer[]; k text; p fabrication_pieces;
BEGIN
  IF NOT mcp_dispatch_actif() THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
  PERFORM fabrication_assert(_affaire_id,'modifier');
  FOR k IN SELECT jsonb_object_keys(_p) LOOP
    IF k NOT IN ('piece_id','version_liste','valeurs','metiers') THEN RAISE EXCEPTION 'Argument refusé : %',k; END IF;
  END LOOP;
  IF v_piece IS NULL OR v_version IS NULL THEN RAISE EXCEPTION 'Pièce et version obligatoires'; END IF;
  IF v_val IS NULL OR jsonb_typeof(v_val)<>'object' OR v_val='{}'::jsonb THEN RAISE EXCEPTION 'Au moins un champ à modifier'; END IF;
  FOR k IN SELECT jsonb_object_keys(v_val) LOOP
    IF k NOT IN ('quantite','dimensions','finition','emplacement','note_atelier') THEN
      RAISE EXCEPTION 'Champ non modifiable par le connecteur : %',k; END IF;
  END LOOP;
  IF v_val ? 'quantite' AND (jsonb_typeof(v_val->'quantite')<>'number' OR (v_val->>'quantite')::numeric<=0) THEN
    RAISE EXCEPTION 'Quantité : nombre strictement positif attendu'; END IF;
  IF _p ? 'metiers' THEN
    IF jsonb_typeof(_p->'metiers')<>'array' THEN RAISE EXCEPTION 'Métiers : liste attendue'; END IF;
    v_metiers := ARRAY(SELECT x::integer FROM jsonb_array_elements_text(_p->'metiers') x);
  END IF;
  -- Même verrou de chantier que le bureau : la version lue ici ne peut plus changer avant l'enregistrement.
  -- Lecture simple (sous les droits de lecture de l'appelant) ; le verrou de ligne est pris par la fonction du bureau.
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire_id::text,0));
  SELECT * INTO p FROM fabrication_pieces WHERE id=v_piece AND affaire_id=_affaire_id AND supprime_le IS NULL;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce absente de ce chantier ou supprimée'; END IF;
  IF p.version_liste IS DISTINCT FROM v_version THEN RAISE EXCEPTION 'Pièce modifiée depuis l''aperçu : demander un nouvel aperçu'; END IF;
  -- Fonctions du bureau, inchangées : mêmes règles (quantité liée au devis ou aux repères, métier déjà terminé, groupe), même journal, même signal aux tablettes.
  PERFORM fabrication_piece_enregistrer(_affaire_id, v_piece, v_version, v_val);
  IF _p ? 'metiers' THEN PERFORM fabrication_metiers_enregistrer(v_piece, v_metiers); END IF;
  SELECT * INTO p FROM fabrication_pieces WHERE id=v_piece;
  RETURN jsonb_build_object('piece_id',p.id,'code',p.code,'nom',p.nom,'version_liste',p.version_liste,
    'champs_modifies',(SELECT jsonb_agg(c ORDER BY c) FROM jsonb_object_keys(v_val) c),
    'metiers',CASE WHEN _p ? 'metiers' THEN (SELECT coalesce(jsonb_agg(m.metier_id ORDER BY m.ordre,m.metier_id),'[]'::jsonb)
      FROM fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.actif) END);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_fabrication_piece_modifier(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_fabrication_piece_modifier(uuid,jsonb) TO authenticated, service_role;

-- ============================ PARTIE B — NON ADDITIVE ============================

-- B1. mcp_fabrication_ouvert : seul changement = d.tool IN ('fabrication_plan_rattacher','fabrication_piece_modifier').
CREATE OR REPLACE FUNCTION public.mcp_fabrication_ouvert(_action text)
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
     WHERE d.txid=txid_current() AND d.tool IN ('fabrication_plan_rattacher','fabrication_piece_modifier')
       AND d.user_id=auth.uid() AND d.client_id=auth.jwt()->>'client_id'))
 );
$function$;

-- B2. mcp_assert_write : seul ajout = 'fabrication_piece_modifier' à côté de 'fabrication_plan_rattacher'.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher','fabrication_piece_modifier') THEN 'section.affaires' END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; RETURN cap; END $function$;

-- B3. mcp_dispatch_write : seule branche ajoutée = fabrication_piece_modifier. Propriétaire et droits d'exécution conservés.
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','perdu') THEN RAISE EXCEPTION 'Statut gagné réservé à l''application'; END IF; IF _tool='mettre_a_jour_opportunite' AND patch->>'statut_opportunite'='perdu' THEN IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN RAISE EXCEPTION 'Passage en perdu refusé hors conversation : demande explicite de l''utilisateur requise'; END IF; IF length(trim(COALESCE(_p->>'motif',''))) NOT BETWEEN 1 AND 1900 THEN RAISE EXCEPTION 'Motif obligatoire pour clore en perdu (1 à 1900 caractères)'; END IF; IF a.statut_opportunite IN ('perdu','gagne','termine') THEN RAISE EXCEPTION 'Opportunité déjà gagnée, perdue ou clôturée'; END IF; IF EXISTS(SELECT 1 FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL AND (d.statut_redaction='signe' OR (NOT d.redige_dans_staffing AND d.statut='signe'))) THEN RAISE EXCEPTION 'Un devis est signé sur cette opportunité : passage en perdu refusé'; END IF; IF _p->>'prochaine_action' IS NOT NULL OR _p->>'jalon' IS NOT NULL THEN RAISE EXCEPTION 'Pas de prochaine action ni de jalon avec un passage en perdu'; END IF; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',CASE WHEN patch->>'statut_opportunite'='perdu' THEN 'Clôturée perdue via Claude (MCP) – motif : '||trim(_p->>'motif') ELSE _p->>'motif' END,NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$;
