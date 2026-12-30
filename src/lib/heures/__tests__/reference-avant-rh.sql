-- Ce que l'accès de la RH et le code des téléphones changent ou lisent, et que le banc n'avait pas : colonnes,
-- règles d'accès et fonctions telles qu'en base (lues le 30/12/2026, avant les migrations 0224 et 0225). Aucune donnée.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'absence_demandee';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'absence_validee';
CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities (role, capability);
ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS taux_horaire_brut numeric, ADD COLUMN IF NOT EXISTS taux_horaire_charge numeric,
  ADD COLUMN IF NOT EXISTS forfait boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS statut_contrat text, ADD COLUMN IF NOT EXISTS sous_type_contrat text,
  ADD COLUMN IF NOT EXISTS est_cadre boolean, ADD COLUMN IF NOT EXISTS date_entree date, ADD COLUMN IF NOT EXISTS date_sortie date, ADD COLUMN IF NOT EXISTS matricule_silae text,
  ADD COLUMN IF NOT EXISTS date_naissance date, ADD COLUMN IF NOT EXISTS adresse text, ADD COLUMN IF NOT EXISTS code_postal text, ADD COLUMN IF NOT EXISTS ville text;
ALTER TABLE public.absences ADD COLUMN IF NOT EXISTS demi_journee text, ADD COLUMN IF NOT EXISTS motif text;
ALTER TABLE public.dispos_intervenants ADD COLUMN IF NOT EXISTS permis text[] NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS caces text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS caces_autre text, ADD COLUMN IF NOT EXISTS nom_normalise text;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employes, public.employe_metiers, public.absences TO authenticated;
ALTER TABLE public.employes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employe_metiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absences ENABLE ROW LEVEL SECURITY;
CREATE POLICY absences_delete_chef_admin ON public.absences FOR DELETE TO authenticated USING (is_chef_or_admin());
CREATE POLICY absences_insert_self_or_chef ON public.absences FOR INSERT TO authenticated WITH CHECK ((is_chef_or_admin() OR ((employe_id IN ( SELECT employes.id
   FROM employes
  WHERE (employes.profile_id = auth.uid()))) AND (valide = false))));
CREATE POLICY absences_select_self_or_chef ON public.absences FOR SELECT TO authenticated USING ((is_chef_or_admin() OR (employe_id IN ( SELECT employes.id
   FROM employes
  WHERE (employes.profile_id = auth.uid())))));
