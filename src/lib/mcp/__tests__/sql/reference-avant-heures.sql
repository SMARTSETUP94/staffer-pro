-- Banc jetable uniquement : définitions réelles des fonctions liées aux heures, lues en base le 27/12/2026 (après 0196), sans retouche.

CREATE OR REPLACE FUNCTION public.can_saisie_on_affaire(_affaire_id uuid, _date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.affaires a
    WHERE a.id = _affaire_id
      AND a.statut <> 'annule'
      AND (
        a.statut <> 'termine'
        OR (a.date_demontage IS NOT NULL AND _date <= a.date_demontage)
      )
  )
$function$;

CREATE OR REPLACE FUNCTION public.set_saisie_authorship()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _emp_profile uuid;
BEGIN
  -- saisi_par = auth.uid() courant (toujours, sauf si deja set explicitement)
  NEW.saisi_par := COALESCE(NEW.saisi_par, auth.uid());

  -- Detection : auth.uid() != profile_id de l'employe ciblé ⇒ saisie chef
  IF auth.uid() IS NOT NULL THEN
    SELECT profile_id INTO _emp_profile FROM public.employes WHERE id = NEW.employe_id;
    IF _emp_profile IS NULL OR _emp_profile <> auth.uid() THEN
      NEW.saisi_par_chef := true;
    ELSE
      NEW.saisi_par_chef := false;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_heures_saisies_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Blocage : passage brouillon → soumis si rejet non acquitté
  IF TG_OP = 'UPDATE'
     AND OLD.statut = 'brouillon' AND NEW.statut = 'soumis'
     AND OLD.motif_rejet IS NOT NULL
     AND OLD.motif_rejet_lu_le IS NULL THEN
    RAISE EXCEPTION 'Vous devez prendre connaissance du motif de rejet avant de re-soumettre cette saisie.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Auto-fill valide_par/valide_le
  IF NEW.statut = 'valide' AND (OLD.statut IS DISTINCT FROM 'valide') THEN
    NEW.valide_par := COALESCE(NEW.valide_par, auth.uid());
    NEW.valide_le := COALESCE(NEW.valide_le, now());
    NEW.rejete_par := NULL;
    NEW.rejete_le := NULL;
    NEW.motif_rejet := NULL;
    NEW.motif_rejet_lu_le := NULL;
  END IF;

  -- Auto-fill rejete_par/rejete_le et reset statut
  IF NEW.statut = 'rejete' AND (OLD.statut IS DISTINCT FROM 'rejete') THEN
    IF NEW.motif_rejet IS NULL OR length(trim(NEW.motif_rejet)) = 0 THEN
      RAISE EXCEPTION 'Un motif de rejet est obligatoire.'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.rejete_par := COALESCE(NEW.rejete_par, auth.uid());
    NEW.rejete_le := COALESCE(NEW.rejete_le, now());
    NEW.valide_par := NULL;
    NEW.valide_le := NULL;
  END IF;

  -- Retour à brouillon depuis rejete = re-saisie par l'employé après acquittement
  -- On garde motif_rejet pour historique, mais on enlève rejete_par/le pour signaler que c'est de nouveau ouvert
  IF NEW.statut = 'brouillon' AND OLD.statut = 'rejete' THEN
    -- garde motif_rejet et motif_rejet_lu_le tels quels (déjà acquittés)
    NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_heures_saisies_bounds()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.heures_reelles IS NOT NULL AND (NEW.heures_reelles < 0 OR NEW.heures_reelles > 24) THEN
    RAISE EXCEPTION 'HEURES_INVALIDES: heures_reelles doit être entre 0 et 24 (reçu %)', NEW.heures_reelles
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.heures_nuit IS NOT NULL AND (NEW.heures_nuit < 0 OR NEW.heures_nuit > 24) THEN
    RAISE EXCEPTION 'HEURES_INVALIDES: heures_nuit doit être entre 0 et 24 (reçu %)', NEW.heures_nuit
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.heures_reelles IS NOT NULL AND NEW.heures_nuit IS NOT NULL
     AND NEW.heures_nuit > NEW.heures_reelles THEN
    RAISE EXCEPTION 'HEURES_INVALIDES: heures_nuit (%) ne peut excéder heures_reelles (%)',
      NEW.heures_nuit, NEW.heures_reelles
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_heures_nuit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.heures_nuit < 0 THEN
    RAISE EXCEPTION 'heures_nuit ne peut pas être négatif.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.heures_reelles IS NOT NULL AND NEW.heures_nuit > NEW.heures_reelles THEN
    RAISE EXCEPTION 'heures_nuit (%) ne peut pas dépasser heures_reelles (%).', NEW.heures_nuit, NEW.heures_reelles
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_heures_saisies_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _commentaire TEXT;
  _action TEXT;
  _emp_profile uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT profile_id INTO _emp_profile FROM public.employes WHERE id = NEW.employe_id;
    _action := CASE
      WHEN _emp_profile IS NOT NULL AND _emp_profile = auth.uid() THEN 'creation_self'
      ELSE 'creation_chef'
    END;
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), NULL, NEW.statut, NEW.commentaire, _action, NEW.employe_id);
    RETURN NEW;
  END IF;

  -- UPDATE : log si statut change OU si edition de contenu (heures, horaires, commentaire)
  IF OLD.statut IS DISTINCT FROM NEW.statut THEN
    _commentaire := CASE
      WHEN NEW.statut = 'rejete' THEN NEW.motif_rejet
      WHEN NEW.statut = 'valide' THEN 'Validé'
      WHEN NEW.statut = 'soumis' THEN 'Soumis pour validation'
      WHEN NEW.statut = 'brouillon' AND OLD.statut = 'rejete' THEN 'Acquittement du rejet'
      WHEN NEW.statut = 'brouillon' THEN 'Retour en brouillon'
      ELSE NULL
    END;
    _action := CASE NEW.statut::text
      WHEN 'soumis' THEN 'soumission'
      WHEN 'valide' THEN 'validation'
      WHEN 'rejete' THEN 'rejet'
      WHEN 'brouillon' THEN CASE WHEN OLD.statut::text = 'rejete' THEN 'acquittement' ELSE 'retour_brouillon' END
      ELSE 'changement_statut'
    END;
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), OLD.statut, NEW.statut, _commentaire, _action, NEW.employe_id);
  ELSIF OLD.heures_reelles IS DISTINCT FROM NEW.heures_reelles
        OR OLD.heure_debut IS DISTINCT FROM NEW.heure_debut
        OR OLD.heure_fin IS DISTINCT FROM NEW.heure_fin
        OR OLD.duree_pause_minutes IS DISTINCT FROM NEW.duree_pause_minutes
        OR OLD.commentaire IS DISTINCT FROM NEW.commentaire THEN
    INSERT INTO public.heures_saisies_historique
      (heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire, action_type, pour_compte_de)
    VALUES
      (NEW.id, auth.uid(), OLD.statut, NEW.statut,
       format('Édition : %sh → %sh', COALESCE(OLD.heures_reelles, 0), COALESCE(NEW.heures_reelles, 0)),
       'edition', NEW.employe_id);
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_heures_validation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.log_admin_edit_post_livraison()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _is_admin boolean;
  _admin_email text;
