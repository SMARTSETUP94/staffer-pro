-- Définitions lues en base le 27/12/2026 (après la migration 0194), recopiées pour le banc jetable du lot « chef de projet ».
CREATE OR REPLACE FUNCTION public.fabrication_droit_interne(_affaire_id uuid, _action text)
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
CREATE OR REPLACE FUNCTION public.fabrication_droit(_affaire_id uuid, _action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT (auth.jwt()->>'client_id' IS NULL OR public.mcp_fabrication_ouvert(_action))
 AND public.fabrication_droit_interne(_affaire_id,_action);
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_assert(_affaire_id uuid, _action text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN
   RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501';
 END IF;
 IF NOT public.fabrication_droit(_affaire_id,_action) THEN
   RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE='42501';
 END IF;
 IF _action IN ('modifier','affichage') AND EXISTS (
   SELECT 1 FROM public.affaires WHERE id=_affaire_id AND archived_at IS NOT NULL
 ) THEN RAISE EXCEPTION 'Chantier archivé : modification impossible'; END IF;
END;
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_acteur_interne()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce((SELECT nullif(btrim(e.prenom||' '||e.nom),'') FROM public.employes e
     WHERE e.profile_id=auth.uid() AND e.actif ORDER BY e.created_at,e.id LIMIT 1),
   (SELECT nullif(p.full_name,'') FROM public.profiles p WHERE p.id=auth.uid()),'Utilisateur');
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_journaliser_interne(_affaire uuid, _piece uuid, _metier integer, _evenement text, _motif text DEFAULT NULL::text, _operation uuid DEFAULT NULL::uuid, _cible uuid DEFAULT NULL::uuid, _document uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_id uuid; p public.fabrication_pieces;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501'; END IF;
 IF _piece IS NOT NULL THEN SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece; END IF;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,
   motif,code_piece,nom_piece,reference_operation,cible_evenement_id,reference_document)
 VALUES(_affaire,_piece,_metier,_evenement,auth.uid(),public.fabrication_acteur_interne(),
   _motif,p.code,p.nom,_operation,_cible,_document) RETURNING id INTO v_id;
 RETURN v_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_terminer(_piece uuid, _metier integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; v uuid; lib text;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR p.est_groupe THEN RAISE EXCEPTION 'Validez une pièce active, pas un groupe'; END IF;
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND metier_id=_metier AND actif FOR UPDATE;
 IF m.piece_id IS NULL THEN RAISE EXCEPTION 'Métier non concerné'; END IF;
 IF m.statut='termine' THEN RETURN jsonb_build_object('deja_termine',true,'par',m.termine_par_libelle,'quand',m.termine_le,'validation_id',m.validation_id); END IF;
 v:=gen_random_uuid(); lib:=public.fabrication_acteur_interne();
 UPDATE public.fabrication_piece_metiers SET statut='termine',validation_id=v,termine_le=clock_timestamp(),
   termine_par=auth.uid(),termine_par_libelle=lib WHERE piece_id=p.id AND metier_id=_metier;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,_metier,'termine',NULL,v);
 RETURN jsonb_build_object('deja_termine',false,'par',lib,'validation_id',v,'annuler_secondes',6);
END;
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_rouvrir(_piece uuid, _metier integer, _validation uuid, _motif text, _annuler boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; cible uuid;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND metier_id=_metier FOR UPDATE;
 IF m.piece_id IS NULL OR m.statut<>'termine' OR m.validation_id IS DISTINCT FROM _validation THEN
   RAISE EXCEPTION 'Validation déjà changée : rechargez'; END IF;
 IF _annuler THEN
   IF m.termine_par<>auth.uid() OR clock_timestamp()>m.termine_le+interval '6 seconds' THEN
     RAISE EXCEPTION 'Annulation réservée à l''auteur dans les 6 secondes'; END IF;
 ELSE
   IF length(btrim(coalesce(_motif,''))) NOT BETWEEN 3 AND 3000 THEN RAISE EXCEPTION 'Motif de réouverture requis'; END IF;
 END IF;
 SELECT id INTO cible FROM public.fabrication_journal WHERE reference_operation=_validation AND evenement='termine' ORDER BY survenu_le DESC LIMIT 1;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,_metier,CASE WHEN _annuler THEN 'annule' ELSE 'rouvert' END,_motif,_validation,cible);
 UPDATE public.fabrication_piece_metiers SET statut='a_faire',validation_id=NULL,termine_le=NULL,
   termine_par=NULL,termine_par_libelle=NULL WHERE piece_id=p.id AND metier_id=_metier;
END;
$function$;
CREATE OR REPLACE FUNCTION public.fabrication_signalement_traiter(_signalement uuid, _reponse text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s public.fabrication_signalements;
BEGIN
 SELECT * INTO s FROM public.fabrication_signalements WHERE id=_signalement;
 PERFORM public.fabrication_assert(s.affaire_id,'modifier');
 SELECT * INTO s FROM public.fabrication_signalements WHERE id=_signalement FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION 'Signalement introuvable'; END IF;
 IF s.traite_le IS NOT NULL THEN RETURN; END IF;
 UPDATE public.fabrication_signalements SET traite_le=clock_timestamp(),traite_par=auth.uid(),reponse=_reponse WHERE id=s.id;
 PERFORM public.fabrication_journaliser_interne(s.affaire_id,s.piece_id,NULL,'traite',_reponse,s.id);
END;
$function$;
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
     WHERE d.txid=txid_current() AND d.tool IN ('fabrication_plan_rattacher','fabrication_piece_modifier','fabrication_pieces_ajouter')
       AND d.user_id=auth.uid() AND d.client_id=auth.jwt()->>'client_id'))
 );
$function$;
CREATE OR REPLACE FUNCTION public.mcp_fabrication_apercu_assert(_affaire uuid)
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