CREATE POLICY absences_update_chef_admin ON public.absences FOR UPDATE TO authenticated USING (is_chef_or_admin()) WITH CHECK (is_chef_or_admin());
CREATE POLICY employe_metiers_admin_chef_modify ON public.employe_metiers FOR ALL TO authenticated USING (is_chef_or_admin()) WITH CHECK (is_chef_or_admin());
CREATE POLICY employe_metiers_select_chef_admin ON public.employe_metiers FOR SELECT TO authenticated USING (is_chef_or_admin());
CREATE POLICY employes_admin_chef_modify ON public.employes FOR ALL TO authenticated USING (is_chef_or_admin()) WITH CHECK (is_chef_or_admin());
CREATE POLICY employes_select_self_or_chef ON public.employes FOR SELECT TO authenticated USING ((is_admin() OR is_chef_global() OR (profile_id = auth.uid())));
CREATE OR REPLACE FUNCTION public.dispos_public_identifier(_prenom text, _nom text, _telephone text, _permis text[] DEFAULT '{}'::text[], _caces text[] DEFAULT '{}'::text[], _caces_autre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE tel text; jeton text; r public.dispos_intervenants; norm text; connu boolean;
BEGIN
  PERFORM public.dispos_debit('ip:' || public.dispos_ip());
  BEGIN
    IF char_length(btrim(coalesce(_prenom,''))) NOT BETWEEN 1 AND 50
       OR char_length(btrim(coalesce(_nom,''))) NOT BETWEEN 1 AND 50 THEN
      RAISE EXCEPTION 'Prénom et nom obligatoires (50 caractères max.)' USING ERRCODE = '22023';
    END IF;
    tel := regexp_replace(coalesce(_telephone,''), '[^0-9+]', '', 'g');
    IF tel LIKE '+33%' THEN tel := '0' || substr(tel, 4); END IF;
    IF tel LIKE '0033%' THEN tel := '0' || substr(tel, 5); END IF;
    IF tel !~ '^0[67][0-9]{8}$' THEN
      RAISE EXCEPTION 'Numéro de portable invalide (06 ou 07, 10 chiffres)' USING ERRCODE = '22023';
    END IF;
    PERFORM public.dispos_valider_qualifs(_permis, _caces, _caces_autre);
    jeton := encode(extensions.gen_random_bytes(32), 'hex');

    SELECT * INTO r FROM public.dispos_intervenants WHERE telephone = tel;
    IF r.id IS NOT NULL THEN
      IF NOT r.actif THEN RAISE EXCEPTION 'Contactez l''équipe logistique' USING ERRCODE = 'P0001'; END IF;
      UPDATE public.dispos_intervenants
         SET jeton_hash = encode(extensions.digest(jeton, 'sha256'), 'hex'),
             permis = CASE WHEN cardinality(coalesce(_permis,'{}')) > 0 THEN _permis ELSE permis END,
             caces = CASE WHEN cardinality(coalesce(_caces,'{}')) > 0 THEN _caces ELSE caces END,
             caces_autre = coalesce(nullif(btrim(coalesce(_caces_autre,'')),''), caces_autre)
       WHERE id = r.id RETURNING * INTO r;
    ELSE
      norm := regexp_replace(lower(extensions.unaccent(
        initcap(lower(btrim(_prenom))) || ' ' || btrim(_nom))), '\s+', ' ', 'g');
      SELECT EXISTS (SELECT 1 FROM public.dispos_intervenants WHERE nom_normalise = norm) INTO connu;
      INSERT INTO public.dispos_intervenants (prenom, nom, telephone, permis, caces, caces_autre, a_valider, jeton_hash)
      VALUES (_prenom, _nom, tel, coalesce(_permis,'{}'), coalesce(_caces,'{}'), _caces_autre, connu,
              encode(extensions.digest(jeton, 'sha256'), 'hex'))
      RETURNING * INTO r;
    END IF;
    RETURN jsonb_build_object('jeton', jeton, 'prenom', r.prenom);
  EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR no_data_found THEN
    RETURN jsonb_build_object('erreur', SQLERRM);
  END;
END $function$
;
CREATE OR REPLACE FUNCTION public.dispos_valider_qualifs(_permis text[], _caces text[], _autre text)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
BEGIN
  IF NOT (coalesce(_permis,'{}') <@ ARRAY['B','C','CE','aucun']::text[])
     OR ('aucun' = ANY(coalesce(_permis,'{}')) AND cardinality(_permis) > 1) THEN
    RAISE EXCEPTION 'Permis invalide' USING ERRCODE = '22023';
  END IF;
  IF NOT (coalesce(_caces,'{}') <@ ARRAY['R489','R486','aucun']::text[])
     OR ('aucun' = ANY(coalesce(_caces,'{}')) AND cardinality(_caces) > 1) THEN
    RAISE EXCEPTION 'CACES invalide' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(_autre,'')) > 60 THEN
    RAISE EXCEPTION 'Texte « Autre » trop long (60 caractères max.)' USING ERRCODE = '22023';
  END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.employes_garde_champs_sensibles()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Sans utilisateur (serveur, migrations) ou admin / RH : aucune restriction.
  IF auth.uid() IS NULL OR public.is_admin() OR public.has_role(auth.uid(), 'rh'::public.app_role) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.taux_horaire_brut IS NOT NULL OR NEW.taux_horaire_charge IS NOT NULL OR NEW.forfait THEN
      RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : rémunération' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.taux_horaire_brut, NEW.taux_horaire_charge, NEW.forfait)
     IS DISTINCT FROM (OLD.taux_horaire_brut, OLD.taux_horaire_charge, OLD.forfait) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : rémunération' USING ERRCODE = '42501';
  END IF;
  IF (NEW.type_contrat, NEW.statut_contrat, NEW.sous_type_contrat, NEW.est_cadre, NEW.date_entree, NEW.date_sortie, NEW.matricule_silae)
     IS DISTINCT FROM (OLD.type_contrat, OLD.statut_contrat, OLD.sous_type_contrat, OLD.est_cadre, OLD.date_entree, OLD.date_sortie, OLD.matricule_silae) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : contrat' USING ERRCODE = '42501';
  END IF;
  IF (NEW.date_naissance, NEW.adresse, NEW.code_postal, NEW.ville)
     IS DISTINCT FROM (OLD.date_naissance, OLD.adresse, OLD.code_postal, OLD.ville) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : état civil et adresse' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.notify_absence_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _employe RECORD;
  _chef RECORD;
  _periode TEXT;
  _is_self_chef BOOLEAN;
BEGIN
  SELECT prenom, nom, profile_id INTO _employe FROM public.employes WHERE id = NEW.employe_id;
  IF NEW.date_debut = NEW.date_fin THEN
    _periode := to_char(NEW.date_debut, 'DD/MM/YYYY');
  ELSE
    _periode := format('du %s au %s', to_char(NEW.date_debut, 'DD/MM/YYYY'), to_char(NEW.date_fin, 'DD/MM/YYYY'));
  END IF;

  -- Création par un employé (non valide) → notifier chefs
  IF TG_OP = 'INSERT' AND NEW.valide = false THEN
    FOR _chef IN
      SELECT DISTINCT ur.user_id FROM public.user_roles ur
      WHERE ur.role IN ('admin', 'chef_chantier')
    LOOP
      PERFORM public.create_notification(
        _chef.user_id,
        'absence_demandee'::public.notification_type,
        'Demande d''absence',
        format('%s %s a demandé une absence (%s) %s.', _employe.prenom, _employe.nom, NEW.type, _periode),
        '/absences',
        jsonb_build_object('absence_id', NEW.id, 'employe_id', NEW.employe_id)
      );
    END LOOP;
  END IF;

  -- Passage valide=false → true → notifier employé
  IF TG_OP = 'UPDATE' AND OLD.valide = false AND NEW.valide = true THEN
    PERFORM public.create_notification(
      _employe.profile_id,
      'absence_validee'::public.notification_type,
      'Absence validée',
      format('Votre absence (%s) %s a été validée.', NEW.type, _periode),
      '/mobile/profil',
      jsonb_build_object('absence_id', NEW.id)
    );
  END IF;

  RETURN NEW;
END;
$function$
;
REVOKE ALL ON FUNCTION public.dispos_valider_qualifs(text[],text[],text), public.notify_absence_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispos_public_identifier(text,text,text,text[],text[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dispos_public_identifier(text,text,text,text[],text[],text) TO anon, authenticated, service_role;
CREATE TRIGGER employes_garde_champs_sensibles BEFORE INSERT OR UPDATE ON public.employes FOR EACH ROW EXECUTE FUNCTION public.employes_garde_champs_sensibles();
CREATE TRIGGER trg_notify_absence_change AFTER INSERT OR UPDATE ON public.absences FOR EACH ROW EXECUTE FUNCTION public.notify_absence_change();
