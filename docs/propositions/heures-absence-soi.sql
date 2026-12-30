-- Lot 2.22, quatorzième partie (30/12/2026). Personne ne valide sa propre absence : la RH pose la sienne comme tout le monde, la direction la valide.
-- Un droit resserré : la règle « absences_rh » de la 0224 devient quatre règles. Aucune donnée touchée, rien ne change pour les chefs ni pour les administrateurs.
CREATE FUNCTION public.rh_int_absence_valide(_employe uuid, _valide boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.rh_int_absence(_employe) AND NOT (coalesce(_valide, false) AND EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.profile_id = auth.uid())) $$;
REVOKE ALL ON FUNCTION public.rh_int_absence_valide(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rh_int_absence_valide(uuid, boolean) TO authenticated;
DROP POLICY absences_rh ON public.absences;
CREATE POLICY absences_rh_lire ON public.absences FOR SELECT TO authenticated USING (public.rh_int_absence(employe_id));
CREATE POLICY absences_rh_poser ON public.absences FOR INSERT TO authenticated WITH CHECK (public.rh_int_absence_valide(employe_id, valide));
CREATE POLICY absences_rh_corriger ON public.absences FOR UPDATE TO authenticated USING (public.rh_int_absence_valide(employe_id, valide)) WITH CHECK (public.rh_int_absence_valide(employe_id, valide));
CREATE POLICY absences_rh_retirer ON public.absences FOR DELETE TO authenticated USING (public.rh_int_absence_valide(employe_id, valide));
