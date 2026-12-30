-- Lot 2.22, vie privée : le motif d'une absence reste entre la personne, la RH et les administrateurs. Un chef lit « absent », jamais « arrêt maladie ».
-- Cinq fonctions remplacées, plus restrictives qu'avant ; mêmes droits d'appel. La donnée enregistrée ne change pas.
CREATE OR REPLACE FUNCTION public.heures_equipe_jour(_jour date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _jour IS NULL OR _jour NOT BETWEEN public.heures_int_aujourdhui() - 400 AND public.heures_int_aujourdhui() + 60 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(_jour, _jour)),
    s AS (SELECT x.employe_id, bool_or(x.id IS NOT NULL) AS envoye FROM l x GROUP BY 1)
    SELECT jsonb_build_object('jour', _jour, 'aujourdhui', public.heures_int_aujourdhui(), 'total', public.heures_int_total(),
      'arrete', EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', _jour)::date AND m.arrete),
      'lignes', coalesce(jsonb_agg(public.heures_int_personne(l.employe_id) || jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
        'code', CASE WHEN l.code = 'maladie' AND NOT public.heures_int_total() THEN 'absent' ELSE l.code END, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
        'statut', l.statut, 'motif', l.motif, 'source', l.source, 'prevu', l.prevu, 'chef', l.chef_nom, 'chef_titre', l.chef_titre, 'droit', l.droit,
        'ailleurs', l.id IS NULL AND s.envoye, 'repas_non_fourni', coalesce(j.repas_non_fourni, false), 'mot', j.mot, 'dispo', public.heures_int_dispo(l.employe_id, _jour))
        ORDER BY a.numero NULLS LAST, l.lieu, l.employe_id), '[]'::jsonb))
    FROM l JOIN s ON s.employe_id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour
    WHERE l.droit IN ('valider','voir'));
END $$;

CREATE OR REPLACE FUNCTION public.heures_equipe_semaine(_lundi date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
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
            jsonb_build_object('jour', x.jour, 'id', x.id, 'genre', x.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'code', CASE WHEN x.code = 'maladie' AND NOT public.heures_int_total() THEN 'absent' ELSE x.code END, 'lieu', x.lieu, 'etape', x.etape,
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
END $$;

CREATE OR REPLACE FUNCTION public.heures_equipe_prochaine(_lundi date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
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
          'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.jour, 'dispo', public.heures_int_dispo(e.employe_id, j.jour), 'absence', (SELECT min(CASE WHEN p.code = 'maladie' AND NOT public.heures_int_total() THEN 'absent' ELSE p.code END) FROM p WHERE p.employe_id = e.employe_id AND p.jour = j.jour AND p.code IS NOT NULL),
            'prevu', (SELECT coalesce(jsonb_agg(DISTINCT a.numero), '[]'::jsonb) FROM p JOIN public.affaires a ON a.id = p.affaire_id WHERE p.employe_id = e.employe_id AND p.jour = j.jour)) ORDER BY j.jour) FROM j))
          ORDER BY (SELECT x.prenom || ' ' || x.nom FROM public.employes x WHERE x.id = e.employe_id)), '[]'::jsonb) FROM e)));
END $$;

