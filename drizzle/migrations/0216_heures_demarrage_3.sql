-- Lot 2.22, fin : quatre fonctions du module d'heures sont remplacées (deux lectures de la 0214, la semaine d'une personne et les gestes du chef de la 0201) et un index est ajouté. Mêmes droits d'appel qu'avant.

-- La RH et les administrateurs comptent aussi leurs propres jours sans heures (signalés par « moi »).
CREATE OR REPLACE FUNCTION public.heures_manquants(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total(); v_fin date := least(_au, public.heures_int_fini());
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 62 THEN RAISE EXCEPTION 'Période de 62 jours au plus'; END IF;
  RETURN (WITH a AS MATERIALIZED (SELECT x.*, v.chef, v.remplacant, v.nom AS chef_nom FROM public.heures_int_attendus(_du, v_fin) x
      LEFT JOIN LATERAL (SELECT p.affaire_id, p.lieu, p.etape FROM public.heures_int_prevu(x.jour, x.jour, x.employe_id) p WHERE x.au_planning AND p.code IS NULL LIMIT 1) p ON true
      LEFT JOIN LATERAL public.heures_int_valideur(x.employe_id, x.jour, p.affaire_id, p.lieu, p.etape) v ON true),
    q AS (SELECT a.employe_id, jsonb_agg(a.jour ORDER BY a.jour) AS jours, max(a.chef_nom) AS chef FROM a WHERE v_total OR auth.uid() IN (a.chef, a.remplacant) GROUP BY 1)
    SELECT jsonb_build_object('du', _du, 'au', _au, 'jusqu_au', v_fin, 'total', v_total, 'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('jours', q.jours, 'chef', q.chef, 'matricule', CASE WHEN v_total THEN e.matricule_silae END,
        'moi', e.profile_id IS NOT DISTINCT FROM auth.uid(), 'compte', e.profile_id IS NOT NULL, 'telephone', coalesce(i.telephone, public.heures_int_portable(e.mobile), public.heures_int_portable(e.telephone)),
        'acces', CASE WHEN t.statut = 'confirme' THEN 'ouvert' WHEN t.statut = 'demande' THEN 'en_attente' WHEN e.profile_id IS NOT NULL THEN 'compte' ELSE 'jamais' END) ORDER BY e.prenom, e.nom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.employe_id
    LEFT JOIN LATERAL (SELECT d.* FROM public.dispos_intervenants d WHERE d.employe_id = e.id AND d.actif ORDER BY d.jeton_hash IS NOT NULL DESC, d.cree_le DESC LIMIT 1) i ON true
    LEFT JOIN public.heures_telephones t ON t.intervenant_id = i.id AND t.jeton_hash = i.jeton_hash
    -- La RH et les administrateurs se voient aussi : sans cela, leur propre mois paraîtrait complet.
    WHERE v_total OR e.profile_id IS DISTINCT FROM auth.uid());
END $$;

-- Le téléphone du chef lui-même n'est jamais « reconnu » pour lui : il ne bloque plus l'acceptation des autres.
-- Même numéro, même fiche, déjà accepté une fois : reconnu (nouveau téléphone, navigateur vidé, icône posée sur l'écran d'accueil d'un iPhone).
CREATE OR REPLACE FUNCTION public.heures_telephones_reconnus() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total();
BEGIN
  PERFORM public.heures_reglages();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', d.id, 'personne', d.prenom || ' ' || d.nom, 'telephone', d.telephone, 'demande', t.statut IS NOT DISTINCT FROM 'demande', 'reliee', l.id IS NOT NULL,
      'propositions', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'sur', (r.sur OR a.le IS NOT NULL) AND (v_total OR e.profile_id IS DISTINCT FROM auth.uid()), 'pourquoi', CASE WHEN NOT v_total AND e.profile_id = auth.uid() THEN 'votre propre téléphone : un autre l''accepte' WHEN a.le IS NOT NULL THEN 'même numéro, déjà accepté le ' || to_char(a.le AT TIME ZONE 'Europe/Paris', 'DD/MM') ELSE r.pourquoi END, 'deja', r.deja)), '[]'::jsonb)
        FROM (SELECT x.* FROM public.heures_int_reconnaitre(d.id) x WHERE l.id IS NULL OR x.employe_id = l.id
          UNION ALL SELECT l.id, false, 'fiche déjà reliée, nom et portable différents', false WHERE l.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) x WHERE x.employe_id = l.id)) r
        JOIN public.employes e ON e.id = r.employe_id LEFT JOIN public.metiers m ON m.id = e.metier_principal_id
        LEFT JOIN LATERAL (SELECT max(g.le) AS le FROM public.heures_journal g WHERE g.action = 'telephone_relie' AND g.employe_id = l.id AND e.id = l.id) a ON true)) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, d.prenom, d.nom), '[]'::jsonb)
    FROM public.dispos_intervenants d LEFT JOIN public.heures_telephones t ON t.intervenant_id = d.id AND t.jeton_hash = d.jeton_hash LEFT JOIN public.employes l ON l.id = d.employe_id AND l.actif
    WHERE d.actif AND d.jeton_hash IS NOT NULL AND (t.statut IS NULL OR t.statut = 'demande' OR (t.statut = 'confirme' AND l.id IS NULL)));
