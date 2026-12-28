
-- 11. Le chef : la journée, la semaine, la semaine prochaine.
CREATE FUNCTION public.heures_int_personne(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('employe_id', e.id, 'personne', e.prenom || ' ' || e.nom, 'prenom', e.prenom, 'metier', m.libelle, 'metier_id', m.id, 'regime', public.heures_int_regime(e.id), 'apprenti', e.is_apprenti)
  FROM public.employes e LEFT JOIN public.metiers m ON m.id = e.metier_principal_id WHERE e.id = _employe $f$;

CREATE FUNCTION public.heures_int_dispo(_employe uuid, _jour date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN d.pas_dispo THEN 'pas_dispo' WHEN d.journee AND d.soiree THEN 'tout' WHEN d.journee THEN 'journee' WHEN d.soiree THEN 'soiree' END
  FROM public.dispos_intervenants i JOIN public.dispos_jours d ON d.intervenant_id = i.id WHERE i.employe_id = _employe AND i.actif AND d.jour = _jour ORDER BY d.maj_le DESC LIMIT 1 $f$;

CREATE FUNCTION public.heures_equipe_jour(_jour date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _jour IS NULL OR _jour NOT BETWEEN public.heures_int_aujourdhui() - 400 AND public.heures_int_aujourdhui() + 60 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(_jour, _jour)),
    s AS (SELECT x.employe_id, bool_or(x.id IS NOT NULL) AS envoye FROM l x GROUP BY 1)
    SELECT jsonb_build_object('jour', _jour, 'aujourdhui', public.heures_int_aujourdhui(), 'total', public.heures_int_total(),
      'arrete', EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', _jour)::date AND m.arrete),
      'lignes', coalesce(jsonb_agg(public.heures_int_personne(l.employe_id) || jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
        'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
        'statut', l.statut, 'motif', l.motif, 'source', l.source, 'prevu', l.prevu, 'chef', l.chef_nom, 'chef_titre', l.chef_titre, 'droit', l.droit,
        'ailleurs', l.id IS NULL AND s.envoye, 'repas_non_fourni', coalesce(j.repas_non_fourni, false), 'mot', j.mot, 'dispo', public.heures_int_dispo(l.employe_id, _jour))
        ORDER BY a.numero NULLS LAST, l.lieu, l.employe_id), '[]'::jsonb))
    FROM l JOIN s ON s.employe_id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour
    WHERE l.droit IN ('valider','voir'));
END $f$;

CREATE FUNCTION public.heures_equipe_semaine(_lundi date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d date := date_trunc('week', _lundi)::date; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF d IS NULL OR d NOT BETWEEN v_auj - 400 AND v_auj + 60 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(d, d + 6)),
    s AS (SELECT x.employe_id, x.jour, bool_or(x.id IS NOT NULL OR x.genre = 'code') AS envoye, sum(CASE WHEN x.statut IN ('soumis','valide') THEN x.heures ELSE 0 END) AS h FROM l x GROUP BY 1, 2),
    q AS (SELECT DISTINCT x.employe_id FROM l x WHERE x.droit IN ('valider','voir')),
    r AS (SELECT q.employe_id, public.heures_int_personne(q.employe_id) AS p,
        (SELECT coalesce(sum(s.h), 0) FROM s WHERE s.employe_id = q.employe_id) AS total, (SELECT coalesce(max(s.h), 0) FROM s WHERE s.employe_id = q.employe_id) AS jour_max,
        (SELECT coalesce(jsonb_agg(DISTINCT x.jour), '[]'::jsonb) FROM l x JOIN s ON s.employe_id = x.employe_id AND s.jour = x.jour WHERE x.employe_id = q.employe_id AND NOT s.envoye AND x.jour <= v_auj) AS manques,
        (SELECT jsonb_agg(CASE WHEN x.droit IN ('valider','voir') THEN
            jsonb_build_object('jour', x.jour, 'id', x.id, 'genre', x.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'code', x.code, 'lieu', x.lieu, 'etape', x.etape,
              'debut', to_char(x.debut, 'HH24:MI'), 'fin', to_char(x.fin, 'HH24:MI'), 'pause', x.pause, 'heures', trim_scale(x.heures), 'nuit', trim_scale(x.nuit), 'statut', x.statut, 'motif', x.motif, 'prevu', CASE WHEN x.id IS NULL THEN x.prevu ELSE jsonb_build_object('heures', x.prevu->'heures', 'sur', x.prevu->'sur') END, 'chef', x.chef_nom, 'droit', x.droit)
          -- La journée d'un autre chef : les heures, pas le détail.
          ELSE jsonb_build_object('jour', x.jour, 'heures', trim_scale(x.heures), 'statut', x.statut, 'chef', x.chef_nom, 'droit', 'autre') END ORDER BY x.jour, x.debut)
          FROM l x LEFT JOIN public.affaires a ON a.id = x.affaire_id WHERE x.employe_id = q.employe_id) AS lignes,
        (SELECT coalesce(jsonb_object_agg(j.jour, jsonb_build_object('repas_non_fourni', j.repas_non_fourni, 'mot', j.mot)), '{}'::jsonb) FROM public.heures_journees j
          WHERE j.employe_id = q.employe_id AND j.jour BETWEEN d AND d + 6 AND EXISTS (SELECT 1 FROM l x WHERE x.employe_id = j.employe_id AND x.jour = j.jour AND x.droit IN ('valider','voir'))) AS journees
      FROM q)
    SELECT jsonb_build_object('lundi', d, 'aujourdhui', v_auj, 'total', public.heures_int_total(),
      'personnes', coalesce(jsonb_agg(r.p || jsonb_build_object('total', trim_scale(r.total), 'manques', r.manques, 'plus_46', (r.p->>'regime') IN ('annualise','permanent','horaire') AND r.total > 46, 'plus_12', r.jour_max > 12,
        'lignes', r.lignes, 'journees', r.journees) ORDER BY r.p->>'personne'), '[]'::jsonb)) FROM r);