BEGIN
  IF NEW.devis_id IS NULL OR NOT public.is_devis_termine(NEW.devis_id) THEN
    RETURN NEW;
  END IF;

  SELECT public.is_admin() INTO _is_admin;
  IF NOT _is_admin THEN RETURN NEW; END IF;

  SELECT email INTO _admin_email FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.heures_saisies_historique (
    heure_saisie_id, user_id, ancien_statut, nouveau_statut, commentaire
  )
  VALUES (
    NEW.id, auth.uid(), OLD.statut, NEW.statut,
    format('⚠️ Édition post-livraison par admin %s', COALESCE(_admin_email, auth.uid()::text))
  );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_chef_global()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'chef_chantier'::public.app_role)
$function$;

CREATE OR REPLACE FUNCTION public.is_chef_on_affaire(_employe_id uuid, _affaire_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.v_chefs_par_affaire
    WHERE affaire_id = _affaire_id AND employe_id = _employe_id
  )
$function$;

CREATE OR REPLACE FUNCTION public.is_devis_termine(_devis_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.devis WHERE id = _devis_id AND statut = 'termine'
  );
$function$;

CREATE OR REPLACE FUNCTION public.create_notification(_user_id uuid, _type notification_type, _titre text, _message text, _lien text DEFAULT NULL::text, _metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _id UUID;
BEGIN
  IF _user_id IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.notifications (user_id, type, titre, message, lien, metadata)
  VALUES (_user_id, _type, _titre, _message, _lien, _metadata)
  RETURNING id INTO _id;
  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_saisie_par_chef()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _profile_id uuid;
  _affaire RECORD;
  _date_fr text;
  _heures text;
BEGIN
  -- Notifier seulement quand saisi_par_chef passe à TRUE (insert ou update)
  IF NEW.saisi_par_chef IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.saisi_par_chef IS TRUE
     AND OLD.heures_reelles IS NOT DISTINCT FROM NEW.heures_reelles
     AND OLD.heure_debut IS NOT DISTINCT FROM NEW.heure_debut
     AND OLD.heure_fin IS NOT DISTINCT FROM NEW.heure_fin
     AND OLD.statut IS NOT DISTINCT FROM NEW.statut THEN
    -- pas de changement matériel, on évite le spam
    RETURN NEW;
  END IF;

  SELECT profile_id INTO _profile_id FROM public.employes WHERE id = NEW.employe_id;
  IF _profile_id IS NULL OR _profile_id = NEW.saisi_par THEN
    RETURN NEW;
  END IF;

  SELECT numero, nom INTO _affaire FROM public.affaires WHERE id = NEW.affaire_id;
  _date_fr := to_char(NEW.date, 'DD/MM/YYYY');
  _heures := COALESCE(NEW.heures_reelles::text, '?') || 'h';

  PERFORM public.create_notification(
    _profile_id,
    'heures_validees'::public.notification_type,
    'Heures saisies par votre chef',
    format('Votre chef a saisi %s pour vous le %s sur %s — %s.',
      _heures, _date_fr, COALESCE(_affaire.numero, '?'), COALESCE(_affaire.nom, '')),
    '/mes-heures',
    jsonb_build_object('heures_id', NEW.id, 'date', NEW.date, 'saisi_par_chef', true)
  );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_heures_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _profile_id UUID;
  _employe RECORD;
  _affaire RECORD;
  _date_fr TEXT;
  _chef RECORD;
BEGIN
  SELECT prenom, nom, profile_id INTO _employe FROM public.employes WHERE id = NEW.employe_id;
  SELECT numero, nom INTO _affaire FROM public.affaires WHERE id = NEW.affaire_id;
  _date_fr := to_char(NEW.date, 'DD/MM/YYYY');

  -- Passage à 'soumis' : notifier tous les chefs/admins
  IF (TG_OP = 'INSERT' AND NEW.statut = 'soumis')
     OR (TG_OP = 'UPDATE' AND OLD.statut <> 'soumis' AND NEW.statut = 'soumis') THEN
    FOR _chef IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      WHERE ur.role IN ('admin', 'chef_chantier')
    LOOP
      PERFORM public.create_notification(
        _chef.user_id,
        'heures_soumises'::public.notification_type,
        'Heures à valider',
        format('%s %s a soumis ses heures du %s sur %s.', _employe.prenom, _employe.nom, _date_fr, COALESCE(_affaire.numero, '?')),
        '/validation-heures',
        jsonb_build_object('heures_id', NEW.id, 'employe_id', NEW.employe_id, 'date', NEW.date)
      );
    END LOOP;
  END IF;

  -- Passage à 'valide' ou 'rejete' : notifier l'employé
  IF TG_OP = 'UPDATE' AND OLD.statut IS DISTINCT FROM NEW.statut THEN
    IF NEW.statut = 'valide' THEN
      PERFORM public.create_notification(
        _employe.profile_id,
        'heures_validees'::public.notification_type,
        'Heures validées',
        format('Vos heures du %s sur %s ont été validées.', _date_fr, COALESCE(_affaire.numero, '?')),
        '/mobile/heures',
        jsonb_build_object('heures_id', NEW.id, 'date', NEW.date)
      );
    ELSIF NEW.statut = 'rejete' THEN
      PERFORM public.create_notification(
        _employe.profile_id,
        'heures_rejetees'::public.notification_type,
        'Heures rejetées',
        format('Vos heures du %s sur %s ont été rejetées. Merci de les corriger.', _date_fr, COALESCE(_affaire.numero, '?')),
        '/mobile/heures',
        jsonb_build_object('heures_id', NEW.id, 'date', NEW.date)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Déclencheurs, tels qu'en base.
CREATE TRIGGER t_audit_validation_heures AFTER UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION audit_heures_validation();
CREATE TRIGGER trg_guard_heures_transition BEFORE UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION guard_heures_saisies_transition();
CREATE TRIGGER trg_heures_saisies_bounds BEFORE INSERT OR UPDATE OF heures_reelles, heures_nuit ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION validate_heures_saisies_bounds();
CREATE TRIGGER trg_heures_saisies_updated_at BEFORE UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_log_admin_edit_post_livraison AFTER UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION log_admin_edit_post_livraison();
CREATE TRIGGER trg_log_heures_transition AFTER INSERT OR UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION log_heures_saisies_transition();
CREATE TRIGGER trg_notify_heures_change AFTER INSERT OR UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION notify_heures_change();
CREATE TRIGGER trg_notify_saisie_par_chef AFTER INSERT OR UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION notify_saisie_par_chef();
CREATE TRIGGER trg_set_saisie_authorship BEFORE INSERT ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION set_saisie_authorship();
CREATE TRIGGER validate_heures_nuit_trg BEFORE INSERT OR UPDATE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION validate_heures_nuit();

-- Politiques de heures_saisies, telles qu'en base.
ALTER TABLE public.heures_saisies ENABLE ROW LEVEL SECURITY;
CREATE POLICY heures_saisies_admin_chef_delete ON public.heures_saisies FOR DELETE TO authenticated USING (is_admin() OR (is_chef_global() AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))) OR (has_role(auth.uid(), 'rh'::app_role) AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))));
CREATE POLICY heures_saisies_self_delete_brouillon ON public.heures_saisies FOR DELETE TO authenticated USING ((employe_id IN (SELECT employes.id FROM employes WHERE employes.profile_id = auth.uid())) AND (statut = 'brouillon'::heures_statut) AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id))));
CREATE POLICY heures_saisies_self_insert ON public.heures_saisies FOR INSERT TO authenticated WITH CHECK (is_admin() OR ((is_chef_global() OR (employe_id IN (SELECT e.id FROM employes e WHERE e.profile_id = auth.uid()))) AND can_saisie_on_affaire(affaire_id, date)));
CREATE POLICY heures_saisies_self_select ON public.heures_saisies FOR SELECT TO authenticated USING (is_admin() OR is_chef_global() OR (employe_id IN (SELECT e.id FROM employes e WHERE e.profile_id = auth.uid())) OR user_has_affaire_access(affaire_id));
CREATE POLICY heures_saisies_self_update ON public.heures_saisies FOR UPDATE TO authenticated
  USING (is_admin() OR (is_chef_global() AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))) OR ((employe_id IN (SELECT e.id FROM employes e WHERE e.profile_id = auth.uid())) AND (statut <> 'valide'::heures_statut) AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))))
  WITH CHECK (is_admin() OR (is_chef_global() AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))) OR ((employe_id IN (SELECT e.id FROM employes e WHERE e.profile_id = auth.uid())) AND (statut <> 'valide'::heures_statut) AND ((devis_id IS NULL) OR (NOT is_devis_termine(devis_id)))));
