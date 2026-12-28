
-- 8. La semaine d'une personne (téléphone ou compte).
CREATE FUNCTION public.heures_int_semaine(_employe uuid, _jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH b AS (SELECT date_trunc('week', _jour)::date AS lundi, public.heures_int_aujourdhui() AS auj),
  l AS (SELECT x.*, a.numero, a.nom FROM b, public.heures_int_lignes(b.lundi, b.lundi + 6, _employe) x LEFT JOIN public.affaires a ON a.id = x.affaire_id)
  SELECT jsonb_build_object('lundi', b.lundi, 'aujourdhui', b.auj,
    'total', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM l WHERE l.statut IN ('soumis','valide')),
    'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.d::date, 'ferme', j.d::date > b.auj OR j.d::date < b.auj - 45 OR EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', j.d)::date AND m.arrete),
        'repas_non_fourni', coalesce(w.repas_non_fourni, false), 'mot', w.mot, 'envoye_le', w.envoye_le,
        'lignes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
            'statut', l.statut, 'motif', CASE WHEN l.statut = 'rejete' THEN l.motif END, 'chef', l.chef_nom) ORDER BY l.debut NULLS LAST, l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NOT NULL), '[]'::jsonb),
        'prevu', coalesce((SELECT jsonb_agg(jsonb_build_object('affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'chef', l.chef_nom) || coalesce(l.prevu, '{}'::jsonb) ORDER BY l.prevu->>'debut', l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NULL), '[]'::jsonb)) ORDER BY j.d)
      FROM generate_series(b.lundi, b.lundi + 6, interval '1 day') j(d) LEFT JOIN public.heures_journees w ON w.employe_id = _employe AND w.jour = j.d::date))
  FROM b $f$;

-- Contrôle d'une ligne envoyée : horaires au quart d'heure, chantier ouvert ou code connu. Rend la ligne calculée.
CREATE FUNCTION public.heures_int_verifier(_l jsonb, _jour date, _employe uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_aff public.affaires; v_d time; v_f time; v_p integer; v_t numeric; v_n numeric; v_code text := nullif(_l->>'code', ''); v_sans boolean;
BEGIN
  IF jsonb_typeof(_l) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Ligne illisible' USING ERRCODE = '22023'; END IF;
  IF (nullif(_l->>'affaire_id', '') IS NULL) = (v_code IS NULL) THEN RAISE EXCEPTION 'Choisir un chantier, ou « pas sur un chantier »' USING ERRCODE = '22023'; END IF;
  v_sans := coalesce(v_code IN ('conge','maladie','non_travaille'), false);
  IF v_code IS NOT NULL AND v_code NOT IN ('atelier','bureau','ecole','conge','maladie','non_travaille') THEN RAISE EXCEPTION 'Motif inconnu' USING ERRCODE = '22023'; END IF;
  IF v_code IS NULL THEN
    SELECT * INTO v_aff FROM public.affaires a WHERE a.id = (_l->>'affaire_id')::uuid;
    IF v_aff.id IS NULL OR v_aff.phase::text <> 'signe' OR v_aff.archived_at IS NOT NULL OR NOT public.can_saisie_on_affaire(v_aff.id, _jour) THEN
      RAISE EXCEPTION 'Le chantier % n''est pas ouvert à la saisie ce jour-là', coalesce(v_aff.numero, 'demandé') USING ERRCODE = '22023'; END IF;
    IF _l->>'lieu' IS NOT NULL AND _l->>'lieu' NOT IN ('atelier','terrain','bureau') THEN RAISE EXCEPTION 'Lieu inconnu' USING ERRCODE = '22023'; END IF;
    IF _l->>'etape' IS NOT NULL AND NOT (_l->>'etape') = ANY (ARRAY['Montage','Démontage','Rotation','Permanence','Finition','Chargement','Déchargement','Traçage']) THEN RAISE EXCEPTION 'Étape inconnue' USING ERRCODE = '22023'; END IF;
  END IF;
  IF v_sans THEN RETURN jsonb_build_object('code', v_code, 'debut', NULL, 'fin', NULL, 'pause', 0, 'heures', 0, 'nuit', 0); END IF;
  IF coalesce(_l->>'debut', '') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' OR coalesce(_l->>'fin', '') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' THEN
    RAISE EXCEPTION 'Début et fin au quart d''heure' USING ERRCODE = '22023'; END IF;
  v_d := (_l->>'debut')::time; v_f := (_l->>'fin')::time; v_p := coalesce((_l->>'pause')::integer, 0);
  IF v_p < 0 OR v_p > 300 OR v_p % 15 <> 0 THEN RAISE EXCEPTION 'Pause au quart d''heure, cinq heures au plus' USING ERRCODE = '22023'; END IF;
  SELECT c.total, c.nuit INTO v_t, v_n FROM public.heures_int_calcul(v_d, v_f, v_p) c;
  IF v_t < 0.25 OR v_t > 18 THEN RAISE EXCEPTION 'Vérifier les horaires : de % à %, cela fait % h', _l->>'debut', _l->>'fin', replace(trim_scale(v_t)::text, '.', ',') USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('affaire_id', v_aff.id, 'numero', v_aff.numero, 'code', v_code, 'debut', _l->>'debut', 'fin', _l->>'fin', 'pause', v_p, 'heures', v_t, 'nuit', v_n,
    'lieu', CASE WHEN v_code IS NULL THEN public.heures_int_lieu(_l->>'lieu', _employe) END, 'etape', _l->>'etape');
END $f$;

-- Une seule façon d'écrire une ligne. Rend son identifiant.
CREATE FUNCTION public.heures_int_ecrire(_employe uuid, _jour date, _v jsonb, _id uuid, _statut text, _source text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_id uuid; v_val boolean := _statut = 'valide'; v_metier integer;
BEGIN
  IF _v->>'code' IS NULL THEN
    SELECT e.metier_principal_id INTO v_metier FROM public.employes e WHERE e.id = _employe;
    IF _id IS NULL THEN
      INSERT INTO public.heures_saisies (employe_id, date, affaire_id, heure_debut, heure_fin, duree_pause_minutes, heures_reelles, heures_nuit, etape_chantier, lieu, source, metier_id, statut, valide_par, valide_le)
      VALUES (_employe, _jour, (_v->>'affaire_id')::uuid, (_v->>'debut')::time, (_v->>'fin')::time, (_v->>'pause')::integer, (_v->>'heures')::numeric, (_v->>'nuit')::numeric, _v->>'etape', _v->>'lieu', _source, v_metier,
        _statut::public.heures_statut, CASE WHEN v_val THEN auth.uid() END, CASE WHEN v_val THEN now() END) RETURNING id INTO v_id;
    ELSE
      UPDATE public.heures_saisies SET affaire_id = (_v->>'affaire_id')::uuid, heure_debut = (_v->>'debut')::time, heure_fin = (_v->>'fin')::time, duree_pause_minutes = (_v->>'pause')::integer,
        heures_reelles = (_v->>'heures')::numeric, heures_nuit = (_v->>'nuit')::numeric, etape_chantier = _v->>'etape', lieu = _v->>'lieu', retire_le = NULL, motif_rejet_lu_le = coalesce(motif_rejet_lu_le, now()),
        source = CASE WHEN _source = 'chef' THEN source ELSE _source END, statut = _statut::public.heures_statut, motif_rejet = NULL, rejete_par = NULL, rejete_le = NULL,
        valide_par = CASE WHEN v_val THEN auth.uid() END, valide_le = CASE WHEN v_val THEN now() END
      WHERE id = _id RETURNING id INTO v_id;
    END IF;
  ELSIF _id IS NULL THEN
    INSERT INTO public.heures_hors_chantier (employe_id, jour, code, heure_debut, heure_fin, duree_pause_minutes, heures, heures_nuit, statut, source, saisi_par, valide_par, valide_le)
    VALUES (_employe, _jour, _v->>'code', (_v->>'debut')::time, (_v->>'fin')::time, (_v->>'pause')::integer, (_v->>'heures')::numeric, (_v->>'nuit')::numeric, _statut::public.heures_statut, _source, auth.uid(),
      CASE WHEN v_val THEN auth.uid() END, CASE WHEN v_val THEN now() END) RETURNING id INTO v_id;
  ELSE
    UPDATE public.heures_hors_chantier SET code = _v->>'code', heure_debut = (_v->>'debut')::time, heure_fin = (_v->>'fin')::time, duree_pause_minutes = (_v->>'pause')::integer, heures = (_v->>'heures')::numeric,
      heures_nuit = (_v->>'nuit')::numeric, statut = _statut::public.heures_statut, motif_rejet = NULL, retire_le = NULL, maj_le = clock_timestamp(),
      valide_par = CASE WHEN v_val THEN auth.uid() END, valide_le = CASE WHEN v_val THEN now() END WHERE id = _id RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $f$;

-- La journée envoyée par la personne : elle remplace ce qui n'est pas encore validé. Rien n'est effacé : une ligne retirée est marquée.
CREATE FUNCTION public.heures_int_envoyer(_employe uuid, _jour date, _lignes jsonb, _repas boolean, _mot text, _source text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE l jsonb; v jsonb; r record; v_auj date := public.heures_int_aujourdhui(); v_garde uuid[] := '{}'; v_id uuid; v_sorties jsonb := '[]'; v_total numeric := 0; v_sans boolean := false;
  a integer; b integer; plages int4range[] := '{}';
BEGIN
  IF _jour IS NULL OR _jour > v_auj THEN RAISE EXCEPTION 'On ne saisit pas une journée à venir' USING ERRCODE = '22023'; END IF;
  IF _jour < v_auj - 45 THEN RAISE EXCEPTION 'Journée trop ancienne : voir avec la RH' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'De une à six lignes par journée' USING ERRCODE = '22023'; END IF;
  IF char_length(coalesce(_mot, '')) > 300 THEN RAISE EXCEPTION 'Message trop long (300 caractères)' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.actif AND e.fusionne_dans IS NULL) THEN RAISE EXCEPTION 'Fiche inactive : voir avec la RH' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = _employe), _employe)::text || ':' || _jour, 0));
  FOR l IN SELECT x.value FROM jsonb_array_elements(_lignes) x LOOP
    v := public.heures_int_verifier(l, _jour, _employe);
    v_sorties := v_sorties || jsonb_build_array(v); v_total := v_total + (v->>'heures')::numeric; v_sans := v_sans OR v->>'code' = 'non_travaille';
    IF v->>'debut' IS NOT NULL THEN
      a := extract(epoch FROM (v->>'debut')::time)::integer / 60; b := extract(epoch FROM (v->>'fin')::time)::integer / 60; IF b <= a THEN b := b + 1440; END IF;
      IF EXISTS (SELECT 1 FROM unnest(plages) q WHERE q && int4range(a, b)) THEN RAISE EXCEPTION 'Deux créneaux se chevauchent' USING ERRCODE = '22023'; END IF;
      plages := plages || int4range(a, b); END IF;
  END LOOP;
  IF v_sans AND jsonb_array_length(v_sorties) > 1 THEN RAISE EXCEPTION '« Je n''ai pas travaillé » ne va pas avec une autre ligne' USING ERRCODE = '22023'; END IF;
  SELECT v_total + coalesce(sum(t.heures), 0) INTO v_total FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_sorties) s WHERE coalesce(s.value->>'affaire_id', s.value->>'code') = coalesce(t.affaire_id::text, t.code));
  IF v_total > 18 THEN RAISE EXCEPTION 'Plus de 18 h dans la journée : vérifier les horaires' USING ERRCODE = '22023'; END IF;

  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR v IN SELECT s.value FROM jsonb_array_elements(v_sorties) s LOOP
    -- Une ligne validée ne bouge plus par ici : identique, on la laisse ; différente, on le dit.
    SELECT t.* INTO r FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide' AND NOT t.id = ANY (v_garde)
      AND coalesce(t.affaire_id::text, t.code) = coalesce(v->>'affaire_id', v->>'code') ORDER BY (to_char(t.debut, 'HH24:MI') IS NOT DISTINCT FROM v->>'debut') DESC, t.debut LIMIT 1;
    IF FOUND THEN
      IF to_char(r.debut, 'HH24:MI') IS DISTINCT FROM v->>'debut' OR to_char(r.fin, 'HH24:MI') IS DISTINCT FROM v->>'fin' OR r.pause <> (v->>'pause')::integer THEN
        RAISE EXCEPTION 'Cette journée est déjà validée : demander une correction à votre chef' USING ERRCODE = '22023'; END IF;
      v_garde := v_garde || r.id; CONTINUE;
    END IF;
    v_id := NULL;
    IF v->>'code' IS NULL THEN
      SELECT h.id INTO v_id FROM public.heures_saisies h WHERE h.employe_id = _employe AND h.date = _jour AND h.affaire_id = (v->>'affaire_id')::uuid AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde)
        ORDER BY (h.retire_le IS NULL) DESC, h.created_at, h.id LIMIT 1;
    ELSE
      SELECT h.id INTO v_id FROM public.heures_hors_chantier h WHERE h.employe_id = _employe AND h.jour = _jour AND h.code = v->>'code' AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde)
        ORDER BY (h.retire_le IS NULL) DESC, h.cree_le, h.id LIMIT 1;
    END IF;
    v_garde := v_garde || public.heures_int_ecrire(_employe, _jour, v, v_id, 'soumis', _source);
  END LOOP;
  UPDATE public.heures_saisies h SET retire_le = now(), statut = 'brouillon', heures_reelles = 0, heures_nuit = 0, motif_rejet_lu_le = coalesce(h.motif_rejet_lu_le, now())
    WHERE h.employe_id = _employe AND h.date = _jour AND h.retire_le IS NULL AND h.statut::text IN ('soumis','rejete') AND NOT h.id = ANY (v_garde);
  UPDATE public.heures_hors_chantier h SET retire_le = now(), maj_le = clock_timestamp()
    WHERE h.employe_id = _employe AND h.jour = _jour AND h.retire_le IS NULL AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde);
  INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, mot, source, envoye_le) VALUES (_employe, _jour, coalesce(_repas, false), nullif(btrim(coalesce(_mot, '')), ''), _source, now())
    ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = EXCLUDED.repas_non_fourni, mot = EXCLUDED.mot, source = EXCLUDED.source, envoye_le = now(), maj_le = now();
  INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, jour, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, 'envoi', _employe, _jour, jsonb_build_object('source', _source, 'lignes', jsonb_array_length(v_sorties)));
  PERFORM set_config('app.heures_groupees', '', true);