END $f$;

CREATE FUNCTION public.heures_equipe_prochaine(_lundi date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_auj date := public.heures_int_aujourdhui(); d date := date_trunc('week', coalesce(_lundi, public.heures_int_aujourdhui() + 7))::date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) OR NOT public.user_has_cap('dispos.view') AND NOT public.heures_int_total() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF d NOT BETWEEN v_auj - 60 AND v_auj + 90 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN (WITH j AS (SELECT x::date AS jour FROM generate_series(d, d + 6, interval '1 day') x),
    p AS MATERIALIZED (SELECT * FROM public.heures_int_prevu(d, d + 6)),
    b AS (SELECT t.*, j.jour, a.numero, a.nom AS affaire_nom, (t.heure_debut >= '17:00' OR t.heure_fin <= t.heure_debut) IS TRUE AS soir,
        (SELECT count(*) FROM public.assignations s WHERE s.etape_logistique_id = t.id AND s.date = j.jour AND s.statut_confirmation::text <> 'refusee')::integer AS nb,
        auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id)
          OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE h.perimetre = 'terrain' AND x.profile_id = auth.uid()) AS mien
      FROM public.affaire_etapes_logistiques t JOIN j ON j.jour BETWEEN t.date_debut AND coalesce(t.date_fin, t.date_debut) JOIN public.affaires a ON a.id = t.affaire_id AND a.archived_at IS NULL WHERE t.statut::text <> 'annule'),
    e AS (SELECT DISTINCT i.employe_id FROM public.dispos_intervenants i JOIN public.employes x ON x.id = i.employe_id AND x.actif WHERE i.actif UNION SELECT DISTINCT p.employe_id FROM p JOIN public.employes x ON x.id = p.employe_id AND x.actif)
    SELECT jsonb_build_object('lundi', d, 'aujourdhui', v_auj, 'peut_affecter', public.planning_terrain_ecrire_autorise() OR (auth.jwt()->>'client_id' IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistique'))),
      'besoins', (SELECT coalesce(jsonb_agg(jsonb_build_object('etape_id', b.id, 'etape_maj', b.updated_at, 'jour', b.jour, 'type', b.type, 'affaire', jsonb_build_object('id', b.affaire_id, 'numero', b.numero, 'nom', b.affaire_nom), 'debut', to_char(b.heure_debut, 'HH24:MI'), 'fin', to_char(b.heure_fin, 'HH24:MI'),
          'soir', b.soir, 'nb_personnes', b.nb_personnes, 'nb_prevues', b.nb, 'manque', CASE WHEN b.nb_personnes IS NOT NULL THEN greatest(0, b.nb_personnes - b.nb) END, 'mien', coalesce(b.mien, false),
          'prevus', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', s.employe_id, 'personne', x.prenom || ' ' || x.nom) ORDER BY x.nom), '[]'::jsonb) FROM public.assignations s JOIN public.employes x ON x.id = s.employe_id WHERE s.etape_logistique_id = b.id AND s.date = b.jour AND s.statut_confirmation::text <> 'refusee'),
          'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'employe_id', q.employe_id, 'personne', x.prenom || ' ' || x.nom, 'par', public.heures_int_nom(q.demande_par)) ORDER BY q.demande_le), '[]'::jsonb) FROM public.equipe_demandes q JOIN public.employes x ON x.id = q.employe_id WHERE q.etape_id = b.id AND q.jour = b.jour AND q.statut = 'demandee'))
          ORDER BY b.jour, b.heure_debut NULLS LAST, b.numero), '[]'::jsonb) FROM b),
      'personnes', (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.employe_id) || jsonb_build_object('a_repondu', EXISTS (SELECT 1 FROM public.dispos_intervenants i JOIN public.dispos_notes n ON n.intervenant_id = i.id AND n.semaine = d WHERE i.employe_id = e.employe_id),
          'inscrit', EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.employe_id = e.employe_id AND i.actif),
          'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.jour, 'dispo', public.heures_int_dispo(e.employe_id, j.jour), 'absence', (SELECT min(p.code) FROM p WHERE p.employe_id = e.employe_id AND p.jour = j.jour AND p.code IS NOT NULL),
            'prevu', (SELECT coalesce(jsonb_agg(DISTINCT a.numero), '[]'::jsonb) FROM p JOIN public.affaires a ON a.id = p.affaire_id WHERE p.employe_id = e.employe_id AND p.jour = j.jour)) ORDER BY j.jour) FROM j))
          ORDER BY (SELECT x.prenom || ' ' || x.nom FROM public.employes x WHERE x.id = e.employe_id)), '[]'::jsonb) FROM e)));
END $f$;

