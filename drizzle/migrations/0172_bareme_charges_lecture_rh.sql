-- Lecture du barème des charges patronales par la RH (accord du 29/11/2026).
-- Effet : la RH peut LIRE le barème (pas l'écrire) pour voir le taux calculé sur la fiche. Additif, aucune donnée modifiée.
CREATE POLICY charges_versions_lecture_rh ON public.charges_patronales_versions FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'rh'::public.app_role)));
CREATE POLICY charges_lignes_lecture_rh ON public.charges_patronales_lignes FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'rh'::public.app_role)));
