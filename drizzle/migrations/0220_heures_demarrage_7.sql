-- Lot 2.22, dernier passage : la même heure ne compte jamais deux fois, les heures des équipes entrent dans le suivi du chantier, et un intermittent hors planning qui n'envoie rien se voit.
-- Aucune donnée touchée. Deux fonctions internes gardent leur signature et leurs droits, deux vues gardent leurs colonnes ; cinq fonctions sont nouvelles, dont trois lectures ouvertes aux comptes connectés.

-- 1. Les créneaux d'une personne autour d'un jour donné, en minutes depuis minuit : la veille et le lendemain comptent aussi, une nuit déborde. Une fin avant ou égale au début est le lendemain. Aucun compte ne les appelle.
-- « 8 h », « 17 h 30 ».
CREATE OR REPLACE FUNCTION public.heures_int_heure(_t time) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT extract(hour FROM _t)::integer || ' h' || CASE WHEN extract(minute FROM _t) > 0 THEN ' ' || to_char(_t, 'MI') ELSE '' END $$;
CREATE OR REPLACE FUNCTION public.heures_int_creneaux(_employe uuid, _jour date) RETURNS TABLE(id uuid, jour date, cle text, statut text, creneau int4range, texte text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT l.id, l.jour, coalesce(l.affaire_id::text, l.code), l.statut, int4range(m.k + m.d, m.k + CASE WHEN m.f <= m.d THEN m.f + 1440 ELSE m.f END),
    format('%s (%s%s à %s)', coalesce(a.numero, CASE l.code WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' ELSE 'autre' END),
      CASE WHEN l.jour <> _jour THEN 'le ' || to_char(l.jour, 'DD/MM') || ', ' ELSE '' END, public.heures_int_heure(l.debut), public.heures_int_heure(l.fin))
  FROM public.heures_int_toutes l LEFT JOIN public.affaires a ON a.id = l.affaire_id, LATERAL (SELECT (l.jour - _jour) * 1440 AS k, extract(epoch FROM l.debut)::integer / 60 AS d, extract(epoch FROM l.fin)::integer / 60 AS f) m
  WHERE l.employe_id = _employe AND l.jour BETWEEN _jour - 1 AND _jour + 1 AND l.debut IS NOT NULL AND l.fin IS NOT NULL $$;
REVOKE ALL ON FUNCTION public.heures_int_creneaux(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.heures_int_heure(time) FROM PUBLIC, anon, authenticated;

-- 2. La feuille du chef : une correction ne peut plus empiéter sur une autre ligne, et l'ordre des gestes ne compte plus.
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
      IF (v->>'heures')::numeric > 0 THEN UPDATE public.heures_hors_chantier SET retire_le = public.maintenant(), statut = 'brouillon', valide_par = NULL, valide_le = NULL, motif_rejet = NULL, maj_le = public.maintenant() WHERE employe_id = v_emp AND jour = v_jour AND code = 'non_travaille' AND retire_le IS NULL; END IF;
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

-- 3. L'envoi de la personne : ses horaires ne passent plus par-dessus une ligne déjà validée.
CREATE OR REPLACE FUNCTION public.heures_int_envoyer(_employe uuid, _jour date, _lignes jsonb, _repas boolean, _mot text, _source text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
  -- Une ligne déjà validée, absente de l'envoi, garde son créneau : la même heure ne compte pas deux fois.
  SELECT x.texte INTO r FROM public.heures_int_creneaux(_employe, _jour) x WHERE x.jour = _jour AND x.statut = 'valide' AND EXISTS (SELECT 1 FROM unnest(plages) q WHERE q && x.creneau)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_sorties) s WHERE coalesce(s.value->>'affaire_id', s.value->>'code') = x.cle) ORDER BY lower(x.creneau) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Ces horaires chevauchent une ligne déjà validée : %. Changez-les, ou voyez avec votre chef', r.texte USING ERRCODE = '22023'; END IF;
  -- Une nuit se note une seule fois, le jour où elle commence : pas une deuxième fois le lendemain.
  SELECT x.texte INTO r FROM public.heures_int_creneaux(_employe, _jour) x WHERE x.jour <> _jour AND x.statut IN ('soumis','valide') AND EXISTS (SELECT 1 FROM unnest(plages) q WHERE q && x.creneau) ORDER BY lower(x.creneau) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Ces heures sont déjà notées : %. Une nuit se note une seule fois, le jour où elle commence', r.texte USING ERRCODE = '22023'; END IF;
  -- Une seule absence par journée, validée ou non : deux lignes compteraient deux jours pour un.
  IF (SELECT count(*) FROM jsonb_array_elements(v_sorties) s WHERE s.value->>'code' IN ('conge','maladie','non_travaille'))
    + (SELECT count(*) FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide' AND t.code IN ('conge','maladie','non_travaille') AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_sorties) s WHERE s.value->>'code' = t.code)) > 1
  THEN RAISE EXCEPTION 'Une seule absence par journée' USING ERRCODE = '22023'; END IF;
  -- « Pas travaillé » et des heures le même jour, l'un des deux déjà validé : le chef tranche.
  IF EXISTS (SELECT 1 FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide' AND CASE WHEN v_sans THEN t.heures > 0 ELSE t.code = 'non_travaille' AND v_total > 0 END)
  THEN RAISE EXCEPTION 'Cette journée est déjà validée : demander une correction à votre chef' USING ERRCODE = '22023'; END IF;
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
END $$;

-- 4. « Pas prévus, et rien reçu » : une lecture de plus.
-- Un intermittent que le planning ne connaît pas et qui n'envoie rien ne se voyait nulle part : rien n'était attendu de lui. Son chef, la RH et les administrateurs lisent maintenant son nom ; eux savent s'il a travaillé.
CREATE OR REPLACE FUNCTION public.heures_sans_nouvelles(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total(); v_moi uuid := auth.uid();
BEGIN
  IF v_moi IS NULL OR NOT public.heures_int_compte_actif(v_moi) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 62 THEN RAISE EXCEPTION 'Période de 62 jours au plus'; END IF;
  RETURN (WITH h AS MATERIALIZED (SELECT l.employe_id, max(l.jour) AS jour FROM public.heures_int_toutes l WHERE l.jour BETWEEN _du - 21 AND _du - 1 AND l.heures > 0 GROUP BY 1),
    p AS MATERIALIZED (SELECT a.employe_id, max(a.date) AS jour FROM public.assignations a WHERE a.date BETWEEN _du - 21 AND _du - 1 AND a.employe_id IS NOT NULL AND a.statut_confirmation::text <> 'refusee' GROUP BY 1),
    t AS MATERIALIZED (SELECT DISTINCT ON (i.employe_id) i.employe_id, i.telephone, k.decide_le FROM public.heures_telephones k JOIN public.dispos_intervenants i ON i.id = k.intervenant_id AND i.jeton_hash = k.jeton_hash WHERE k.statut = 'confirme' AND i.actif AND i.employe_id IS NOT NULL ORDER BY i.employe_id, k.decide_le DESC),
    -- En activité : des heures ou une journée prévue dans les trois semaines d'avant, ou un téléphone accepté depuis.
    c AS MATERIALIZED (SELECT h.employe_id FROM h UNION SELECT p.employe_id FROM p UNION SELECT t.employe_id FROM t WHERE (t.decide_le AT TIME ZONE 'Europe/Paris')::date >= _du - 21),
    q AS MATERIALIZED (SELECT e.id, v.nom AS chef FROM c JOIN public.employes e ON e.id = c.employe_id AND e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing
      LEFT JOIN LATERAL public.heures_int_valideur(e.id, _du, NULL, NULL, NULL) v ON true
      WHERE _du <= public.heures_int_fini() AND _au >= public.heures_int_debut() AND e.profile_id IS DISTINCT FROM v_moi AND (v_total OR v_moi IN (v.chef, v.remplacant))
        -- Une semaine fixe : ses jours sans heures se lisent déjà dans « il manque ».
        AND public.heures_int_regime(e.id) NOT IN ('annualise', 'permanent', 'horaire')
        AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = e.id AND l.jour BETWEEN _du AND _au)
        AND NOT EXISTS (SELECT 1 FROM public.heures_int_prevu(_du, _au, e.id)))
    SELECT jsonb_build_object('du', _du, 'au', _au, 'total', v_total, 'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('chef', q.chef, 'heures_le', h.jour, 'prevu_le', p.jour, 'compte', e.profile_id IS NOT NULL,
        'telephone', coalesce(t.telephone, public.heures_int_portable(e.mobile), public.heures_int_portable(e.telephone))) ORDER BY greatest(h.jour, p.jour) DESC NULLS LAST, e.prenom, e.nom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.id LEFT JOIN h ON h.employe_id = e.id LEFT JOIN p ON p.employe_id = e.id LEFT JOIN t ON t.employe_id = e.id);
END $$;
REVOKE ALL ON FUNCTION public.heures_sans_nouvelles(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heures_sans_nouvelles(date, date) TO authenticated, service_role;

-- 5. Les heures notées par les équipes dans le suivi du chantier (« Synthèse », planning, tableau de bord, connecteur).
-- Ces deux vues ne comptaient que les heures reliées à une affectation : celles que les équipes envoient n'y seraient jamais entrées.
-- Et elles relisaient chaque heure pour chaque ligne de devis, droits compris : avec quarante lignes notées, le planning dépassait déjà huit secondes pour un chef.
-- Une seule lecture maintenant, en heures et par métier, jamais un nom : mêmes personnes que « Heures par métier » (administrateurs, RH, bureau d'études, chef de projet et chargé d'affaires du chantier).
CREATE OR REPLACE FUNCTION public.heures_totaux_metiers() RETURNS TABLE(affaire_id uuid, devis_id uuid, metier_id integer, validees numeric, soumises numeric)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH moi AS MATERIALIZED (SELECT auth.uid() AS uid, public.heures_int_total() OR public.has_role(auth.uid(), 'bureau_etude') AS tout)
  SELECT hs.affaire_id, coalesce(a.devis_id, hs.devis_id), coalesce(a.metier_id, hs.metier_id),
    coalesce(sum(hs.heures_reelles) FILTER (WHERE hs.statut::text = 'valide'), 0), coalesce(sum(hs.heures_reelles) FILTER (WHERE hs.statut::text = 'soumis'), 0)
  FROM moi, public.heures_saisies hs JOIN public.affaires f ON f.id = hs.affaire_id LEFT JOIN public.assignations a ON a.id = hs.assignation_id
  WHERE hs.statut::text IN ('valide','soumis') AND hs.retire_le IS NULL AND (moi.tout OR moi.uid IN (f.chef_projet_id, f.charge_affaires_id))
  GROUP BY 1, 2, 3 $$;
REVOKE ALL ON FUNCTION public.heures_totaux_metiers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heures_totaux_metiers() TO authenticated, service_role;

CREATE OR REPLACE VIEW public.v_devis_consommation WITH (security_invoker = true) AS
WITH first_devis_par_metier AS (SELECT DISTINCT ON (d_1.affaire_id, dp_1.metier_id) d_1.affaire_id, dp_1.metier_id, d_1.id AS first_devis_id
    FROM public.devis d_1 JOIN public.devis_postes dp_1 ON dp_1.devis_id = d_1.id ORDER BY d_1.affaire_id, dp_1.metier_id, d_1.created_at, d_1.id),
  -- Sans devis désigné, les heures vont au premier devis du chantier qui prévoit ce métier : même règle que pour les affectations.
  reel AS (SELECT coalesce(h.devis_id, fd.first_devis_id) AS devis_id, h.metier_id, sum(h.validees) AS validees, sum(h.soumises) AS soumises
    FROM public.heures_totaux_metiers() h LEFT JOIN first_devis_par_metier fd ON fd.affaire_id = h.affaire_id AND fd.metier_id = h.metier_id GROUP BY 1, 2),
  l AS (SELECT d.id AS devis_id, d.affaire_id, d.numero AS devis_numero, m.id AS metier_id, m.libelle AS metier, m.couleur, m.ordre, dp.heures_prevues,
      coalesce((SELECT sum(a.heures) FROM public.assignations a LEFT JOIN first_devis_par_metier fd ON fd.affaire_id = a.affaire_id AND fd.metier_id = a.metier_id
        WHERE a.metier_id = m.id AND (a.devis_id = d.id OR (a.devis_id IS NULL AND a.affaire_id = d.affaire_id AND fd.first_devis_id = d.id))), 0::numeric) AS assignees,
      coalesce(r.validees, 0::numeric) AS validees, coalesce(r.soumises, 0::numeric) AS soumises
    FROM public.devis d JOIN public.devis_postes dp ON dp.devis_id = d.id JOIN public.metiers m ON m.id = dp.metier_id LEFT JOIN reel r ON r.devis_id = d.id AND r.metier_id = m.id)
SELECT l.devis_id, l.affaire_id, l.devis_numero, l.metier_id, l.metier, l.couleur, l.ordre, l.heures_prevues,
  l.assignees AS heures_assignees, l.validees AS heures_reelles_validees, l.soumises AS heures_reelles_soumises,
  l.heures_prevues - l.assignees AS heures_restantes, l.heures_prevues - l.validees AS heures_restantes_vs_validees,
  CASE WHEN l.heures_prevues = 0::numeric THEN 0::numeric ELSE round(l.assignees / l.heures_prevues * 100::numeric, 1) END AS pct_consomme,
  CASE WHEN l.heures_prevues = 0::numeric THEN 0::numeric ELSE round(l.validees / l.heures_prevues * 100::numeric, 1) END AS pct_consomme_reel
FROM l;

CREATE OR REPLACE VIEW public.v_affaire_consommation WITH (security_invoker = true) AS
SELECT aff.id AS affaire_id, aff.numero, aff.nom,
  coalesce((SELECT sum(dp.heures_prevues) FROM public.devis d JOIN public.devis_postes dp ON dp.devis_id = d.id WHERE d.affaire_id = aff.id), 0::numeric) AS total_heures_prevues,
  coalesce((SELECT sum(a.heures) FROM public.assignations a WHERE a.affaire_id = aff.id), 0::numeric) AS total_heures_assignees,
  coalesce(r.validees, 0::numeric) AS total_heures_reelles_validees, coalesce(r.soumises, 0::numeric) AS total_heures_reelles_soumises
FROM public.affaires aff LEFT JOIN (SELECT h.affaire_id, sum(h.validees) AS validees, sum(h.soumises) AS soumises FROM public.heures_totaux_metiers() h GROUP BY 1) r ON r.affaire_id = aff.id;

-- 6. Le détail du mois, une ligne par personne, par jour et par chantier : ce que donnait l'export de ProGBat. Des heures seulement, réservé à la RH et aux administrateurs.
CREATE OR REPLACE FUNCTION public.heures_mois_detail(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN (WITH l AS (SELECT t.employe_id, t.jour, t.affaire_id, t.code, t.lieu, t.etape, t.debut, t.fin, t.pause, t.heures, t.nuit, t.statut, t.valide_par, false AS posee, 1::numeric AS part FROM public.heures_int_toutes t WHERE t.jour BETWEEN m AND f
      UNION ALL SELECT b.employe_id, b.jour, NULL, b.code, NULL, NULL, NULL, NULL, 0, 0, 0, 'valide', NULL, true, b.part FROM public.heures_int_absences(m, f) b)
    SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'matricule', e.matricule_silae, 'nom', e.nom, 'prenom', e.prenom, 'metier', t.libelle, 'regime', public.heures_int_regime(e.id), 'jour', l.jour, 'affaire', a.numero, 'chantier', a.nom, 'code', l.code,
        'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit), 'statut', l.statut, 'valide_par', public.heures_int_nom(l.valide_par),
        'posee', l.posee, 'part', l.part, 'repas', coalesce(j.repas_non_fourni, false)) ORDER BY e.nom, e.prenom, e.id, l.jour, l.debut NULLS LAST, a.numero), '[]'::jsonb)
    FROM l JOIN public.employes e ON e.id = l.employe_id LEFT JOIN public.metiers t ON t.id = e.metier_principal_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour);
END $$;
REVOKE ALL ON FUNCTION public.heures_mois_detail(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heures_mois_detail(date) TO authenticated, service_role;
