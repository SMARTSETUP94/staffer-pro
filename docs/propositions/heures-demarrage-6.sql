-- Lot 2.22, demi-journées d'absence : une demi-journée posée compte 0,5, et ne disparaît plus quand l'autre moitié est notée à l'atelier, au bureau ou à l'école.
-- La lecture interne de la 0218 rend une colonne de plus (« part ») : elle est recréée. Aucun compte ne peut l'appeler. Aucune donnée touchée.
DROP FUNCTION public.heures_int_absences(date, date, uuid);
CREATE FUNCTION public.heures_int_absences(_du date, _au date, _employe uuid DEFAULT NULL) RETURNS TABLE(employe_id uuid, jour date, code text, part numeric)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH a AS (SELECT b.employe_id, d.jour, CASE b.type::text WHEN 'arret_maladie' THEN 'maladie' ELSE 'conge' END AS code, coalesce(b.demi_journee::text, 'JOURNEE') AS moitie
      FROM public.absences b, LATERAL (SELECT g::date AS jour FROM generate_series(greatest(b.date_debut, _du, public.heures_int_debut())::timestamp, least(b.date_fin, _au)::timestamp, interval '1 day') g) d
      WHERE b.valide AND b.type::text <> 'formation' AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe)
        AND extract(isodow FROM d.jour) < 6 AND NOT public.rh_int_ferie(d.jour)
        -- Un congé, un arrêt ou « pas travaillé » noté ce jour-là l'emporte ; des heures aussi, sauf si seule une moitié est posée.
        AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = b.employe_id AND h.jour = d.jour AND (h.code IN ('conge','maladie','non_travaille') OR coalesce(b.demi_journee::text, 'JOURNEE') = 'JOURNEE'))),
    z AS (SELECT a.*, bool_or(a.moitie = 'JOURNEE') OVER (PARTITION BY a.employe_id, a.jour) AS pleine FROM a)
  SELECT DISTINCT ON (z.employe_id, z.jour, z.moitie) z.employe_id, z.jour, z.code, CASE WHEN z.moitie = 'JOURNEE' THEN 1 ELSE 0.5 END
  FROM z WHERE z.moitie = 'JOURNEE' OR NOT z.pleine ORDER BY z.employe_id, z.jour, z.moitie, z.code = 'maladie' DESC $$;
REVOKE ALL ON FUNCTION public.heures_int_absences(date, date, uuid) FROM PUBLIC, anon, authenticated;

-- Le mois et l'année rendent la part de journée.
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
          || (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', b.jour, 'affaire', NULL, 'code', b.code, 'heures', 0, 'nuit', 0, 'statut', 'valide', 'posee', true, 'part', b.part) ORDER BY b.jour), '[]'::jsonb) FROM b WHERE b.employe_id = e.id),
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
      'absences', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', t.jour, 'code', t.code, 'part', t.part) ORDER BY t.jour), '[]'::jsonb) FROM (SELECT h.jour, h.code, CASE WHEN EXISTS (SELECT 1 FROM public.heures_int_toutes w WHERE w.employe_id = h.employe_id AND w.jour = h.jour AND w.statut = 'valide' AND w.heures > 0) THEN 0.5 ELSE 1 END AS part FROM public.heures_int_toutes h WHERE h.employe_id = e.id AND h.statut = 'valide' AND h.code IN ('conge','maladie') AND h.jour BETWEEN du AND au
          UNION ALL SELECT b.jour, b.code, b.part FROM public.heures_int_absences(du, au, e.id) b) t),
      'a_valider', (SELECT count(*) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut <> 'valide' AND t.jour BETWEEN du AND au)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e JOIN public.heures_regimes r ON r.employe_id = e.id AND r.regime = 'annualise' WHERE e.fusionne_dans IS NULL));
END $$;