-- Pour « Ajouter une personne » : tout le monde, avec sa dispo et ce qui est déjà prévu ce jour-là.
CREATE FUNCTION public.heures_equipe_personnes(_jour date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.heures_int_total() OR public.user_has_cap('heures.valider') OR public.user_has_cap('action.validate_hours')) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('dispo', public.heures_int_dispo(e.id, _jour), 'pris', EXISTS (SELECT 1 FROM public.assignations s WHERE s.employe_id = e.id AND s.date = _jour AND s.statut_confirmation::text <> 'refusee')) ORDER BY e.prenom, e.nom), '[]'::jsonb)
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing);
END $f$;

-- 12. Le chef écrit. Tout ou rien. Avec _essai, tout est joué puis défait : l'aperçu passe par le même chemin que l'enregistrement.
CREATE FUNCTION public.heures_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; v jsonb; r record; i integer := 0; t text; v_emp uuid; v_jour date; v_id uuid; v_motif text; v_qui text; v_phrases jsonb := '[]'; n_val integer := 0; n_cor integer := 0; n_dem integer := 0; n_sai integer := 0; n_equ integer := 0; n_rep integer := 0;
  v_ou text; h text; v_a integer; v_b integer;
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'De 1 à 120 gestes à la fois'; END IF;
  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR x IN SELECT q.value FROM jsonb_array_elements(_actions) q LOOP
    i := i + 1; t := x->>'type'; v_motif := nullif(btrim(coalesce(x->>'motif', '')), '');
    IF char_length(v_motif) > 300 THEN RAISE EXCEPTION 'Motif de 300 caractères au plus'; END IF;
    IF t IN ('valider','corriger','demander') THEN
      SELECT l.*, e.prenom || ' ' || e.nom AS qui, a.numero INTO r FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id WHERE l.id = (x->>'id')::uuid;
      IF r.id IS NULL THEN RAISE EXCEPTION 'Ligne introuvable ou retirée : relire la page'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = r.employe_id), r.employe_id)::text || ':' || r.jour, 0));
      IF NOT public.heures_int_peut_valider(r.employe_id, r.jour, r.affaire_id, r.lieu, r.etape) THEN
        RAISE EXCEPTION '% le % : cette journée est validée par %', r.qui, to_char(r.jour, 'DD/MM'), coalesce((SELECT w.nom FROM public.heures_int_valideur(r.employe_id, r.jour, r.affaire_id, r.lieu, r.etape) w), 'la RH') USING ERRCODE = '42501'; END IF;
      IF x->>'maj' IS NOT NULL AND (x->>'maj')::timestamptz IS DISTINCT FROM (SELECT l.maj FROM public.heures_int_toutes l WHERE l.id = r.id) THEN RAISE EXCEPTION '% le % : la ligne a changé entre-temps, relire la page', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      v_ou := coalesce(r.numero, CASE r.code WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' WHEN 'conge' THEN 'congé' WHEN 'maladie' THEN 'arrêt maladie' ELSE 'pas travaillé' END);
    END IF;
    IF t = 'valider' THEN
      IF r.statut = 'valide' THEN CONTINUE; END IF;
      IF r.statut = 'rejete' THEN RAISE EXCEPTION '% le % : une correction est demandée, la personne doit renvoyer sa journée (ou corriger vous-même)', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET statut = 'valide', valide_par = auth.uid(), valide_le = now() WHERE id = r.id;
      ELSE UPDATE public.heures_hors_chantier SET statut = 'valide', valide_par = auth.uid(), valide_le = now(), maj_le = clock_timestamp() WHERE id = r.id; END IF;
      n_val := n_val + 1; v_id := r.id; v_emp := r.employe_id; v_jour := r.jour; h := format('%s h, validé', replace(trim_scale(r.heures)::text, '.', ','));
    ELSIF t = 'corriger' THEN
      IF r.statut = 'valide' AND v_motif IS NULL THEN RAISE EXCEPTION '% le % : déjà validé, dire pourquoi c''est corrigé', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      v := public.heures_int_verifier(jsonb_build_object('affaire_id', r.affaire_id, 'code', r.code, 'lieu', coalesce(x->>'lieu', r.lieu), 'etape', r.etape, 'debut', x->>'debut', 'fin', x->>'fin', 'pause', x->'pause'), r.jour, r.employe_id);
      v_id := public.heures_int_ecrire(r.employe_id, r.jour, v, r.id, 'valide', 'chef');
      n_cor := n_cor + 1; v_emp := r.employe_id; v_jour := r.jour;
      h := format('%s h au lieu de %s h, validé', replace(trim_scale((v->>'heures')::numeric)::text, '.', ','), replace(trim_scale(r.heures)::text, '.', ','));
    ELSIF t = 'demander' THEN
      IF v_motif IS NULL THEN RAISE EXCEPTION '% le % : dire quoi corriger', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET statut = 'rejete', motif_rejet = v_motif, motif_rejet_lu_le = NULL, rejete_par = auth.uid(), rejete_le = now() WHERE id = r.id;
      ELSE UPDATE public.heures_hors_chantier SET statut = 'rejete', motif_rejet = v_motif, valide_par = NULL, valide_le = NULL, maj_le = clock_timestamp() WHERE id = r.id; END IF;
      n_dem := n_dem + 1; v_id := r.id; v_emp := r.employe_id; v_jour := r.jour; h := 'correction demandée';
    ELSIF t = 'saisir' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date;
      IF v_jour IS NULL OR v_jour > public.heures_int_aujourdhui() OR v_jour < public.heures_int_aujourdhui() - 62 THEN RAISE EXCEPTION 'Jour à venir ou trop ancien'; END IF;
      SELECT e.prenom || ' ' || e.nom INTO v_qui FROM public.employes e WHERE e.id = v_emp AND e.actif AND e.fusionne_dans IS NULL;
      IF v_qui IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = v_emp), v_emp)::text || ':' || v_jour, 0));
      v := public.heures_int_verifier(x, v_jour, v_emp);
      IF NOT public.heures_int_peut_valider(v_emp, v_jour, (v->>'affaire_id')::uuid, v->>'lieu', v->>'etape') THEN
        RAISE EXCEPTION '% le % : ces heures sont validées par %', v_qui, to_char(v_jour, 'DD/MM'), coalesce((SELECT w.nom FROM public.heures_int_valideur(v_emp, v_jour, (v->>'affaire_id')::uuid, v->>'lieu', v->>'etape') w), 'la RH') USING ERRCODE = '42501'; END IF;
      IF EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = v_emp AND l.jour = v_jour AND coalesce(l.affaire_id::text, l.code) = coalesce(v->>'affaire_id', v->>'code')) THEN
        RAISE EXCEPTION '% le % : une ligne existe déjà, la corriger plutôt', v_qui, to_char(v_jour, 'DD/MM'); END IF;
      v_a := extract(epoch FROM (v->>'debut')::time)::integer / 60; v_b := extract(epoch FROM (v->>'fin')::time)::integer / 60; IF v_b <= v_a THEN v_b := v_b + 1440; END IF;
      IF EXISTS (SELECT 1 FROM public.heures_int_toutes l, LATERAL (SELECT extract(epoch FROM l.debut)::integer / 60 AS d, extract(epoch FROM l.fin)::integer / 60 AS f) m
          WHERE l.employe_id = v_emp AND l.jour = v_jour AND v_a IS NOT NULL AND m.d IS NOT NULL AND int4range(v_a, v_b) && int4range(m.d, CASE WHEN m.f <= m.d THEN m.f + 1440 ELSE m.f END)) THEN
        RAISE EXCEPTION '% le % : ce créneau chevauche une autre ligne de la journée', v_qui, to_char(v_jour, 'DD/MM'); END IF;
      SELECT s.id INTO v_id FROM public.heures_saisies s WHERE v->>'code' IS NULL AND s.employe_id = v_emp AND s.date = v_jour AND s.affaire_id = (v->>'affaire_id')::uuid AND s.statut::text = 'brouillon' ORDER BY s.created_at LIMIT 1;
      v_id := public.heures_int_ecrire(v_emp, v_jour, v, v_id, 'valide', 'chef');
      INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, source) VALUES (v_emp, v_jour, coalesce((x->>'repas_non_fourni')::boolean, false), 'chef')
        ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = coalesce((x->>'repas_non_fourni')::boolean, heures_journees.repas_non_fourni), maj_le = now();
      n_sai := n_sai + 1; r := NULL; v_ou := coalesce(v->>'numero', CASE v->>'code' WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' WHEN 'conge' THEN 'congé' WHEN 'maladie' THEN 'arrêt maladie' ELSE 'pas travaillé' END);
      h := format('%s h, saisi et validé', replace(trim_scale((v->>'heures')::numeric)::text, '.', ','));
    ELSIF t = 'repas' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date; v_id := NULL; v_ou := 'repas';
      SELECT l.employe_id INTO v_emp FROM public.heures_int_toutes l WHERE l.employe_id = v_emp AND l.jour = v_jour AND public.heures_int_peut_valider(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape) LIMIT 1;
      IF v_emp IS NULL THEN RAISE EXCEPTION 'Repas : journée absente, ou validée par un autre chef' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, source) VALUES (v_emp, v_jour, (x->>'valeur')::boolean, 'chef') ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = (x->>'valeur')::boolean, maj_le = now();
      n_rep := n_rep + 1; h := CASE WHEN (x->>'valeur')::boolean THEN 'pas de repas fourni' ELSE 'repas fourni' END;
    ELSIF t = 'demander_personne' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date; v_id := (x->>'etape_id')::uuid;
      IF NOT (public.user_has_cap('dispos.view') AND (public.user_has_cap('planning.edit') OR public.user_has_cap('heures.valider'))) THEN RAISE EXCEPTION 'Demander une personne : droit refusé' USING ERRCODE = '42501'; END IF;
      SELECT a.numero INTO v_ou FROM public.affaire_etapes_logistiques s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.id = v_id AND s.statut::text <> 'annule' AND v_jour BETWEEN s.date_debut AND coalesce(s.date_fin, s.date_debut) AND v_jour >= public.heures_int_aujourdhui();
      IF v_ou IS NULL THEN RAISE EXCEPTION 'Étape ou jour introuvable'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = v_emp AND e.actif) THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      IF EXISTS (SELECT 1 FROM public.assignations s WHERE s.etape_logistique_id = v_id AND s.date = v_jour AND s.employe_id = v_emp) THEN CONTINUE; END IF;
      INSERT INTO public.equipe_demandes (etape_id, jour, employe_id, demande_par) VALUES (v_id, v_jour, v_emp, auth.uid()) ON CONFLICT DO NOTHING;
      n_equ := n_equ + 1; h := 'demandé à la logistique';
    ELSE RAISE EXCEPTION 'Geste inconnu'; END IF;
    SELECT e.prenom || ' ' || e.nom INTO v_qui FROM public.employes e WHERE e.id = v_emp;
    INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, jour, ligne_id, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, t, v_emp, v_jour, v_id, jsonb_strip_nulls(jsonb_build_object('ou', v_ou, 'effet', h, 'motif', v_motif)));
    v_phrases := v_phrases || to_jsonb(format('%s, %s, %s : %s', v_qui, to_char(v_jour, 'DD/MM'), v_ou, h));
  END LOOP;
  PERFORM set_config('app.heures_groupees', '', true);
  RETURN jsonb_build_object('validees', n_val, 'corrigees', n_cor, 'demandees', n_dem, 'saisies', n_sai, 'repas', n_rep, 'equipe', n_equ, 'phrases', v_phrases);
