-- Lot 2.22, à la suite de 0232 (30/12/2026). Deux réglages de lecture. Aucun droit élargi, aucune ligne touchée.
-- 1. Par le connecteur, la RH ne lit plus la raison d'une absence. Mais « absent » veut dire « raison à préciser » : Ville Set Up lui redemandait un arrêt déjà connu.
--    Dans le mois, le connecteur dit maintenant « autre » : une raison existe, sans dire laquelle. Partout ailleurs, « absent », comme en 0232.
CREATE OR REPLACE FUNCTION public.absences_int_code(_absence uuid, _type public.absence_type, _rh boolean) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE coalesce(v.type, _type)::text WHEN 'arret_maladie' THEN CASE WHEN NOT c.connecteur THEN 'maladie' WHEN _rh THEN 'autre' ELSE 'absent' END WHEN 'formation' THEN 'ecole'
    WHEN 'autre' THEN CASE WHEN _rh AND v.motif IS NOT NULL THEN 'autre' ELSE 'absent' END ELSE 'conge' END
  FROM (SELECT auth.jwt() ->> 'client_id' IS NOT NULL AS connecteur) c LEFT JOIN public.absences_reserve v ON v.absence_id = _absence $$;
-- 2. Une fois la raison donnée par la personne, « Semaine prochaine » ne la disait plus absente. La règle quitte heures_int_prevu pour heures_int_lignes.
--    Chaque passage est remplacé dans le texte en service, et doit s'y trouver une fois exactement.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.heures_int_prevu(date,date,uuid)', $a$
    -- La personne a dit pourquoi depuis son téléphone : sa réponse remplace « Absent ».
    AND NOT (b.type::text = 'autre' AND EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = b.employe_id AND h.jour = j.jour AND h.code IN ('conge','maladie','non_travaille')))$a$, $b$$b$),
    (2, 'public.heures_int_lignes(date,date,uuid)', $a$FROM public.heures_int_prevu(_du, _au, _employe) q),$a$, $b$FROM public.heures_int_prevu(_du, _au, _employe) q
      -- La personne a dit pourquoi depuis son téléphone : sa réponse remplace « Absent » dans la journée et la semaine.
      WHERE NOT (q.code = 'absent' AND EXISTS (SELECT 1 FROM t WHERE t.employe_id = q.employe_id AND t.jour = q.jour AND t.code IN ('conge','maladie','non_travaille')))),$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;
