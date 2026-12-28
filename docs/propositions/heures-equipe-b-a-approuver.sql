-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE
-- Lot 2.18 « heures de l'équipe ». PARTIE B : ce qui change dans l'existant. À appliquer APRÈS la partie A.
--
-- CE QUI CHANGE, EN CLAIR
--   1. Les heures de tout le monde ne sont plus ouvertes aux comptes « chef de chantier » : chacun ne voit que ses heures,
--      et celles des personnes ou des chantiers dont il est le chef. Administrateurs : tout, comme avant.
--   2. La RH voit et peut valider les heures de tout le monde (avant : rien).
--   3. Un collègue affecté à un chantier ne lit plus les heures des autres sur ce chantier.
--   4. Plus personne n'efface une ligne, sauf un administrateur, ou la personne pour son propre brouillon.
--   5. Un envoi ou une validation ne prévient plus dix-huit personnes ; une correction demandée prévient toujours l'intéressé.
--   6. Le connecteur Claude (application Ville Set Up) peut enregistrer des heures, toujours avec aperçu puis accord, avec les mêmes règles.
--      Il ne peut rien écrire directement dans la table des heures.
-- Remplace la partie B du lot 2.16, jamais appliquée : ne plus l'appliquer.
--
-- 5 fonctions redéfinies mot pour mot depuis leur définition lue en base le 28/12/2026, avec les seuls ajouts indiqués. Aucune donnée modifiée.

DO $garde$
DECLARE r record;
BEGIN
  IF to_regprocedure('public.heures_module_version()') IS NULL THEN RAISE EXCEPTION 'Appliquer d''abord la partie A : migration arrêtée'; END IF;
  FOR r IN SELECT * FROM (VALUES ('public.mcp_assert_write(text)','5dc222d1f02f60ca2ad7a723dd437596'), ('public.mcp_dispatch_write(text,jsonb,uuid,uuid)','71a7656b72756cf0e31fe92aa9cfb21d'),
      ('public.mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)','4919ad7b4d3bbf678f5ba60f3a9f7149'), ('public.notify_heures_change()','414a1533bb3fdcae86a7cbfd89e0eedf'), ('public.log_heures_saisies_transition()','f7ef3e194504c6d8148c351d11b91a39')) t(f, h) LOOP
    IF md5(pg_get_functiondef(r.f::regprocedure)) IS DISTINCT FROM r.h THEN RAISE EXCEPTION '% a changé depuis la lecture de référence : migration arrêtée', r.f; END IF;
  END LOOP;
END $garde$;

-- B1. Qui lit et écrit la table des heures.
DROP POLICY heures_saisies_self_select ON public.heures_saisies;
CREATE POLICY heures_saisies_lire ON public.heures_saisies FOR SELECT TO authenticated USING (
  (SELECT public.heures_voit_tout()) OR employe_id IN (SELECT e.id FROM public.employes e WHERE e.profile_id = (SELECT auth.uid()))
  OR public.heures_peut_lire(employe_id, date, affaire_id, lieu, etape_chantier));

DROP POLICY heures_saisies_self_insert ON public.heures_saisies;
CREATE POLICY heures_saisies_ajouter ON public.heures_saisies FOR INSERT TO authenticated WITH CHECK (
  public.can_saisie_on_affaire(affaire_id, date) AND (
    (statut <> 'valide'::public.heures_statut AND employe_id IN (SELECT e.id FROM public.employes e WHERE e.profile_id = (SELECT auth.uid())))
    OR public.heures_peut_valider(employe_id, date, affaire_id, lieu, etape_chantier)));