END $f$;

-- Chantiers proposés : ceux du planning autour d'aujourd'hui ; sinon une recherche.
CREATE FUNCTION public.heures_int_chantiers(_recherche text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'nom', x.nom) ORDER BY x.numero DESC), '[]'::jsonb) FROM (
    SELECT a.id, a.numero, a.nom FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text = 'en_cours'
      AND CASE WHEN char_length(btrim(coalesce(_recherche, ''))) >= 3 THEN strpos(lower(a.numero || ' ' || a.nom), lower(btrim(_recherche))) > 0
        ELSE EXISTS (SELECT 1 FROM public.assignations s WHERE s.affaire_id = a.id AND s.date BETWEEN public.heures_int_aujourdhui() - 21 AND public.heures_int_aujourdhui() + 7) END
    ORDER BY a.numero DESC LIMIT 40) x $f$;

-- 9. Le téléphone, sans compte. Mêmes jetons que la page Dispos, mais les heures ne s'ouvrent qu'après confirmation du téléphone.
CREATE FUNCTION public.heures_int_acces(_jeton text, OUT employe uuid, OUT intervenant uuid, OUT etat text) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r public.dispos_intervenants; t public.heures_telephones;
BEGIN
  PERFORM public.dispos_debit('heures-ip:' || public.dispos_ip(), 600);
  BEGIN r := public.dispos_intervenant_par_jeton(_jeton); EXCEPTION WHEN no_data_found THEN etat := 'session'; RETURN; END;
  PERFORM public.dispos_debit('heures:' || r.id::text, 90);
  intervenant := r.id;
  SELECT * INTO t FROM public.heures_telephones h WHERE h.intervenant_id = r.id AND h.jeton_hash = r.jeton_hash;
  IF t.intervenant_id IS NULL THEN etat := CASE WHEN EXISTS (SELECT 1 FROM public.heures_options o WHERE o.cle = 'telephone' AND o.valeur = 'ouvert') THEN 'a_demander' ELSE 'ferme' END;
  ELSIF t.statut = 'refuse' THEN etat := 'refuse';
  ELSIF t.statut = 'demande' OR r.employe_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = r.employe_id AND e.actif AND e.fusionne_dans IS NULL) THEN etat := 'en_attente';
  ELSE etat := 'ouvert'; employe := r.employe_id; END IF;
