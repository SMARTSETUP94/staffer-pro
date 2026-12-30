-- Lot 2.22, correctif d'une ligne après heures-demarrage-7 : « public.maintenant() » n'existe pas dans la base,
-- toute saisie d'heures par un chef échouait. L'heure s'écrit comme dans le geste « retirer » de la même fonction.
-- Une seule fonction remplacée, mêmes signature et droits. Aucune donnée touchée.
CREATE OR REPLACE FUNCTION public.heures_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; v jsonb; r record; i integer := 0; t text; v_emp uuid; v_jour date; v_id uuid; v_motif text; v_qui text; v_phrases jsonb := '[]'; n_val integer := 0; n_cor integer := 0; n_dem integer := 0; n_sai integer := 0; n_equ integer := 0; n_rep integer := 0; n_ret integer := 0;
  v_ou text; h text; v_touches text[] := '{}'; v_saisis text[] := '{}'; k record;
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
      n_cor := n_cor + 1; v_emp := r.employe_id; v_jour := r.jour; v_touches := v_touches || (v_emp || '|' || v_jour);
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
      SELECT s.id INTO v_id FROM public.heures_saisies s WHERE v->>'code' IS NULL AND s.employe_id = v_emp AND s.date = v_jour AND s.affaire_id = (v->>'affaire_id')::uuid AND s.statut::text = 'brouillon' ORDER BY s.created_at LIMIT 1;
      v_id := public.heures_int_ecrire(v_emp, v_jour, v, v_id, 'valide', 'chef');
      -- Des heures notées par le chef remplacent un « pas travaillé » : la ligne sort des écrans et reste en base.
      IF (v->>'heures')::numeric > 0 THEN UPDATE public.heures_hors_chantier SET retire_le = now(), statut = 'brouillon', valide_par = NULL, valide_le = NULL, motif_rejet = NULL, maj_le = clock_timestamp() WHERE employe_id = v_emp AND jour = v_jour AND code = 'non_travaille' AND retire_le IS NULL; END IF;
      INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, source) VALUES (v_emp, v_jour, coalesce((x->>'repas_non_fourni')::boolean, false), 'chef')
        ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = coalesce((x->>'repas_non_fourni')::boolean, heures_journees.repas_non_fourni), maj_le = now();
      n_sai := n_sai + 1; r := NULL; v_touches := v_touches || (v_emp || '|' || v_jour); v_saisis := v_saisis || (v_emp || '|' || v_jour); v_ou := coalesce(v->>'numero', CASE v->>'code' WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' WHEN 'conge' THEN 'congé' WHEN 'maladie' THEN 'arrêt maladie' ELSE 'pas travaillé' END);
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
  -- Deux lignes au même moment : la même heure serait payée deux fois. Vérifié une fois toute la feuille écrite : une matinée raccourcie laisse la place à l'après-midi, quel que soit l'ordre des gestes.
  SELECT e.prenom || ' ' || e.nom AS qui, t.jour, CASE WHEN z.avant THEN x.texte ELSE y.texte END AS l1, CASE WHEN z.avant THEN y.texte ELSE x.texte END AS l2 INTO k FROM (SELECT DISTINCT split_part(z, '|', 1)::uuid AS emp, split_part(z, '|', 2)::date AS jour FROM unnest(v_touches) z) t
    JOIN public.employes e ON e.id = t.emp JOIN LATERAL public.heures_int_creneaux(t.emp, t.jour) x ON x.jour = t.jour JOIN LATERAL public.heures_int_creneaux(t.emp, t.jour) y ON y.id <> x.id AND y.creneau && x.creneau,
    LATERAL (SELECT (lower(x.creneau), x.texte) <= (lower(y.creneau), y.texte) AS avant) z ORDER BY 1, 2, 3, 4 LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION '% le % : deux lignes se chevauchent, % et %', k.qui, to_char(k.jour, 'DD/MM'), k.l1, k.l2; END IF;
  -- Une seule absence par jour, et « pas travaillé » ne va pas avec des heures : sinon la même journée compterait deux fois.
  SELECT e.prenom || ' ' || e.nom AS qui, t.jour, z.n INTO k FROM (SELECT DISTINCT split_part(z, '|', 1)::uuid AS emp, split_part(z, '|', 2)::date AS jour FROM unnest(v_saisis) z) t JOIN public.employes e ON e.id = t.emp
    JOIN LATERAL (SELECT count(*) FILTER (WHERE l.code IN ('conge','maladie','non_travaille')) AS n, bool_or(l.code = 'non_travaille') AND bool_or(l.heures > 0) AS contraire FROM public.heures_int_toutes l WHERE l.employe_id = t.emp AND l.jour = t.jour) z ON z.n > 1 OR z.contraire ORDER BY 1, 2 LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION '% le % : %', k.qui, to_char(k.jour, 'DD/MM'), CASE WHEN k.n > 1 THEN 'une absence est déjà notée ce jour-là' ELSE 'des heures sont déjà notées ce jour-là' END; END IF;
  PERFORM set_config('app.heures_groupees', '', true);
  RETURN jsonb_build_object('validees', n_val, 'corrigees', n_cor, 'demandees', n_dem, 'saisies', n_sai, 'retirees', n_ret, 'repas', n_rep, 'equipe', n_equ, 'phrases', v_phrases);
END $$;
