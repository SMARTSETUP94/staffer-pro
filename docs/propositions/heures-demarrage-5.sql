-- Lot 2.22, absences et téléphones : une fonction ajoutée, quatre lectures remplacées, mêmes droits d'appel. Aucune donnée touchée.

-- Congés et arrêts posés dans « Absences » et validés, jours ouvrés seulement. Ils comptent tout seuls : la personne absente n'a rien à envoyer.
-- Une heure ou un motif noté ce jour-là l'emporte. Une demi-journée posée laisse la place aux heures de l'autre moitié. Une formation n'est pas ici : ses heures restent à noter.
CREATE OR REPLACE FUNCTION public.heures_int_absences(_du date, _au date, _employe uuid DEFAULT NULL) RETURNS TABLE(employe_id uuid, jour date, code text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT DISTINCT ON (b.employe_id, d.jour) b.employe_id, d.jour, CASE b.type::text WHEN 'arret_maladie' THEN 'maladie' ELSE 'conge' END
  FROM public.absences b, LATERAL (SELECT g::date AS jour FROM generate_series(greatest(b.date_debut, _du, public.heures_int_debut())::timestamp, least(b.date_fin, _au)::timestamp, interval '1 day') g) d
  WHERE b.valide AND b.type::text <> 'formation' AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe)
    AND extract(isodow FROM d.jour) < 6 AND NOT public.rh_int_ferie(d.jour)
    AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = b.employe_id AND h.jour = d.jour AND (h.code IS NOT NULL OR coalesce(b.demi_journee::text, 'JOURNEE') = 'JOURNEE'))
  ORDER BY b.employe_id, d.jour, b.type::text = 'arret_maladie' DESC $$;
REVOKE ALL ON FUNCTION public.heures_int_absences(date, date, uuid) FROM PUBLIC, anon, authenticated;

-- Jours attendus : une formation ou une demi-journée d'absence laisse des heures à noter.
CREATE OR REPLACE FUNCTION public.heures_int_attendus(_du date, _au date, _employe uuid DEFAULT NULL) RETURNS TABLE(employe_id uuid, jour date, au_planning boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH p AS (SELECT q.employe_id, q.jour, q.code FROM public.heures_int_prevu(greatest(_du, public.heures_int_debut()), _au, _employe) q),
  t AS (SELECT DISTINCT p.employe_id, p.jour, true AS pl FROM p WHERE p.code IS NULL
    UNION ALL
    SELECT e.id, d::date, false FROM public.employes e, generate_series(greatest(_du, public.heures_int_debut(), coalesce(e.date_entree, _du))::timestamp, least(_au, coalesce(e.date_sortie, _au))::timestamp, interval '1 day') d
      WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND (_employe IS NULL OR e.id = _employe)
        AND public.heures_int_regime(e.id) IN ('annualise', 'permanent', 'horaire') AND NOT (e.forfait AND NOT EXISTS (SELECT 1 FROM public.heures_regimes r WHERE r.employe_id = e.id)) AND extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d::date))
  SELECT t.employe_id, t.jour, bool_or(t.pl) FROM t JOIN public.employes e ON e.id = t.employe_id AND e.actif AND e.fusionne_dans IS NULL
    WHERE NOT EXISTS (SELECT 1 FROM public.absences b WHERE b.employe_id = t.employe_id AND b.valide AND t.jour BETWEEN b.date_debut AND b.date_fin AND b.type::text <> 'formation' AND coalesce(b.demi_journee::text, 'JOURNEE') = 'JOURNEE')
      AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = t.employe_id AND h.jour = t.jour)
    GROUP BY 1, 2 $$;

-- Le mois et l'année, avec les absences posées (« posee »).
CREATE OR REPLACE FUNCTION public.heures_mois_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date; du date; au date; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  du := date_trunc('week', m)::date; au := date_trunc('week', f)::date + 6;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_toutes t WHERE t.jour BETWEEN du AND au),
    p AS MATERIALIZED (SELECT * FROM public.heures_int_prevu(m, least(f, v_auj)) q WHERE q.code IS NULL),
    b AS MATERIALIZED (SELECT * FROM public.heures_int_absences(m, f)),
    q AS (SELECT l.employe_id FROM l UNION SELECT p.employe_id FROM p UNION SELECT b.employe_id FROM b)
    SELECT jsonb_build_object('mois', m, 'du', m, 'au', f, 'aujourdhui', v_auj, 'arrete', (SELECT jsonb_build_object('le', z.arrete_le, 'par', public.heures_int_nom(z.arrete_par)) FROM public.heures_mois z WHERE z.mois = m AND z.arrete),
      'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'contrat', e.type_contrat, 'regime_connu', EXISTS (SELECT 1 FROM public.heures_regimes g WHERE g.employe_id = e.id),
        'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', l.jour, 'affaire', a.numero, 'code', l.code, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit), 'statut', l.statut) ORDER BY l.jour, l.debut), '[]'::jsonb) FROM l LEFT JOIN public.affaires a ON a.id = l.affaire_id WHERE l.employe_id = e.id)
          || (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', b.jour, 'affaire', NULL, 'code', b.code, 'heures', 0, 'nuit', 0, 'statut', 'valide', 'posee', true) ORDER BY b.jour), '[]'::jsonb) FROM b WHERE b.employe_id = e.id),
        'repas', (SELECT coalesce(jsonb_agg(j.jour ORDER BY j.jour), '[]'::jsonb) FROM public.heures_journees j WHERE j.employe_id = e.id AND j.jour BETWEEN m AND f AND j.repas_non_fourni),
        'manques', (SELECT coalesce(jsonb_agg(DISTINCT p.jour), '[]'::jsonb) FROM p WHERE p.employe_id = e.id AND NOT EXISTS (SELECT 1 FROM l WHERE l.employe_id = e.id AND l.jour = p.jour))) ORDER BY e.nom, e.prenom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.employe_id);
