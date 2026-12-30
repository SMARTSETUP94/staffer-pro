-- Lot 2.22, correctif de la douzième partie (30/12/2026). Le prénom saisi ne suffit plus à lui seul : « Peintre Diallo » n'ouvre pas le numéro de « Nina Peintre ».
-- Le nom de famille se retrouve dans le champ « nom » ; ou prénom et nom sont intervertis, et les deux se retrouvent. Une seule fonction, mêmes droits, aucune donnée.
CREATE OR REPLACE FUNCTION public.dispos_int_meme_personne(_intervenant uuid, _prenom text, _nom text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.id = _intervenant AND lower(btrim(i.nom)) = lower(btrim(_nom)))
    OR EXISTS (SELECT 1 FROM public.dispos_intervenants i LEFT JOIN public.employes e ON e.id = i.employe_id
      WHERE i.id = _intervenant
        AND (EXISTS (SELECT 1 FROM unnest(public.dispos_int_noms(i.nom) || public.dispos_int_noms(e.nom)) n, unnest(public.dispos_int_noms(_nom)) m
              WHERE n = m OR (char_length(n) >= 5 AND char_length(m) >= 5 AND public.similarity(n, m) >= 0.5))
          OR (EXISTS (SELECT 1 FROM unnest(public.dispos_int_noms(i.nom) || public.dispos_int_noms(e.nom)) n, unnest(public.dispos_int_noms(_prenom)) m
                WHERE n = m OR (char_length(n) >= 5 AND char_length(m) >= 5 AND public.similarity(n, m) >= 0.5))
            AND EXISTS (SELECT 1 FROM unnest(public.dispos_int_noms(i.prenom) || public.dispos_int_noms(e.prenom)) n, unnest(public.dispos_int_noms(_nom)) m
                WHERE n = m OR (char_length(n) >= 5 AND char_length(m) >= 5 AND public.similarity(n, m) >= 0.5))))) $$;