DROP POLICY heures_saisies_self_update ON public.heures_saisies;
CREATE POLICY heures_saisies_modifier ON public.heures_saisies FOR UPDATE TO authenticated USING (
  (devis_id IS NULL OR NOT public.is_devis_termine(devis_id) OR public.is_admin()) AND (
    (statut <> 'valide'::public.heures_statut AND employe_id IN (SELECT e.id FROM public.employes e WHERE e.profile_id = (SELECT auth.uid())))
    OR public.heures_peut_valider(employe_id, date, affaire_id, lieu, etape_chantier)))
  WITH CHECK (
  (devis_id IS NULL OR NOT public.is_devis_termine(devis_id) OR public.is_admin()) AND (
    (statut <> 'valide'::public.heures_statut AND employe_id IN (SELECT e.id FROM public.employes e WHERE e.profile_id = (SELECT auth.uid())))
    OR public.heures_peut_valider(employe_id, date, affaire_id, lieu, etape_chantier)));

DROP POLICY heures_saisies_admin_chef_delete ON public.heures_saisies;
CREATE POLICY heures_saisies_admin_effacer ON public.heures_saisies FOR DELETE TO authenticated USING (public.is_admin());

CREATE POLICY mcp_oauth_block_insert ON public.heures_saisies AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((SELECT auth.jwt()) ->> 'client_id') IS NULL);
CREATE POLICY mcp_oauth_block_update ON public.heures_saisies AS RESTRICTIVE FOR UPDATE TO authenticated USING (((SELECT auth.jwt()) ->> 'client_id') IS NULL);
CREATE POLICY mcp_oauth_block_delete ON public.heures_saisies AS RESTRICTIVE FOR DELETE TO authenticated USING (((SELECT auth.jwt()) ->> 'client_id') IS NULL);

-- B2. L'historique suit les mêmes règles : visible si la ligne l'est.
DROP POLICY hsh_select_self_or_chef ON public.heures_saisies_historique;
CREATE POLICY hsh_lire ON public.heures_saisies_historique FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.heures_saisies h WHERE h.id = heure_saisie_id));
DROP POLICY heures_validations_select_admin_chef_self ON public.heures_validations;
CREATE POLICY heures_validations_lire ON public.heures_validations FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.heures_saisies h WHERE h.id = heure_saisie_id));

-- B3. Ajout : une ligne, pour ne plus prévenir à chaque envoi ou validation du nouveau module.
CREATE OR REPLACE FUNCTION public.notify_heures_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _profile_id UUID;
  _employe RECORD;
  _affaire RECORD;
  _date_fr TEXT;
  _chef RECORD;