END $f$;

CREATE FUNCTION public.heures_equipe_enregistrer(_actions jsonb, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.heures_int_ecriture('heures_equipe_enregistrer', _essai);
  IF NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF NOT coalesce(_essai, false) THEN RETURN public.heures_int_appliquer(_actions); END IF;
  BEGIN
    r := public.heures_int_appliquer(_actions);
    RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai';
  EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true); END;
END $f$;

CREATE FUNCTION public.equipe_demande_traiter(_id uuid, _accepter boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q public.equipe_demandes;
BEGIN
  IF NOT public.planning_terrain_ecrire_autorise() THEN RAISE EXCEPTION 'Réservé à la logistique et aux administrateurs' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.equipe_demandes WHERE id = _id FOR UPDATE;
  IF q.id IS NULL OR q.statut <> 'demandee' THEN RAISE EXCEPTION 'Demande déjà traitée'; END IF;
  IF _accepter THEN PERFORM public.planning_terrain_affecter(q.etape_id, q.jour, q.employe_id, 'employe', 'equipier'); END IF;
  UPDATE public.equipe_demandes SET statut = CASE WHEN _accepter THEN 'acceptee' ELSE 'refusee' END, traite_par = auth.uid(), traite_le = now() WHERE id = _id;
  RETURN jsonb_build_object('id', _id, 'statut', CASE WHEN _accepter THEN 'acceptee' ELSE 'refusee' END);
END $f$;

-- Ce qui attend la personne connectée (pastille du menu, « À faire »).
CREATE FUNCTION public.heures_equipe_compte() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('a_valider', 0, 'telephones', 0); END IF;
  RETURN jsonb_build_object(
    'a_valider', (SELECT count(*) FROM public.heures_int_toutes l WHERE l.statut = 'soumis' AND l.jour BETWEEN v_auj - 45 AND v_auj AND EXISTS (SELECT 1 FROM public.heures_int_valideur(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape) v WHERE v.chef = auth.uid())),
    'telephones', CASE WHEN public.heures_int_total() OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
      THEN (SELECT count(*) FROM public.heures_telephones t WHERE t.statut = 'demande') ELSE 0 END);
END $f$;

-- 13. Le chargé d'affaires : le total par métier, sans aucun nom.
CREATE FUNCTION public.heures_affaire_totaux(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.heures_int_total() OR public.has_role(auth.uid(), 'bureau_etude') OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND auth.uid() IN (a.charge_affaires_id, a.chef_projet_id))) THEN
    RAISE EXCEPTION 'Heures de ce chantier : réservé au chef de projet, au chargé d''affaires et au bureau d''études' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('affaire_id', _affaire, 'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', z.mid, 'metier', z.libelle, 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.s), 'personnes', z.n, 'derniere', z.d) ORDER BY z.ordre), '[]'::jsonb) FROM (
    SELECT m.id AS mid, m.libelle, m.ordre, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'valide'), 0) AS v, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'soumis'), 0) AS s, count(DISTINCT l.employe_id) AS n, max(l.jour) AS d
    FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id JOIN public.metiers m ON m.id = e.metier_principal_id WHERE l.affaire_id = _affaire AND l.statut IN ('valide','soumis') GROUP BY 1, 2, 3) z));
