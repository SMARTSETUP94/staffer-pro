-- RH, correction de 0203 (envoi 9) : avec elle, la base est celle des cinq fichiers rh-1 à rh-5 corrigés (SHA-256 cc7beab7…).
-- Heures du devis prises sur les devis signés de Staffing, et rangement « rh/ » des contrats. Ajouts, et une fonction du lot redéfinie.

-- Heures du devis : celles des devis signés, une seule version par devis (la plus haute), figées à la validation. Avenants, lots et option retenue s'ajoutent.
CREATE FUNCTION public.rh_int_devis_heures(_affaire uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT trim_scale(sum(h.value::numeric)) FROM (SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.totaux_snapshot AS t FROM public.devis d
      WHERE d.affaire_id = _affaire AND d.statut_redaction::text = 'signe' AND d.supprime_le IS NULL AND NOT coalesce(d.est_modele, false) ORDER BY coalesce(d.famille_id, d.id), d.version DESC, d.created_at DESC) q,
    jsonb_each_text(coalesce(q.t->'heures_metier', '{}'::jsonb)) h WHERE h.value ~ '^\d+(\.\d+)?$' $$;
CREATE OR REPLACE FUNCTION public.rh_heures_chantiers(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN (WITH j AS MATERIALIZED (SELECT x.*, mt.libelle AS metier FROM public.rh_int_journees(m, f) x JOIN public.employes e ON e.id = x.employe_id LEFT JOIN public.metiers mt ON mt.id = e.metier_principal_id), s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(m, f) q WHERE q.etat <> 'signe'),
    t AS MATERIALIZED (SELECT j.affaire_id, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.employe_id) AS n FROM j GROUP BY 1)
    SELECT jsonb_build_object('mois', m, 'chantiers', coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom, 'validees', trim_scale(t.v), 'a_valider', trim_scale(t.a), 'prevues', trim_scale(t.p), 'personnes', t.n,
      'metiers', (SELECT jsonb_agg(jsonb_build_object('metier', coalesce(z.metier, 'Sans métier'), 'heures', trim_scale(z.h), 'personnes', z.n) ORDER BY z.h DESC) FROM (SELECT j.metier, sum(j.faites + j.prevues) AS h, count(DISTINCT j.employe_id) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z),
      'detail', (SELECT jsonb_agg(jsonb_build_object('personne', e.prenom || ' ' || e.nom, 'metier', z.metier, 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.a), 'prevues', trim_scale(z.p), 'jours', z.n) ORDER BY e.nom, e.prenom) FROM (SELECT j.employe_id, max(j.metier) AS metier, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.jour) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z JOIN public.employes e ON e.id = z.employe_id),
      'cumul', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM public.heures_int_toutes l WHERE l.affaire_id = a.id AND l.statut = 'valide'), 'devis', public.rh_int_devis_heures(a.id),
      'sans_contrat_personnes', (SELECT count(DISTINCT s.employe_id) FROM s WHERE s.affaire_id = a.id), 'sans_contrat_heures', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s WHERE s.affaire_id = a.id)) ORDER BY t.v + t.a + t.p DESC, a.numero) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb),
      'hors_chantier', (SELECT coalesce(trim_scale(sum(j.faites)), 0) FROM j WHERE j.affaire_id IS NULL)) FROM t LEFT JOIN public.affaires a ON a.id = t.affaire_id);
END $$;
REVOKE ALL ON FUNCTION public.rh_int_devis_heures(uuid) FROM PUBLIC, anon, authenticated;

-- RH, partie 5 : les contrats signés ailleurs se rangent dans le dossier « rh/ » du rangement privé des contrats. Lecture et dépôt : RH et administrateurs. Ni remplacement ni suppression.
-- Une règle de rangement s'exécute avec les droits du compte connecté : elle ne peut appeler qu'une fonction qui lui est ouverte, sinon la lecture et le dépôt de TOUS les fichiers échouent.
CREATE FUNCTION public.rh_fichiers_autorises() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.jwt()->>'client_id' IS NULL AND public.heures_int_total() $$;
REVOKE ALL ON FUNCTION public.rh_fichiers_autorises() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rh_fichiers_autorises() TO authenticated;
CREATE POLICY rh_contrats_fichiers_lire ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'contrats-intermittents' AND (storage.foldername(name))[1] = 'rh' AND (SELECT public.rh_fichiers_autorises()));
CREATE POLICY rh_contrats_fichiers_deposer ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'contrats-intermittents' AND (storage.foldername(name))[1] = 'rh' AND (SELECT public.rh_fichiers_autorises()));