BEGIN
  SELECT prenom, nom, profile_id INTO _employe FROM public.employes WHERE id = NEW.employe_id;
  SELECT numero, nom INTO _affaire FROM public.affaires WHERE id = NEW.affaire_id;
  _date_fr := to_char(NEW.date, 'DD/MM/YYYY');

  -- Module « heures de l'équipe » : rien pour un envoi ou une validation (pastille du menu, statut sous les yeux) ; une correction demandée prévient toujours.
  IF current_setting('app.heures_groupees', true) = 'oui' AND NEW.statut <> 'rejete' THEN RETURN NEW; END IF;

  -- Passage à 'soumis' : notifier tous les chefs/admins
  IF (TG_OP = 'INSERT' AND NEW.statut = 'soumis')
     OR (TG_OP = 'UPDATE' AND OLD.statut <> 'soumis' AND NEW.statut = 'soumis') THEN
    FOR _chef IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      WHERE ur.role IN ('admin', 'chef_chantier')
    LOOP
      PERFORM public.create_notification(
        _chef.user_id,
        'heures_soumises'::public.notification_type,
        'Heures à valider',
        format('%s %s a soumis ses heures du %s sur %s.', _employe.prenom, _employe.nom, _date_fr, COALESCE(_affaire.numero, '?')),
        '/validation-heures',
        jsonb_build_object('heures_id', NEW.id, 'employe_id', NEW.employe_id, 'date', NEW.date)
      );
    END LOOP;
  END IF;

  -- Passage à 'valide' ou 'rejete' : notifier l'employé
  IF TG_OP = 'UPDATE' AND OLD.statut IS DISTINCT FROM NEW.statut THEN
    IF NEW.statut = 'valide' THEN
      PERFORM public.create_notification(
        _employe.profile_id,
        'heures_validees'::public.notification_type,
        'Heures validées',
        format('Vos heures du %s sur %s ont été validées.', _date_fr, COALESCE(_affaire.numero, '?')),
        '/mobile/heures',
        jsonb_build_object('heures_id', NEW.id, 'date', NEW.date)
      );
    ELSIF NEW.statut = 'rejete' THEN
      PERFORM public.create_notification(
        _employe.profile_id,
        'heures_rejetees'::public.notification_type,
        'Heures rejetées',
        format('Vos heures du %s sur %s ont été rejetées. Merci de les corriger.', _date_fr, COALESCE(_affaire.numero, '?')),
        '/mobile/heures',
        jsonb_build_object('heures_id', NEW.id, 'date', NEW.date)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- B4. Ajout : une saisie au téléphone est notée comme faite par la personne, pas par un chef.
CREATE OR REPLACE FUNCTION public.log_heures_saisies_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _commentaire TEXT;
  _action TEXT;
  _emp_profile uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT profile_id INTO _emp_profile FROM public.employes WHERE id = NEW.employe_id;
    _action := CASE
      WHEN NEW.source = 'telephone' THEN 'creation_self'
      WHEN _emp_profile IS NOT NULL AND _emp_profile = auth.uid() THEN 'creation_self'
      ELSE 'creation_chef'
    END;
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), NULL, NEW.statut, NEW.commentaire, _action, NEW.employe_id);
    RETURN NEW;
  END IF;

  -- UPDATE : log si statut change OU si edition de contenu (heures, horaires, commentaire)
  IF OLD.statut IS DISTINCT FROM NEW.statut THEN
    _commentaire := CASE
      WHEN NEW.statut = 'rejete' THEN NEW.motif_rejet
      WHEN NEW.statut = 'valide' THEN 'Validé'
      WHEN NEW.statut = 'soumis' THEN 'Soumis pour validation'
      WHEN NEW.statut = 'brouillon' AND OLD.statut = 'rejete' THEN 'Acquittement du rejet'
      WHEN NEW.statut = 'brouillon' THEN 'Retour en brouillon'
      ELSE NULL
    END;
    _action := CASE NEW.statut::text
      WHEN 'soumis' THEN 'soumission'
      WHEN 'valide' THEN 'validation'
      WHEN 'rejete' THEN 'rejet'
      WHEN 'brouillon' THEN CASE WHEN OLD.statut::text = 'rejete' THEN 'acquittement' ELSE 'retour_brouillon' END
      ELSE 'changement_statut'
    END;
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), OLD.statut, NEW.statut, _commentaire, _action, NEW.employe_id);
  ELSIF OLD.heures_reelles IS DISTINCT FROM NEW.heures_reelles
        OR OLD.heure_debut IS DISTINCT FROM NEW.heure_debut
        OR OLD.heure_fin IS DISTINCT FROM NEW.heure_fin
        OR OLD.duree_pause_minutes IS DISTINCT FROM NEW.duree_pause_minutes
        OR OLD.commentaire IS DISTINCT FROM NEW.commentaire THEN
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), OLD.statut, NEW.statut,
       format('Édition : %sh → %sh', COALESCE(OLD.heures_reelles, 0), COALESCE(NEW.heures_reelles, 0)),
       'edition', NEW.employe_id);
  END IF;

  RETURN NEW;
END;
$function$;

