-- Lot 2.22, onzième partie (30/12/2026) : accord de Gabin du même jour. Les fiches salarié s'ouvrent à la RH ; les absences aussi, sauf celles des intermittents. Rien n'est retiré à personne.

-- 1. La RH ouvre « Employés » et « Absences », mais n'y voyait rien et n'y enregistrait rien : les règles d'origine ne connaissent que les administrateurs et les chefs.
--    Elle lit, crée et modifie les fiches, sans jamais en supprimer. Elle pose, corrige et retire une absence. Les taux gardent leurs propres règles (0171, 0173). Le connecteur Claude reste refusé.
CREATE FUNCTION public.rh_int_compte() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND auth.jwt() ->> 'client_id' IS NULL AND public.has_role(auth.uid(), 'rh'::public.app_role) AND public.heures_int_compte_actif(auth.uid()) $$;
-- Un intermittent donne ses disponibilités, il n'a pas d'absence à poser. Le régime fait foi, celui rangé par la RH ou celui du contrat.
CREATE FUNCTION public.rh_int_absence(_employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.rh_int_compte() AND coalesce(public.heures_int_regime(_employe) <> 'intermittent', false) $$;
REVOKE ALL ON FUNCTION public.rh_int_compte(), public.rh_int_absence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rh_int_compte(), public.rh_int_absence(uuid) TO authenticated;
CREATE POLICY employes_rh_lire ON public.employes FOR SELECT TO authenticated USING ((SELECT public.rh_int_compte()));
CREATE POLICY employes_rh_ajouter ON public.employes FOR INSERT TO authenticated WITH CHECK ((SELECT public.rh_int_compte()));
CREATE POLICY employes_rh_modifier ON public.employes FOR UPDATE TO authenticated USING ((SELECT public.rh_int_compte())) WITH CHECK ((SELECT public.rh_int_compte()));
CREATE POLICY employe_metiers_rh ON public.employe_metiers FOR ALL TO authenticated USING ((SELECT public.rh_int_compte())) WITH CHECK ((SELECT public.rh_int_compte()));
CREATE POLICY absences_rh ON public.absences FOR ALL TO authenticated USING (public.rh_int_absence(employe_id)) WITH CHECK (public.rh_int_absence(employe_id));
-- Pour l'écran des absences : les personnes proposées à un compte RH seul. Vide pour un administrateur ou un chef, dont la liste ne change pas.
CREATE FUNCTION public.rh_absences_personnes() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.rh_int_compte() AND NOT public.is_chef_or_admin() THEN (SELECT coalesce(array_agg(e.id), '{}') FROM public.employes e WHERE e.actif AND public.heures_int_regime(e.id) <> 'intermittent') END $$;
-- Les jours déjà planifiés pendant une absence : la RH est prévenue, le planning reste au chef.
CREATE FUNCTION public.rh_absence_planning(_employe uuid, _du date, _au date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'date', s.date, 'demi_journee', s.demi_journee, 'heures', s.heures, 'affaires', jsonb_build_object('numero', a.numero, 'nom', a.nom)) ORDER BY s.date, s.id), '[]'::jsonb)
  FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE public.rh_int_compte() AND s.employe_id = _employe AND s.date BETWEEN _du AND _au $$;
REVOKE ALL ON FUNCTION public.rh_absences_personnes(), public.rh_absence_planning(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rh_absences_personnes(), public.rh_absence_planning(uuid, date, date) TO authenticated;
-- « Mes heures » dans son menu, une fois sa fiche créée.
INSERT INTO public.role_capabilities (role, capability, granted) VALUES ('rh', 'heures.personnelles.saisir', true) ON CONFLICT (role, capability) DO UPDATE SET granted = true;
-- Une absence à valider prévient tous les chefs : un arrêt maladie n'y dit plus son nom.
DO $maj$
DECLARE d text := pg_get_functiondef('public.notify_absence_change()'::regprocedure); a text := $a$_employe.prenom, _employe.nom, NEW.type, _periode)$a$;
BEGIN
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'notify_absence_change a changé depuis : relire avant d''appliquer'; END IF;
  EXECUTE replace(d, a, $b$_employe.prenom, _employe.nom, CASE WHEN NEW.type::text = 'arret_maladie' THEN 'motif connu de la RH' ELSE NEW.type::text END, _periode)$b$);
END $maj$;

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