END $f$;

CREATE FUNCTION public.heures_public_moi(_jeton text, _jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record; v_auj date := public.heures_int_aujourdhui(); v_jour date := coalesce(_jour, public.heures_int_aujourdhui());
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  IF v_jour NOT BETWEEN v_auj - 60 AND v_auj + 21 THEN v_jour := v_auj; END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = a.employe), 'semaine', public.heures_int_semaine(a.employe, v_jour));
END $f$;

CREATE FUNCTION public.heures_public_demander(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat = 'a_demander' THEN
    INSERT INTO public.heures_telephones (intervenant_id, jeton_hash) SELECT i.id, i.jeton_hash FROM public.dispos_intervenants i WHERE i.id = a.intervenant
      ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'demande', demande_le = now(), decide_par = NULL, decide_le = NULL;
    RETURN jsonb_build_object('acces', 'en_attente'); END IF;
  RETURN jsonb_build_object('acces', a.etat);
END $f$;

CREATE FUNCTION public.heures_public_envoyer(_jeton text, _jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  -- Un refus se rend en clair, sans rien garder de la tentative.
  BEGIN PERFORM public.heures_int_envoyer(a.employe, _jour, _lignes, _repas, _mot, 'telephone');
  EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('acces', 'ouvert', 'erreur', CASE WHEN SQLSTATE IN ('P0001','22023') THEN SQLERRM ELSE 'Saisie illisible' END); END;
  RETURN public.heures_public_moi(_jeton, _jour);
END $f$;

CREATE FUNCTION public.heures_public_chantiers(_jeton text, _recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'chantiers', public.heures_int_chantiers(left(_recherche, 60)));
END $f$;

-- 10. Les mêmes gestes avec un compte.
CREATE FUNCTION public.heures_moi(_jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moi uuid := public.heures_int_ma_fiche();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('employe_id', v_moi, 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = v_moi), 'total', public.heures_int_total(),
    'chef', public.heures_int_total() OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text = 'en_cours' AND auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id))
      OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes x ON x.id = r.employe_id WHERE x.profile_id = auth.uid() AND r.role::text LIKE 'chef%'),
    'semaine', CASE WHEN v_moi IS NOT NULL THEN public.heures_int_semaine(v_moi, coalesce(_jour, public.heures_int_aujourdhui())) END);
END $f$;

CREATE FUNCTION public.heures_chantiers(_recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN public.heures_int_chantiers(left(_recherche, 60));
END $f$;

CREATE FUNCTION public.heures_moi_envoyer(_jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moi uuid := public.heures_int_ma_fiche(); r jsonb;
BEGIN
  PERFORM public.heures_int_ecriture('heures_moi_envoyer', _essai);
  IF v_moi IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte'; END IF;
  BEGIN
    PERFORM public.heures_int_envoyer(v_moi, _jour, _lignes, _repas, _mot, 'compte');
    r := public.heures_moi(_jour);
    IF coalesce(_essai, false) THEN RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; END IF;
  EXCEPTION WHEN SQLSTATE 'HX001' THEN r := r || jsonb_build_object('essai', true); END;
  RETURN r;
END $f$;