-- B5. Ajout : les deux outils d'heures et leur droit.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer','devis_finaliser','devis_marquer_envoye') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher','fabrication_piece_modifier','fabrication_pieces_ajouter','documents_affaire_classer') THEN 'section.affaires' WHEN _tool IN ('affecter_personne_etape','retirer_personne_etape') THEN 'logistique.etape.edit' WHEN _tool='client_enregistrer' THEN 'clients.update' WHEN _tool='opportunite_signer' THEN 'action.sign_opportunite' WHEN _tool='bon_de_commande_enregistrer' THEN CASE WHEN user_has_cap('section.affaires') AND user_cap_scope('section.affaires')='all' THEN 'section.affaires' ELSE 'devis.rediger' END WHEN _tool='budget_client_enregistrer' THEN 'devis.rediger' WHEN _tool='opportunite_raison_perte' THEN 'action.edit_opportunite' WHEN _tool='rappel_commercial_enregistrer' THEN 'clients.update' WHEN _tool='facturation_demander' THEN 'devis.rediger' WHEN _tool='stockage_periode_enregistrer' THEN CASE WHEN user_has_cap('section.affaires') AND user_cap_scope('section.affaires')='all' THEN 'section.affaires' ELSE 'devis.rediger' END WHEN _tool='note_de_frais_creer' THEN 'api.mcp.write' WHEN _tool IN ('fabrication_metiers_terminer','fabrication_metier_rouvrir','fabrication_signalement_traiter') THEN 'section.affaires' WHEN _tool IN ('sous_traitant_enregistrer','chantier_suivi_enregistrer','travail_ia_deposer','travail_ia_decider') THEN 'api.mcp.write' WHEN _tool IN ('heures_equipe_enregistrer','heures_moi_envoyer') THEN 'api.mcp.write' END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; IF _tool IN ('affecter_personne_etape','retirer_personne_etape') AND NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique')) THEN RAISE EXCEPTION 'Rôle admin ou logistique requis pour affecter ou retirer une personne'; END IF; IF _tool='sous_traitant_enregistrer' AND NOT is_chef_or_admin() THEN RAISE EXCEPTION 'Rôle chef d''équipe ou admin requis pour le carnet des sous-traitants'; END IF; RETURN cap; END $function$;

