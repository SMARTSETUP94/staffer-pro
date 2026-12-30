-- À APPROUVER PAR GABIN avant toute application. Deux droits à compléter pour démarrer les heures ; rien n'est retiré à personne.

-- 1. La RH ouvre « Employés » et « Absences », mais n'y voit rien et n'y enregistre rien : les règles d'origine ne connaissent que les administrateurs et les chefs.
--    Elle lit, crée et modifie les fiches ; elle pose, corrige et retire une absence. Elle ne supprime aucune fiche. Les taux gardent leurs propres règles (0171, 0173). Le connecteur Claude reste refusé.
CREATE POLICY employes_rh_lire ON public.employes FOR SELECT TO authenticated USING ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL);
CREATE POLICY employes_rh_ajouter ON public.employes FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL);
CREATE POLICY employes_rh_modifier ON public.employes FOR UPDATE TO authenticated USING ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL)
  WITH CHECK ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL);
CREATE POLICY employe_metiers_rh ON public.employe_metiers FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL)
  WITH CHECK ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL);
CREATE POLICY absences_rh ON public.absences FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL)
  WITH CHECK ((SELECT public.has_role(auth.uid(), 'rh'::public.app_role)) AND (SELECT auth.jwt() ->> 'client_id') IS NULL);
-- « Mes heures » dans son menu, une fois sa fiche créée.
INSERT INTO public.role_capabilities (role, capability, granted) VALUES ('rh', 'heures.personnelles.saisir', true) ON CONFLICT (role, capability) DO UPDATE SET granted = true;

-- 2. Un administrateur sans fiche salarié reçoit une erreur dès qu'il valide, corrige ou retire une heure de chantier : l'ancien relevé des validations exige une fiche.
--    Sans fiche, ce relevé n'écrit plus de ligne ; le journal du module d'heures garde la trace, avec le compte.
CREATE OR REPLACE FUNCTION public.audit_heures_validation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_chef_employe_id uuid;
  v_role text;
  v_action text;
BEGIN
  -- Skip si rien de pertinent n'a changé
  IF (NEW.statut = OLD.statut)
     AND (COALESCE(NEW.heures_reelles, -1) = COALESCE(OLD.heures_reelles, -1)) THEN
    RETURN NEW;
  END IF;

  -- Identifie l'auteur de la validation
  SELECT id INTO v_chef_employe_id FROM public.employes WHERE profile_id = auth.uid() LIMIT 1;

  IF is_admin() THEN
    v_role := 'admin';
  ELSIF v_chef_employe_id IS NOT NULL AND is_chef_on_affaire(v_chef_employe_id, NEW.affaire_id) THEN
    SELECT string_agg(role, ',' ORDER BY role)
      INTO v_role
      FROM public.v_chefs_par_affaire
      WHERE affaire_id = NEW.affaire_id AND employe_id = v_chef_employe_id;
  ELSE
    -- Pas un chef ni admin → pas d'audit (saisie self employé classique)
    RETURN NEW;
  END IF;

  -- Administrateur sans fiche salarié : pas de ligne ici, le journal des heures (heures_journal) garde la trace.
  IF v_chef_employe_id IS NULL THEN RETURN NEW; END IF;

  -- Détermine l'action
  IF OLD.statut <> 'valide' AND NEW.statut = 'valide' THEN
    v_action := 'validate';
  ELSIF NEW.statut = 'rejete' AND OLD.statut <> 'rejete' THEN
    v_action := 'reject';
  ELSE
    v_action := 'correct';
  END IF;

  INSERT INTO public.heures_validations (
    heure_saisie_id, valide_par_chef_id, action,
    valeur_avant, valeur_apres, commentaire, role_au_moment
  ) VALUES (
    NEW.id,
    COALESCE(v_chef_employe_id, NEW.valide_par, NEW.saisi_par),
    v_action,
    OLD.heures_reelles,
    COALESCE(NEW.heures_reelles, 0),
    NEW.commentaire,
    v_role
  );

  RETURN NEW;
END;
$$;