END $f$;

-- 14. Réglages : chefs par défaut, téléphones à confirmer, régimes, mois arrêté.
CREATE FUNCTION public.heures_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_total boolean := public.heures_int_total(); v_chef boolean;
BEGIN
  v_chef := EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid());
  IF auth.uid() IS NULL OR NOT (v_total OR v_chef) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('total', v_total,
    'chefs', (SELECT coalesce(jsonb_agg(jsonb_build_object('perimetre', z.perimetre, 'metier_id', z.mid, 'metier', z.libelle, 'employe_id', h.employe_id, 'chef', c.prenom || ' ' || c.nom, 'chef_compte', c.profile_id IS NOT NULL, 'remplacant_id', h.remplacant_id, 'remplacant', y.prenom || ' ' || y.nom) ORDER BY z.o), '[]'::jsonb)
      FROM (SELECT 'terrain' AS perimetre, NULL::integer AS mid, 'Montage et démontage' AS libelle, 0 AS o UNION ALL SELECT 'atelier', m.id, m.libelle, m.ordre FROM public.metiers m WHERE m.code NOT IN ('machiniste','logistique','suivi_projet')) z
      LEFT JOIN public.heures_chefs h ON h.perimetre = z.perimetre AND h.metier_id IS NOT DISTINCT FROM z.mid LEFT JOIN public.employes c ON c.id = h.employe_id LEFT JOIN public.employes y ON y.id = h.remplacant_id),
    'telephone', (SELECT o.valeur FROM public.heures_options o WHERE o.cle = 'telephone'),
    -- Toutes les personnes qui ont ouvert la page Dispos sur un téléphone ; statut vide = pas encore d'accès aux heures.
    'telephones', (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', i.id, 'personne', i.prenom || ' ' || i.nom, 'telephone', i.telephone, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'statut', t.statut, 'demande_le', t.demande_le) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, i.prenom, i.nom), '[]'::jsonb)
      FROM public.dispos_intervenants i LEFT JOIN public.heures_telephones t ON t.intervenant_id = i.id AND t.jeton_hash = i.jeton_hash LEFT JOIN public.employes e ON e.id = i.employe_id AND e.actif LEFT JOIN public.metiers m ON m.id = e.metier_principal_id WHERE i.actif AND i.jeton_hash IS NOT NULL));
