-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE
-- Lot 2.21 « Comptabilité ». PARTIE B : ce qui change dans l'existant. À appliquer APRÈS les migrations du lot (rôle, comptabilité, connecteur).
-- Elle remplace aussi la partie B de « Mon atelier » (atelier-b-a-approuver.sql) : une seule décision pour les deux.
--
-- CE QUI CHANGE, EN CLAIR
--   1. La comptable peut valider, refuser et marquer remboursées les notes de frais des autres. Jamais les siennes. Aujourd'hui, seule la direction le peut.
--   2. Le connecteur Claude (application Ville Set Up) peut enregistrer les gestes de la comptabilité et ceux de l'atelier.
--      Toujours avec un aperçu, puis l'accord de la personne, et avec les mêmes droits que l'écran. Jamais en autonomie.
--      Valider ou faire des paiements, valider des notes de frais, donner un numéro de facture et changer un réglage restent réservés à l'écran.
--   3. Le journal des appels à l'IA accepte les usages de plus (étapes, atelier, comptabilité) : leur coût y sera visible.
--
-- Quatre fonctions reçoivent un ajout, au mot près, dans leur définition du moment. Si le texte attendu n'y est pas, tout s'arrête. Aucune donnée modifiée.
DO $ajouts$
DECLARE d text; n text; o text; r record; m record;
BEGIN
  IF to_regprocedure('public.mcp_compta_confirme(uuid,jsonb)') IS NULL OR to_regprocedure('public.mcp_atelier_confirme(uuid,jsonb)') IS NULL THEN RAISE EXCEPTION 'Appliquer d''abord les migrations du lot 2.21 : migration arrêtée'; END IF;
  FOR r IN SELECT * FROM (VALUES
      ('public.mcp_assert_write(text)', $q$WHEN _tool IN ('heures_equipe_enregistrer','heures_moi_envoyer'$q$, $q$WHEN _tool IN ('heures_equipe_enregistrer','heures_moi_envoyer','OUTIL'$q$),
      ('public.mcp_dispatch_write(text,jsonb,uuid,uuid)', $q$ELSIF _tool='heures_moi_envoyer' THEN result:=mcp_heures_moi_confirme(_affaire_id,_p);$q$, $q$ELSIF _tool='heures_moi_envoyer' THEN result:=mcp_heures_moi_confirme(_affaire_id,_p); ELSIF _tool='OUTIL' THEN result:=CONFIRME(_affaire_id,_p);$q$),
      ('public.mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)', $q$'travail_ia_decider','heures_equipe_enregistrer',$q$, $q$'travail_ia_decider','heures_equipe_enregistrer','OUTIL',$q$)) t(fonction, avant, apres) LOOP
    d := pg_get_functiondef(r.fonction::regprocedure); o := d;
    FOR m IN SELECT * FROM (VALUES ('atelier_enregistrer', 'mcp_atelier_confirme'), ('compta_enregistrer', 'mcp_compta_confirme')) t(outil, confirme) LOOP
      CONTINUE WHEN position('''' || m.outil || '''' IN d) > 0;
      IF (length(d) - length(replace(d, r.avant, ''))) / length(r.avant) <> 1 THEN RAISE EXCEPTION '% a changé depuis la lecture de référence : migration arrêtée', r.fonction; END IF;
      n := replace(d, r.avant, replace(replace(r.apres, 'OUTIL', m.outil), 'CONFIRME', m.confirme)); d := n;
    END LOOP;
    IF d IS DISTINCT FROM o THEN EXECUTE d; END IF;
  END LOOP;
  d := pg_get_functiondef('public.guard_note_frais()'::regprocedure);
  IF position('compta_int_role' IN d) = 0 THEN
    IF (length(d) - length(replace(d, 'IF NOT public.is_admin() THEN', ''))) / length('IF NOT public.is_admin() THEN') <> 1 THEN RAISE EXCEPTION 'guard_note_frais a changé depuis la lecture de référence : migration arrêtée'; END IF;
    EXECUTE replace(d, 'IF NOT public.is_admin() THEN', 'IF NOT (public.is_admin() OR public.compta_int_role(''comptable'') AND OLD.user_id IS DISTINCT FROM auth.uid()) THEN');
  END IF;
END $ajouts$;
ALTER TABLE public.ia_appels DROP CONSTRAINT ia_appels_usage_check;
ALTER TABLE public.ia_appels ADD CONSTRAINT ia_appels_usage_check CHECK (usage = ANY (ARRAY['tri_mails','extraction_logistique','jalonnement','documents_fournisseurs','images_devis','notes_frais','enrichissement_client','mail_client','planning_import','banc_essai','assistant_etapes','tour_atelier','compta_phrase','compta_piece']));
-- L'écriture confirmée s'exécute sous le rôle du distributeur du connecteur : lui seul reçoit le droit d'appeler la confirmation.
GRANT EXECUTE ON FUNCTION public.mcp_atelier_confirme(uuid, jsonb), public.mcp_compta_confirme(uuid, jsonb) TO mcp_business_rls;