-- B6. Ajout : les deux branches d'heures.
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','perdu') THEN RAISE EXCEPTION 'Statut gagné réservé à l''application'; END IF; IF _tool='mettre_a_jour_opportunite' AND patch->>'statut_opportunite'='perdu' THEN IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN RAISE EXCEPTION 'Passage en perdu refusé hors conversation : demande explicite de l''utilisateur requise'; END IF; IF length(trim(COALESCE(_p->>'motif',''))) NOT BETWEEN 1 AND 1900 THEN RAISE EXCEPTION 'Motif obligatoire pour clore en perdu (1 à 1900 caractères)'; END IF; IF a.statut_opportunite IN ('perdu','gagne','termine') THEN RAISE EXCEPTION 'Opportunité déjà gagnée, perdue ou clôturée'; END IF; IF EXISTS(SELECT 1 FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL AND (d.statut_redaction='signe' OR (NOT d.redige_dans_staffing AND d.statut='signe'))) THEN RAISE EXCEPTION 'Un devis est signé sur cette opportunité : passage en perdu refusé'; END IF; IF _p->>'prochaine_action' IS NOT NULL OR _p->>'jalon' IS NOT NULL THEN RAISE EXCEPTION 'Pas de prochaine action ni de jalon avec un passage en perdu'; END IF; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',CASE WHEN patch->>'statut_opportunite'='perdu' THEN 'Clôturée perdue via Claude (MCP) – motif : '||trim(_p->>'motif') ELSE _p->>'motif' END,NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p); ELSIF _tool='fabrication_pieces_ajouter' THEN result:=mcp_fabrication_pieces_ajouter(_affaire_id,_p); ELSIF _tool='affecter_personne_etape' THEN result:=app_affecter_personne_etape(_affaire_id,_p); ELSIF _tool='retirer_personne_etape' THEN result:=app_retirer_personne_etape(_affaire_id,_p); ELSIF _tool='client_enregistrer' THEN result:=mcp_client_enregistrer(_affaire_id,_p); ELSIF _tool='documents_affaire_classer' THEN result:=mcp_documents_affaire_classer(_affaire_id,_p); ELSIF _tool='devis_finaliser' THEN result:=mcp_devis_finaliser_confirme(_affaire_id,_p); ELSIF _tool='devis_marquer_envoye' THEN result:=mcp_devis_marquer_envoye_confirme(_affaire_id,_p); ELSIF _tool='opportunite_signer' THEN result:=mcp_opportunite_signer_confirme(_affaire_id,_p); ELSIF _tool='bon_de_commande_enregistrer' THEN result:=mcp_bon_de_commande_confirme(_affaire_id,_p); ELSIF _tool='budget_client_enregistrer' THEN result:=mcp_budget_client_confirme(_affaire_id,_p); ELSIF _tool='opportunite_raison_perte' THEN result:=mcp_opportunite_raison_perte_confirme(_affaire_id,_p); ELSIF _tool='rappel_commercial_enregistrer' THEN result:=mcp_rappel_commercial_confirme(_affaire_id,_p); ELSIF _tool='facturation_demander' THEN result:=mcp_facturation_demander_confirme(_affaire_id,_p); ELSIF _tool='stockage_periode_enregistrer' THEN result:=mcp_stockage_periode_confirme(_affaire_id,_p); ELSIF _tool='note_de_frais_creer' THEN result:=mcp_note_de_frais_confirme(_affaire_id,_p); ELSIF _tool='fabrication_metiers_terminer' THEN result:=mcp_fabrication_metiers_terminer_confirme(_affaire_id,_p); ELSIF _tool='fabrication_metier_rouvrir' THEN result:=mcp_fabrication_metier_rouvrir_confirme(_affaire_id,_p); ELSIF _tool='fabrication_signalement_traiter' THEN result:=mcp_fabrication_signalement_traiter_confirme(_affaire_id,_p); ELSIF _tool='sous_traitant_enregistrer' THEN result:=mcp_sous_traitant_confirme(_affaire_id,_p); ELSIF _tool='chantier_suivi_enregistrer' THEN result:=mcp_chantier_suivi_confirme(_affaire_id,_p); ELSIF _tool='travail_ia_deposer' THEN result:=mcp_travail_ia_deposer_confirme(_affaire_id,_p); ELSIF _tool='travail_ia_decider' THEN result:=mcp_travail_ia_decider_confirme(_affaire_id,_p); ELSIF _tool='heures_equipe_enregistrer' THEN result:=mcp_heures_equipe_confirme(_affaire_id,_p); ELSIF _tool='heures_moi_envoyer' THEN result:=mcp_heures_moi_confirme(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$;

-- B7. Ajout : ces deux outils n'ont pas d'affaire unique.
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
ELSIF _tool IN ('sous_traitant_enregistrer','chantier_suivi_enregistrer','travail_ia_deposer','travail_ia_decider','heures_equipe_enregistrer','heures_moi_envoyer') THEN
IF c.etape_id IS NOT NULL OR c.affaire_id IS DISTINCT FROM NULLIF(_payload->>'affaire_id','')::uuid THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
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
EXCEPTION WHEN OTHERS THEN IF _tool LIKE 'devis\_%' THEN INSERT INTO devis_mcp_journal(devis_id,affaire_id,outil,mode,arguments,apercu,resultat,statut,auteur,client_id) VALUES(NULLIF(_payload->>'devis_id','')::uuid,c.affaire_id,_tool,_payload->>'mode',_payload,COALESCE(_diff,'{}'::jsonb),jsonb_build_object('error',SQLERRM),'refuse',auth.uid(),auth.jwt()->>'client_id'); END IF; INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'refused',_confirmation_id,c.affaire_id,c.etape_id); RETURN jsonb_build_object('error',SQLERRM,'statut','refused'); END; END $function$;

-- B8. Le module est en service.
CREATE OR REPLACE FUNCTION public.heures_module_version() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$ SELECT 2 $f$;