END $f$;

CREATE FUNCTION public.heures_chef_definir(_perimetre text, _metier integer, _employe uuid, _remplacant uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e uuid;
BEGIN
  PERFORM public.heures_int_ecriture('heures_chef_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  FOREACH e IN ARRAY ARRAY[_employe, _remplacant] LOOP
    IF e IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.employes x WHERE x.id = e AND x.actif AND x.profile_id IS NOT NULL AND public.heures_int_compte_actif(x.profile_id)) THEN RAISE EXCEPTION 'Un chef doit avoir une fiche active reliée à un compte'; END IF; END LOOP;
  IF _employe IS NULL THEN DELETE FROM public.heures_chefs WHERE perimetre = _perimetre AND metier_id IS NOT DISTINCT FROM _metier;
  ELSE
    INSERT INTO public.heures_chefs (perimetre, metier_id, employe_id, remplacant_id, maj_par) VALUES (_perimetre, _metier, _employe, _remplacant, auth.uid())
      ON CONFLICT (perimetre, (coalesce(metier_id, 0))) DO UPDATE SET employe_id = EXCLUDED.employe_id, remplacant_id = EXCLUDED.remplacant_id, maj_le = now(), maj_par = auth.uid();
  END IF;
  INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'chef', _employe, jsonb_build_object('perimetre', _perimetre, 'metier', _metier, 'remplacant', _remplacant));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_telephones_decider(_ids uuid[], _confirmer boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE n integer; v_chef boolean;
BEGIN
  PERFORM public.heures_int_ecriture('heures_telephones_decider', false);
  v_chef := EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid());
  IF NOT (public.heures_int_total() OR v_chef) THEN RAISE EXCEPTION 'Réservé aux chefs, à la RH et aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF coalesce(cardinality(_ids), 0) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'De 1 à 200 téléphones'; END IF;
  IF _confirmer AND EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.id = ANY (_ids) AND NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = i.employe_id AND e.actif)) THEN
    RAISE EXCEPTION 'Une de ces personnes n''est pas reliée à une fiche salarié : la relier d''abord dans Disponibilités intervenants'; END IF;
  -- On ne confirme pas son propre téléphone.
  IF EXISTS (SELECT 1 FROM public.dispos_intervenants i JOIN public.employes e ON e.id = i.employe_id WHERE i.id = ANY (_ids) AND e.profile_id = auth.uid()) AND NOT public.heures_int_total() THEN RAISE EXCEPTION 'Votre propre téléphone est à confirmer par un autre' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le)
    SELECT i.id, i.jeton_hash, CASE WHEN _confirmer THEN 'confirme' ELSE 'refuse' END, auth.uid(), now() FROM public.dispos_intervenants i WHERE i.id = ANY (_ids) AND i.actif AND i.jeton_hash IS NOT NULL
    ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = EXCLUDED.statut, decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO public.heures_journal (par, action, detail) VALUES (auth.uid(), CASE WHEN _confirmer THEN 'telephone_confirme' ELSE 'telephone_refuse' END, jsonb_build_object('intervenants', to_jsonb(_ids), 'nb', n));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_option_definir(_cle text, _valeur text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_option_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  UPDATE public.heures_options SET valeur = _valeur, maj_le = now(), maj_par = auth.uid() WHERE cle = _cle;
  IF NOT FOUND THEN RAISE EXCEPTION 'Réglage inconnu'; END IF;
  INSERT INTO public.heures_journal (par, action, detail) VALUES (auth.uid(), 'option', jsonb_build_object('cle', _cle, 'valeur', _valeur));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_regime_definir(_employe uuid, _regime text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_regime_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.heures_regimes (employe_id, regime, maj_par) VALUES (_employe, _regime, auth.uid()) ON CONFLICT (employe_id) DO UPDATE SET regime = EXCLUDED.regime, maj_le = now(), maj_par = auth.uid();
  INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'regime', _employe, jsonb_build_object('regime', _regime));
END $f$;

-- Le mois, pour la RH et les administrateurs : semaines entières autour du mois, pour les heures supplémentaires. Aucun taux.
CREATE FUNCTION public.heures_mois_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date; du date; au date; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  du := date_trunc('week', m)::date; au := date_trunc('week', f)::date + 6;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_toutes t WHERE t.jour BETWEEN du AND au),
    p AS MATERIALIZED (SELECT * FROM public.heures_int_prevu(m, least(f, v_auj)) q WHERE q.code IS NULL),
    q AS (SELECT l.employe_id FROM l UNION SELECT p.employe_id FROM p)
    SELECT jsonb_build_object('mois', m, 'du', m, 'au', f, 'aujourdhui', v_auj, 'arrete', (SELECT jsonb_build_object('le', z.arrete_le, 'par', public.heures_int_nom(z.arrete_par)) FROM public.heures_mois z WHERE z.mois = m AND z.arrete),
      'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'contrat', e.type_contrat, 'regime_connu', EXISTS (SELECT 1 FROM public.heures_regimes g WHERE g.employe_id = e.id),
        'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', l.jour, 'affaire', a.numero, 'code', l.code, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit), 'statut', l.statut) ORDER BY l.jour, l.debut), '[]'::jsonb) FROM l LEFT JOIN public.affaires a ON a.id = l.affaire_id WHERE l.employe_id = e.id),
        'repas', (SELECT coalesce(jsonb_agg(j.jour ORDER BY j.jour), '[]'::jsonb) FROM public.heures_journees j WHERE j.employe_id = e.id AND j.jour BETWEEN m AND f AND j.repas_non_fourni),
        'manques', (SELECT coalesce(jsonb_agg(DISTINCT p.jour), '[]'::jsonb) FROM p WHERE p.employe_id = e.id AND NOT EXISTS (SELECT 1 FROM l WHERE l.employe_id = e.id AND l.jour = p.jour))) ORDER BY e.nom, e.prenom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.employe_id);