END $$;
CREATE OR REPLACE FUNCTION public.heures_annee_lire(_an integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE du date; au date;
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF _an IS NULL OR _an NOT BETWEEN 2026 AND 2100 THEN RAISE EXCEPTION 'Année invalide'; END IF;
  du := make_date(_an, 1, 1); au := make_date(_an, 12, 31);
  RETURN jsonb_build_object('an', _an, 'personnes', (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'entree', e.date_entree, 'sortie', e.date_sortie,
      'semaines', (SELECT coalesce(jsonb_object_agg(z.s, trim_scale(z.h)), '{}'::jsonb) FROM (SELECT date_trunc('week', t.jour)::date AS s, sum(t.heures) AS h FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut = 'valide' AND t.jour BETWEEN du AND au GROUP BY 1) z),
      'absences', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', t.jour, 'code', t.code) ORDER BY t.jour), '[]'::jsonb) FROM (SELECT h.jour, h.code FROM public.heures_int_toutes h WHERE h.employe_id = e.id AND h.statut = 'valide' AND h.code IN ('conge','maladie') AND h.jour BETWEEN du AND au
          UNION ALL SELECT b.jour, b.code FROM public.heures_int_absences(du, au, e.id) b) t),
      'a_valider', (SELECT count(*) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut <> 'valide' AND t.jour BETWEEN du AND au)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e JOIN public.heures_regimes r ON r.employe_id = e.id AND r.regime = 'annualise' WHERE e.fusionne_dans IS NULL));
END $$;

-- Un téléphone refusé depuis (perdu, prêté) n'est plus proposé comme « déjà accepté ».
CREATE OR REPLACE FUNCTION public.heures_telephones_reconnus() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total();
BEGIN
  PERFORM public.heures_reglages();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', d.id, 'personne', d.prenom || ' ' || d.nom, 'telephone', d.telephone, 'demande', t.statut IS NOT DISTINCT FROM 'demande', 'reliee', l.id IS NOT NULL,
      'propositions', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'sur', (r.sur OR a.le IS NOT NULL) AND (v_total OR e.profile_id IS DISTINCT FROM auth.uid()), 'pourquoi', CASE WHEN NOT v_total AND e.profile_id = auth.uid() THEN 'votre propre téléphone : un autre l''accepte' WHEN a.le IS NOT NULL THEN 'même numéro, déjà accepté le ' || to_char(a.le AT TIME ZONE 'Europe/Paris', 'DD/MM') ELSE r.pourquoi END, 'deja', r.deja)), '[]'::jsonb)
        FROM (SELECT x.* FROM public.heures_int_reconnaitre(d.id) x WHERE l.id IS NULL OR x.employe_id = l.id
          UNION ALL SELECT l.id, false, 'fiche déjà reliée, nom et portable différents', false WHERE l.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) x WHERE x.employe_id = l.id)) r
        JOIN public.employes e ON e.id = r.employe_id LEFT JOIN public.metiers m ON m.id = e.metier_principal_id
        LEFT JOIN LATERAL (SELECT max(g.le) AS le FROM public.heures_journal g WHERE e.id = l.id AND NOT EXISTS (SELECT 1 FROM public.heures_journal z WHERE z.action = 'telephone_refuse' AND z.detail->'intervenants' ? d.id::text AND z.id > g.id) AND (g.action = 'telephone_relie' AND g.employe_id = l.id OR g.action = 'telephone_confirme' AND g.detail->'intervenants' ? d.id::text)) a ON true)) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, d.prenom, d.nom), '[]'::jsonb)
    FROM public.dispos_intervenants d LEFT JOIN public.heures_telephones t ON t.intervenant_id = d.id AND t.jeton_hash = d.jeton_hash LEFT JOIN public.employes l ON l.id = d.employe_id AND l.actif
    WHERE d.actif AND d.jeton_hash IS NOT NULL AND (t.statut IS NULL OR t.statut = 'demande' OR (t.statut = 'confirme' AND l.id IS NULL)));
END $$;