CREATE OR REPLACE FUNCTION public.heures_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; v jsonb; r record; i integer := 0; t text; v_emp uuid; v_jour date; v_id uuid; v_motif text; v_qui text; v_phrases jsonb := '[]'; n_val integer := 0; n_cor integer := 0; n_dem integer := 0; n_sai integer := 0; n_equ integer := 0; n_rep integer := 0; n_ret integer := 0;
  v_ou text; h text; v_a integer; v_b integer;
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'De 1 à 120 gestes à la fois'; END IF;
  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR x IN SELECT q.value FROM jsonb_array_elements(_actions) q LOOP
    i := i + 1; t := x->>'type'; v_motif := nullif(btrim(coalesce(x->>'motif', '')), '');
    IF char_length(v_motif) > 300 THEN RAISE EXCEPTION 'Motif de 300 caractères au plus'; END IF;
    IF t IN ('valider','corriger','demander','retirer') THEN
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
    ELSIF t = 'retirer' THEN
      -- Une ligne notée par erreur (mauvaise personne, mauvais chantier) sort des totaux. Rien n'est supprimé : elle reste en base avec le motif, que la personne lit.
      IF v_motif IS NULL THEN RAISE EXCEPTION '% le % : dire pourquoi ces heures sont retirées', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET retire_le = now(), statut = 'brouillon', heures_reelles = 0, heures_nuit = 0, valide_par = NULL, valide_le = NULL, motif_rejet = NULL, saisi_par_chef = false WHERE id = r.id;
      ELSE UPDATE public.heures_hors_chantier SET retire_le = now(), statut = 'brouillon', valide_par = NULL, valide_le = NULL, motif_rejet = NULL, maj_le = clock_timestamp() WHERE id = r.id; END IF;
      n_ret := n_ret + 1; v_id := r.id; v_emp := r.employe_id; v_jour := r.jour; h := CASE WHEN r.heures > 0 THEN format('%s h, retiré', replace(trim_scale(r.heures)::text, '.', ',')) ELSE 'retiré' END;
      -- Plus aucune heure ce jour-là : la demande de repas tombe avec.
      UPDATE public.heures_journees j SET repas_non_fourni = false, maj_le = now() WHERE j.employe_id = v_emp AND j.jour = v_jour AND j.repas_non_fourni AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = v_emp AND l.jour = v_jour AND l.heures > 0);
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
    v_phrases := v_phrases || to_jsonb(format('%s, %s, %s : %s', v_qui, to_char(v_jour, 'DD/MM'), CASE WHEN v_ou = 'arrêt maladie' AND NOT public.heures_int_total() THEN 'absence' ELSE v_ou END, h));
  END LOOP;
  PERFORM set_config('app.heures_groupees', '', true);
  RETURN jsonb_build_object('validees', n_val, 'corrigees', n_cor, 'demandees', n_dem, 'saisies', n_sai, 'retirees', n_ret, 'repas', n_rep, 'equipe', n_equ, 'phrases', v_phrases);
END $$;

-- Un numéro confirmé depuis « Tous les téléphones » compte aussi comme déjà accepté.
CREATE OR REPLACE FUNCTION public.heures_telephones_reconnus() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total();
BEGIN
  PERFORM public.heures_reglages();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', d.id, 'personne', d.prenom || ' ' || d.nom, 'telephone', d.telephone, 'demande', t.statut IS NOT DISTINCT FROM 'demande', 'reliee', l.id IS NOT NULL,
      'propositions', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'sur', (r.sur OR a.le IS NOT NULL) AND (v_total OR e.profile_id IS DISTINCT FROM auth.uid()), 'pourquoi', CASE WHEN NOT v_total AND e.profile_id = auth.uid() THEN 'votre propre téléphone : un autre l''accepte' WHEN a.le IS NOT NULL THEN 'même numéro, déjà accepté le ' || to_char(a.le AT TIME ZONE 'Europe/Paris', 'DD/MM') ELSE r.pourquoi END, 'deja', r.deja)), '[]'::jsonb)
        FROM (SELECT x.* FROM public.heures_int_reconnaitre(d.id) x WHERE l.id IS NULL OR x.employe_id = l.id
          UNION ALL SELECT l.id, false, 'fiche déjà reliée, nom et portable différents', false WHERE l.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) x WHERE x.employe_id = l.id)) r
        JOIN public.employes e ON e.id = r.employe_id LEFT JOIN public.metiers m ON m.id = e.metier_principal_id
        LEFT JOIN LATERAL (SELECT max(g.le) AS le FROM public.heures_journal g WHERE e.id = l.id AND (g.action = 'telephone_relie' AND g.employe_id = l.id OR g.action = 'telephone_confirme' AND g.detail->'intervenants' ? d.id::text)) a ON true)) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, d.prenom, d.nom), '[]'::jsonb)
    FROM public.dispos_intervenants d LEFT JOIN public.heures_telephones t ON t.intervenant_id = d.id AND t.jeton_hash = d.jeton_hash LEFT JOIN public.employes l ON l.id = d.employe_id AND l.actif
    WHERE d.actif AND d.jeton_hash IS NOT NULL AND (t.statut IS NULL OR t.statut = 'demande' OR (t.statut = 'confirme' AND l.id IS NULL)));
END $$;