END $f$;

-- L'année des permanents annualisés : heures validées par semaine, jours d'absence. Le calcul (1 607 h, 46 h, repos) se fait dans src/lib/regles-heures.ts.
CREATE FUNCTION public.heures_annee_lire(_an integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE du date; au date;
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF _an IS NULL OR _an NOT BETWEEN 2026 AND 2100 THEN RAISE EXCEPTION 'Année invalide'; END IF;
  du := make_date(_an, 1, 1); au := make_date(_an, 12, 31);
  RETURN jsonb_build_object('an', _an, 'personnes', (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'entree', e.date_entree, 'sortie', e.date_sortie,
      'semaines', (SELECT coalesce(jsonb_object_agg(z.s, trim_scale(z.h)), '{}'::jsonb) FROM (SELECT date_trunc('week', t.jour)::date AS s, sum(t.heures) AS h FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut = 'valide' AND t.jour BETWEEN du AND au GROUP BY 1) z),
      'absences', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', t.jour, 'code', t.code) ORDER BY t.jour), '[]'::jsonb) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut = 'valide' AND t.code IN ('conge','maladie') AND t.jour BETWEEN du AND au),
      'a_valider', (SELECT count(*) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut <> 'valide' AND t.jour BETWEEN du AND au)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e JOIN public.heures_regimes r ON r.employe_id = e.id AND r.regime = 'annualise' WHERE e.fusionne_dans IS NULL));
END $f$;

CREATE FUNCTION public.heures_mois_arreter(_mois date, _arreter boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE m date := date_trunc('month', _mois)::date; n integer;
BEGIN
  PERFORM public.heures_int_ecriture('heures_mois_arreter', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL OR m > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Mois à venir'; END IF;
  IF _arreter THEN
    SELECT count(*) INTO n FROM public.heures_int_toutes l WHERE l.jour >= m AND l.jour < (m + interval '1 month')::date AND l.statut <> 'valide';
    IF n > 0 THEN RAISE EXCEPTION 'Il reste % ligne(s) à valider ou à corriger dans ce mois', n; END IF;
  END IF;
  INSERT INTO public.heures_mois (mois, arrete, arrete_par) VALUES (m, _arreter, auth.uid()) ON CONFLICT (mois) DO UPDATE SET arrete = EXCLUDED.arrete, arrete_le = now(), arrete_par = auth.uid();
  INSERT INTO public.heures_journal (par, action, jour, detail) VALUES (auth.uid(), CASE WHEN _arreter THEN 'mois_arrete' ELSE 'mois_rouvert' END, m, '{}');
  RETURN jsonb_build_object('mois', m, 'arrete', _arreter);
END $f$;

-- 14 bis. Connecteur Claude : l'aperçu joue les gestes à blanc, la confirmation les enregistre si rien n'a bougé entre-temps.
CREATE FUNCTION public.heures_equipe_empreinte(_actions jsonb) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) > 120 THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (WITH c AS (SELECT t.employe_id, t.jour FROM jsonb_array_elements(_actions) x JOIN public.heures_int_toutes t ON t.id::text = x.value->>'id'
      UNION SELECT coalesce((x.value->>'employe_id')::uuid, public.heures_int_ma_fiche()), (x.value->>'jour')::date FROM jsonb_array_elements(_actions) x WHERE x.value->>'jour' IS NOT NULL)
    SELECT md5(auth.uid()::text || coalesce(string_agg(t.id::text || t.statut || t.maj::text, ',' ORDER BY t.id), 'vide')) FROM c JOIN public.heures_int_toutes t ON t.employe_id = c.employe_id AND t.jour = c.jour);
END $f$;

CREATE FUNCTION public.mcp_heures_equipe_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('heures_equipe_enregistrer', _p, ARRAY['mode','actions','empreinte']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF public.heures_equipe_empreinte(_p->'actions') IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.heures_equipe_enregistrer(_p->'actions', false);
  RETURN r - 'phrases' || jsonb_build_object('enregistrees', jsonb_array_length(r->'phrases'));
END $f$;

CREATE FUNCTION public.mcp_heures_moi_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('heures_moi_envoyer', _p, ARRAY['mode','jour','lignes','repas_non_fourni','mot','empreinte']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF public.heures_equipe_empreinte(jsonb_build_array(jsonb_build_object('jour', _p->>'jour'))) IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.heures_moi_envoyer((_p->>'jour')::date, _p->'lignes', coalesce((_p->>'repas_non_fourni')::boolean, false), _p->>'mot', false);
  RETURN jsonb_build_object('jour', _p->>'jour', 'total_semaine', r->'semaine'->'total');
END $f$;

-- Une seule lecture pour le connecteur, sans les champs vides (réponses courtes). Les droits sont ceux de chaque fonction.
CREATE FUNCTION public.mcp_heures_lire(_vue text, _date date DEFAULT NULL, _affaire uuid DEFAULT NULL, _recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb; d date := coalesce(_date, public.heures_int_aujourdhui());
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  r := CASE _vue WHEN 'moi' THEN public.heures_moi(d) WHEN 'jour' THEN public.heures_equipe_jour(d) WHEN 'semaine' THEN public.heures_equipe_semaine(d) WHEN 'prochaine' THEN public.heures_equipe_prochaine(_date)
    WHEN 'personnes' THEN jsonb_build_object('personnes', public.heures_equipe_personnes(d)) WHEN 'chantiers' THEN jsonb_build_object('chantiers', public.heures_chantiers(_recherche)) WHEN 'compte' THEN public.heures_equipe_compte()
    WHEN 'affaire' THEN public.heures_affaire_totaux(_affaire) WHEN 'mois' THEN public.heures_mois_lire(d) WHEN 'annee' THEN public.heures_annee_lire(extract(year FROM d)::integer) WHEN 'reglages' THEN public.heures_reglages() - 'telephones' END;
  IF r IS NULL THEN RAISE EXCEPTION 'Vue inconnue'; END IF;
  RETURN jsonb_strip_nulls(r) || jsonb_build_object('version', public.heures_module_version());
END $f$;

-- Vrai quand la partie B a ouvert les deux outils au connecteur.
CREATE FUNCTION public.mcp_heures_equipe_prete() RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $f$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%heures_equipe_enregistrer%') $f$;

-- Pour les règles d'accès de la partie B.
CREATE FUNCTION public.heures_peut_lire(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM (SELECT 1) u LEFT JOIN LATERAL public.heures_int_valideur(_employe, _jour, _affaire, _lieu, _etape) v ON true WHERE public.heures_int_droit(_employe, _affaire, v.chef, v.remplacant) IS NOT NULL) $f$;
CREATE FUNCTION public.heures_peut_valider(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.heures_int_peut_valider(_employe, _jour, _affaire, _lieu, _etape) $f$;
CREATE FUNCTION public.heures_voit_tout() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.heures_int_total() $f$;

-- 1 : partie A seule, les écrans restent fermés. 2 : partie B appliquée, le module est en service.
CREATE FUNCTION public.heures_module_version() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$ SELECT 1 $f$;

-- Requêtes courtes : la compilation à la volée coûterait plus que la requête.
ALTER FUNCTION public.heures_equipe_jour(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_semaine(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_prochaine(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_compte() SET jit TO 'off';
ALTER FUNCTION public.heures_mois_lire(date) SET jit TO 'off';
ALTER FUNCTION public.heures_moi(date) SET jit TO 'off';
ALTER FUNCTION public.mcp_heures_lire(text, date, uuid, text) SET jit TO 'off';

-- 15. Qui peut appeler quoi : le téléphone quatre fonctions, un compte les siennes, personne les fonctions internes.
DO $d$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname ~ '^heures_(int|public|moi|chantiers|equipe|affaire_totaux|reglages|chef_definir|telephones_decider|option_definir|regime_definir|annee_lire|mois|journal_fige|module_version|peut_|voit_tout)' OR p.proname IN ('equipe_demande_traiter','mcp_heures_equipe_confirme','mcp_heures_moi_confirme','mcp_heures_equipe_prete','mcp_heures_lire')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f);
    IF r.n !~ '^heures_(int_|mois_verrou|journal_fige)' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.f); END IF;
    IF r.n ~ '^heures_(public_|module_version)' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', r.f); END IF;
  END LOOP;
END $d$;

-- 16. Les quatre chefs par défaut retenus par Gabin le 28/12/2026, modifiables dans la page Réglages des heures.
INSERT INTO public.heures_chefs (perimetre, metier_id, employe_id)
SELECT c.perimetre, m.id, e.id FROM (VALUES ('atelier','peinture','TINGRY','Olivier'), ('atelier','metallerie','SZMIDT','Patrick'), ('atelier','construction','ARECCHIA','Claude'), ('terrain',NULL,'DESENCLOS','Raoul')) c(perimetre, code, nom, prenom)
JOIN public.employes e ON e.nom = c.nom AND e.prenom = c.prenom AND e.actif AND e.profile_id IS NOT NULL AND e.fusionne_dans IS NULL LEFT JOIN public.metiers m ON m.code = c.code
ON CONFLICT DO NOTHING;
