-- Lot 2.22, mise en service des heures, neuvième partie. Une seule fonction de lecture change ; aucune donnée, aucun droit.
-- Un devis signé dans Staffing l'emporte toujours sur l'ancien devis importé, même s'il compte 0 h : même règle que « RH » (rh_int_devis_heures).
CREATE OR REPLACE FUNCTION public.heures_int_devis_metiers(_affaire uuid) RETURNS TABLE(metier_id integer, heures numeric, source text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH s AS (SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.totaux_snapshot AS t FROM public.devis d
      WHERE d.affaire_id = _affaire AND d.statut_redaction::text = 'signe' AND d.supprime_le IS NULL AND NOT coalesce(d.est_modele, false) ORDER BY coalesce(d.famille_id, d.id), d.version DESC, d.created_at DESC),
    r AS (SELECT CASE WHEN h.key ~ '^\d{1,6}$' THEN h.key::integer END AS mid, sum(h.value::numeric) AS n FROM s, jsonb_each_text(coalesce(s.t->'heures_metier', '{}'::jsonb)) h WHERE h.value ~ '^\d+(\.\d+)?$' GROUP BY 1 HAVING sum(h.value::numeric) > 0),
    i AS (SELECT p.metier_id AS mid, sum(p.heures_prevues) AS n FROM public.devis d JOIN public.devis_postes p ON p.devis_id = d.id WHERE d.affaire_id = _affaire AND NOT EXISTS (SELECT 1 FROM s) GROUP BY 1 HAVING sum(p.heures_prevues) > 0)
  SELECT r.mid, r.n, 'devis' FROM r UNION ALL SELECT i.mid, i.n, 'import' FROM i $$;
