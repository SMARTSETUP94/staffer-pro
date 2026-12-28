-- TVA devis par devis — PARTIE B, NON ADDITIVE. PROPOSITION À APPROUVER, NON APPLIQUÉE.
-- Connecteur Claude : devis_modifier_entete accepte tva_pct, motif_tva et motif_tva_texte (brouillon seulement,
-- aperçu puis confirmation comme aujourd'hui). Une seule fonction redéfinie en entier, mot pour mot depuis sa
-- définition lue en base le 28/12/2026 : devis_mcp_appliquer. Propriétaire et droits conservés.
-- Suppose la partie A appliquée (devis_tva_modifier). Aucune table, donnée ni politique modifiée.

DO $garde$
BEGIN
  IF md5(pg_get_functiondef('public.devis_mcp_appliquer(text,jsonb,uuid)'::regprocedure)) IS DISTINCT FROM '9bbfbc7b5e02172e4342e009e3ca52bd' THEN
    RAISE EXCEPTION 'devis_mcp_appliquer a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde$;

CREATE OR REPLACE FUNCTION public.devis_mcp_appliquer(_tool text, _p jsonb, _affaire_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE etat jsonb; ex jsonb; v_id uuid; v_modele uuid; v_mode text := coalesce(_p->>'mode',''); k text; patch jsonb; dates jsonb := '{}'::jsonb; entete jsonb := '{}'::jsonb; v_type text; v_tva record; v_taux numeric;
BEGIN
  IF v_mode NOT IN ('autonomie','conversation') THEN RAISE EXCEPTION 'Mode obligatoire : autonomie ou conversation'; END IF;
  IF _tool='devis_creer_brouillon' THEN
    ex := devis_mcp_existants(_affaire_id, NULLIF(_p->>'cle_externe',''));
    IF ex->>'cle' IS NOT NULL THEN RETURN jsonb_build_object('devis_id',ex->>'cle','existant',true); END IF;
    v_type := coalesce(NULLIF(_p->>'type',''),'principal');
    IF v_type NOT IN ('principal','avenant','option','lot') THEN RAISE EXCEPTION 'Type de devis inconnu : principal, avenant, option ou lot'; END IF;
    IF v_type<>'principal' THEN
      -- Devis séparé : toujours un brouillon, mêmes modes ; le refus « déjà un devis » ne vaut que pour le type principal.
      v_modele := CASE WHEN _p->>'modele_id'='vierge' THEN NULL ELSE coalesce(NULLIF(_p->>'modele_id','')::uuid, devis_modele_defaut_id()) END;
      v_id := devis_creer_separe(_affaire_id, v_type, NULLIF(_p->>'devis_reference_id','')::uuid, _p->>'intitule',
                coalesce((_p->>'reference_dans_groupe')::boolean,false), v_modele);
      PERFORM devis_mcp_marquer(v_id, NULLIF(_p->>'cle_externe',''), _p->>'note');
      RETURN jsonb_build_object('devis_id',v_id,'existant',false,'type',v_type,'modele_id',v_modele,'calcul',devis_calculer(v_id));
    END IF;
    IF ex->'brouillon' IS NOT NULL AND ex->'brouillon'<>'null'::jsonb THEN
      RAISE EXCEPTION 'Un brouillon actif existe déjà sur cette affaire : % (devis_id %)', ex->'brouillon'->>'numero', ex->'brouillon'->>'id'; END IF;
    IF ex->'dernier' IS NOT NULL AND ex->'dernier'<>'null'::jsonb THEN
      RAISE EXCEPTION 'Cette affaire a déjà le devis % (%) : utiliser devis_nouvelle_version (devis_id %), ou créer un devis séparé avec type avenant, option ou lot', ex->'dernier'->>'numero', ex->'dernier'->>'statut', ex->'dernier'->>'id'; END IF;
    v_modele := CASE WHEN _p->>'modele_id'='vierge' THEN NULL ELSE coalesce(NULLIF(_p->>'modele_id','')::uuid, devis_modele_defaut_id()) END;
    v_id := (devis_creer_depuis_pipeline(_affaire_id, v_modele)->>'devis_id')::uuid;
    PERFORM devis_mcp_marquer(v_id, NULLIF(_p->>'cle_externe',''), _p->>'note');
    RETURN jsonb_build_object('devis_id',v_id,'existant',false,'modele_id',v_modele,'calcul',devis_calculer(v_id));
  END IF;

  etat := devis_mcp_etat(NULLIF(_p->>'devis_id','')::uuid);
  IF (etat->>'affaire_id')::uuid IS DISTINCT FROM _affaire_id OR etat->>'supprime_le' IS NOT NULL OR (etat->>'est_modele')::boolean THEN
    RAISE EXCEPTION 'Devis et affaire incohérents'; END IF;

  IF _tool='devis_nouvelle_version' THEN
    IF etat->>'statut_redaction'='brouillon' THEN RAISE EXCEPTION 'Ce devis est encore en brouillon : le compléter avec devis_remplir'; END IF;
    v_id := devis_nouvelle_version((etat->>'id')::uuid);
    PERFORM devis_mcp_marquer(v_id, NULL, _p->>'note');
    RETURN jsonb_build_object('devis_id',v_id,'version_precedente_id',etat->>'id','calcul',devis_calculer(v_id));
  END IF;

  IF _tool='devis_enregistrer_transfert' THEN
    IF v_mode<>'conversation' THEN RAISE EXCEPTION 'Transfert ProGBat refusé en autonomie : uniquement en conversation, avec l''accord explicite de l''utilisateur'; END IF;
    RETURN devis_enregistrer_transfert((etat->>'id')::uuid, _p->>'numero_progbat', (_p->>'total_progbat')::numeric, NULLIF(_p->>'motif',''));
  END IF;

  IF coalesce(etat->>'statut_redaction','brouillon') <> 'brouillon' THEN
    RAISE EXCEPTION 'Devis verrouillé (%) : créez une nouvelle version', etat->>'statut_redaction'; END IF;
  IF v_mode='autonomie' AND etat->>'modifie_par_humain_le' IS NOT NULL THEN
    RAISE EXCEPTION 'Brouillon repris par % le % : écriture autonome refusée (passer en mode conversation à la demande explicite de l''utilisateur)',
      coalesce(etat->>'humain','un utilisateur'), to_char((etat->>'modifie_par_humain_le')::timestamptz AT TIME ZONE 'Europe/Paris','DD/MM/YYYY HH24:MI');
  END IF;

  IF _tool='devis_remplir' THEN
    IF v_mode='autonomie' AND NOT coalesce((etat->>'cree_par_mcp')::boolean,false)
       AND (jsonb_array_length(coalesce(_p->'modifications','[]'::jsonb)) > 0 OR jsonb_array_length(coalesce(_p->'suppressions','[]'::jsonb)) > 0
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(_p->'lignes','[]'::jsonb)) x WHERE x ? 'ligne_id')) THEN
      RAISE EXCEPTION 'En autonomie, Claude ne modifie ni ne supprime que dans un brouillon qu''il a créé : passer en mode conversation à la demande explicite de l''utilisateur';
    END IF;
    RETURN devis_remplir_lot((etat->>'id')::uuid, coalesce(_p->'lignes','[]'::jsonb),
             jsonb_build_object('modifications', coalesce(_p->'modifications','[]'::jsonb), 'suppressions', coalesce(_p->'suppressions','[]'::jsonb)))
           || jsonb_build_object('devis_id',etat->>'id');
  ELSIF _tool='devis_modifier_entete' THEN
    patch := coalesce(_p->'champs','{}'::jsonb);
    FOR k IN SELECT jsonb_object_keys(patch) LOOP
      IF k IN ('client_id','contact_id','client_final_id','date_devis','date_validite','validite_jours','libelle') THEN entete := entete || jsonb_build_object(k, patch->k);
      ELSIF k IN ('date_visite_technique','date_montage','date_evenement_debut','date_evenement_fin','date_demontage') THEN dates := dates || jsonb_build_object(k, patch->k);
      ELSIF k NOT IN ('remise','note','note_mcp_coches','tva_pct','motif_tva','motif_tva_texte') THEN RAISE EXCEPTION 'Champ interdit : %', k; END IF;
    END LOOP;
    IF entete <> '{}'::jsonb THEN PERFORM devis_entete_modifier((etat->>'id')::uuid, entete, false); END IF;
    IF dates <> '{}'::jsonb THEN PERFORM devis_dates_modifier((etat->>'id')::uuid, dates); END IF;
    IF patch ? 'remise' THEN PERFORM devis_remise_modifier((etat->>'id')::uuid, patch->'remise'->>'mode', coalesce((patch->'remise'->>'valeur')::numeric,0)); END IF;
    IF patch ? 'note' THEN
      IF jsonb_typeof(patch->'note') <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(patch->'note') x WHERE x NOT IN ('mode','texte')) > 0 THEN
        RAISE EXCEPTION 'Note : { mode, texte } attendu'; END IF;
      PERFORM devis_texte_modifier((etat->>'id')::uuid, 'note', NULL, patch->'note'->>'texte', patch->'note'->>'mode', NULL);
    END IF;
    IF patch ? 'note_mcp_coches' THEN PERFORM devis_note_mcp_cocher((etat->>'id')::uuid, patch->'note_mcp_coches'); END IF;
    IF patch ?| ARRAY['tva_pct','motif_tva','motif_tva_texte'] THEN
      SELECT tva_pct, motif_tva, motif_tva_texte INTO v_tva FROM devis WHERE id=(etat->>'id')::uuid;
      v_taux := coalesce((patch->>'tva_pct')::numeric, v_tva.tva_pct);
      IF v_taux IS DISTINCT FROM 0 AND patch ?| ARRAY['motif_tva','motif_tva_texte'] THEN RAISE EXCEPTION 'Le motif de TVA ne s''emploie qu''avec « non applicable » (tva_pct 0)'; END IF;
      PERFORM devis_tva_modifier((etat->>'id')::uuid, v_taux, coalesce(patch->>'motif_tva', v_tva.motif_tva), coalesce(patch->>'motif_tva_texte', v_tva.motif_tva_texte));
    END IF;
    RETURN jsonb_build_object('devis_id',etat->>'id','calcul',devis_calculer((etat->>'id')::uuid));
  ELSIF _tool='devis_ajouter_photo' AND _p ? 'photos' THEN
    IF jsonb_typeof(_p->'photos') <> 'array' OR jsonb_array_length(_p->'photos') NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'De 1 à 20 images par appel'; END IF;
    patch := '[]'::jsonb;
    FOR entete IN SELECT x FROM jsonb_array_elements(_p->'photos') x LOOP
      IF NOT EXISTS (SELECT 1 FROM devis_mcp_ligne_objet((etat->>'id')::uuid, (entete->>'ligne_id')::uuid)) THEN RAISE EXCEPTION 'La photo doit être rattachée à un objet du devis (ligne %)', entete->>'ligne_id'; END IF;
      v_id := devis_photo_ajouter((entete->>'ligne_id')::uuid, jsonb_build_object('storage_path',entete->>'storage_path','mime',entete->>'mime','size_bytes',(entete->>'size_bytes')::int,
               'legende',left(concat_ws(' — ', NULLIF(entete->>'legende',''), 'Source : '||coalesce(NULLIF(entete->>'source',''),'Claude')),500),
               'visible_client',coalesce((entete->>'visible_client')::boolean,false),
               'source_document_id',NULLIF(entete->>'source_document_id','')));
      patch := patch || jsonb_build_array(jsonb_build_object('ligne_id',entete->>'ligne_id','photo_id',v_id));
    END LOOP;
    RETURN jsonb_build_object('devis_id',etat->>'id','photos',patch);
  ELSIF _tool='devis_ajouter_photo' THEN
    IF NOT EXISTS (SELECT 1 FROM devis_mcp_ligne_objet((etat->>'id')::uuid, (_p->>'ligne_id')::uuid)) THEN RAISE EXCEPTION 'La photo doit être rattachée à un objet du devis'; END IF;
    v_id := devis_photo_ajouter((_p->>'ligne_id')::uuid, jsonb_build_object('storage_path',_p->>'storage_path','mime',_p->>'mime','size_bytes',(_p->>'size_bytes')::int,
             'legende',left(concat_ws(' — ', NULLIF(_p->>'legende',''), 'Source : '||coalesce(NULLIF(_p->>'source',''),'Claude')),500),
             'visible_client',coalesce((_p->>'visible_client')::boolean,false),
             'source_document_id',NULLIF(_p->>'source_document_id','')));
    RETURN jsonb_build_object('devis_id',etat->>'id','photo_id',v_id);
  ELSIF _tool='devis_soumettre' THEN
    IF coalesce((_p->>'confirmer_avertissements')::boolean,false) AND v_mode<>'conversation' THEN
      RAISE EXCEPTION 'Confirmation des avertissements uniquement après accord humain en conversation';
    END IF;
    RETURN devis_soumettre((etat->>'id')::uuid, _p->>'note',coalesce((_p->>'confirmer_avertissements')::boolean,false),_p->>'empreinte_controles');
  END IF;
  RAISE EXCEPTION 'Outil devis interdit';
END $function$;