END $$;

-- Un geste de plus pour le chef qui valide, la RH et les administrateurs : « retirer ». Le reste de la fonction est celui de la 0201, mot pour mot.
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
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET retire_le = now(), statut = 'brouillon', heures_reelles = 0, heures_nuit = 0, valide_par = NULL, valide_le = NULL, motif_rejet = NULL WHERE id = r.id;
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
    v_phrases := v_phrases || to_jsonb(format('%s, %s, %s : %s', v_qui, to_char(v_jour, 'DD/MM'), v_ou, h));
  END LOOP;
  PERFORM set_config('app.heures_groupees', '', true);
  RETURN jsonb_build_object('validees', n_val, 'corrigees', n_cor, 'demandees', n_dem, 'saisies', n_sai, 'retirees', n_ret, 'repas', n_rep, 'equipe', n_equ, 'phrases', v_phrases);
END $$;

-- La semaine d'une personne dit aussi ce qui a été changé après son envoi (« suivi »). Le reste est inchangé.
CREATE OR REPLACE FUNCTION public.heures_int_semaine(_employe uuid, _jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH b AS (SELECT date_trunc('week', _jour)::date AS lundi, public.heures_int_aujourdhui() AS auj),
  l AS (SELECT x.*, a.numero, a.nom FROM b, public.heures_int_lignes(b.lundi, b.lundi + 6, _employe) x LEFT JOIN public.affaires a ON a.id = x.affaire_id)
  SELECT jsonb_build_object('lundi', b.lundi, 'aujourdhui', b.auj,
    'total', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM l WHERE l.statut IN ('soumis','valide')),
    'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.d::date, 'ferme', j.d::date > b.auj OR j.d::date < b.auj - 45 OR EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', j.d)::date AND m.arrete),
        'repas_non_fourni', coalesce(w.repas_non_fourni, false), 'mot', w.mot, 'envoye_le', w.envoye_le,
        -- Ce qu'un chef ou la RH a changé depuis l'envoi : la personne le voit, avec la raison.
        'suivi', coalesce((SELECT jsonb_agg(jsonb_build_object('geste', g.action, 'ou', g.detail->>'ou', 'effet', g.detail->>'effet', 'motif', g.detail->>'motif', 'par', public.heures_int_nom(g.par)) ORDER BY g.id)
          FROM public.heures_journal g WHERE g.employe_id = _employe AND g.jour = j.d::date AND g.action IN ('corriger', 'saisir', 'retirer') AND (w.envoye_le IS NULL OR g.le > w.envoye_le)), '[]'::jsonb),
        'lignes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
            'statut', l.statut, 'motif', CASE WHEN l.statut = 'rejete' THEN l.motif END, 'chef', l.chef_nom) ORDER BY l.debut NULLS LAST, l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NOT NULL), '[]'::jsonb),
        'prevu', coalesce((SELECT jsonb_agg(jsonb_build_object('affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'chef', l.chef_nom) || coalesce(l.prevu, '{}'::jsonb) ORDER BY l.prevu->>'debut', l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NULL), '[]'::jsonb)) ORDER BY j.d)
      FROM generate_series(b.lundi, b.lundi + 6, interval '1 day') j(d) LEFT JOIN public.heures_journees w ON w.employe_id = _employe AND w.jour = j.d::date))
  FROM b $$;
CREATE INDEX IF NOT EXISTS heures_journal_personne_jour ON public.heures_journal (employe_id, jour) WHERE employe_id IS NOT NULL;
