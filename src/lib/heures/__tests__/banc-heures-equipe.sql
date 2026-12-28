-- Banc jetable uniquement (PGlite) : ce que le lot 2.18 lit et que la chaîne des heures 2.16 n'avait pas.
-- Tables réduites aux colonnes utilisées ; fonctions Dispos et politiques d'historique recopiées de la base. Données fictives.
ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS metier_principal_id integer, ADD COLUMN IF NOT EXISTS type_contrat text, ADD COLUMN IF NOT EXISTS is_apprenti boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS matricule_silae text, ADD COLUMN IF NOT EXISTS date_entree date, ADD COLUMN IF NOT EXISTS date_sortie date, ADD COLUMN IF NOT EXISTS non_staffing boolean NOT NULL DEFAULT false;
ALTER TABLE public.affaires ADD COLUMN IF NOT EXISTS responsable_montage_id uuid, ADD COLUMN IF NOT EXISTS responsable_demontage_id uuid;
ALTER TABLE public.affaire_roles ADD COLUMN IF NOT EXISTS date_debut date, ADD COLUMN IF NOT EXISTS date_fin date;
ALTER TABLE public.metiers ADD COLUMN IF NOT EXISTS code text, ADD COLUMN IF NOT EXISTS ordre integer NOT NULL DEFAULT 0;
ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS pole_planning text, ADD COLUMN IF NOT EXISTS est_chef_jour boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS statut_confirmation text NOT NULL DEFAULT 'non_requise', ADD COLUMN IF NOT EXISTS fin_jour_suivant boolean NOT NULL DEFAULT false;
ALTER TABLE public.affaire_etapes_logistiques ADD COLUMN IF NOT EXISTS date_debut date, ADD COLUMN IF NOT EXISTS date_fin date, ADD COLUMN IF NOT EXISTS statut text NOT NULL DEFAULT 'propose', ADD COLUMN IF NOT EXISTS nb_personnes integer;
CREATE TABLE public.absences(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid NOT NULL, date_debut date NOT NULL, date_fin date NOT NULL, type text NOT NULL DEFAULT 'conges', valide boolean NOT NULL DEFAULT false);

CREATE TABLE public.dispos_intervenants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), prenom text NOT NULL, nom text NOT NULL, telephone text NOT NULL, actif boolean NOT NULL DEFAULT true, employe_id uuid, jeton_hash text);
CREATE TABLE public.dispos_jours(intervenant_id uuid NOT NULL, jour date NOT NULL, journee boolean NOT NULL DEFAULT false, soiree boolean NOT NULL DEFAULT false, pas_dispo boolean NOT NULL DEFAULT false, maj_le timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.dispos_notes(intervenant_id uuid NOT NULL, semaine date NOT NULL, note text);
CREATE TABLE public.dispos_rate_limit(cle text NOT NULL, fenetre timestamptz NOT NULL, nb integer NOT NULL DEFAULT 0, PRIMARY KEY (cle, fenetre));
CREATE FUNCTION public.dispos_debit(_cle text, _max integer DEFAULT 20) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE f timestamptz; n int;
BEGIN
  f := to_timestamp(floor(extract(epoch FROM now()) / 600) * 600);
  INSERT INTO public.dispos_rate_limit (cle, fenetre, nb) VALUES (_cle, f, 1) ON CONFLICT (cle, fenetre) DO UPDATE SET nb = dispos_rate_limit.nb + 1 RETURNING nb INTO n;
  IF n > _max THEN RAISE EXCEPTION 'Trop de tentatives, réessayez dans quelques minutes.' USING ERRCODE = 'P0001'; END IF;
END $f$;
CREATE FUNCTION public.dispos_ip() RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $f$ SELECT 'inconnue' $f$;
CREATE FUNCTION public.dispos_intervenant_par_jeton(_jeton text) RETURNS public.dispos_intervenants LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $f$
DECLARE r public.dispos_intervenants;
BEGIN
  IF _jeton IS NULL OR _jeton !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Session inconnue' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO r FROM public.dispos_intervenants WHERE jeton_hash = encode(extensions.digest(_jeton, 'sha256'), 'hex') AND actif;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Session inconnue' USING ERRCODE = 'P0002'; END IF;
  RETURN r;
END $f$;
CREATE FUNCTION public.planning_terrain_ecrire_autorise() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND (auth.jwt()->>'client_id') IS NULL AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'logistique')) $f$;

-- Politiques d'historique telles qu'en base (la partie B les remplace).
ALTER TABLE public.heures_saisies_historique ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_validations ENABLE ROW LEVEL SECURITY;
CREATE POLICY hsh_select_self_or_chef ON public.heures_saisies_historique FOR SELECT TO authenticated USING (public.is_chef_global() OR heure_saisie_id IN (SELECT hs.id FROM heures_saisies hs JOIN employes e ON e.id = hs.employe_id WHERE e.profile_id = auth.uid()));
CREATE POLICY heures_validations_select_admin_chef_self ON public.heures_validations FOR SELECT TO authenticated USING (public.is_admin() OR heure_saisie_id IN (SELECT hs.id FROM heures_saisies hs JOIN employes e ON e.id = hs.employe_id WHERE e.profile_id = auth.uid()));
GRANT SELECT ON public.heures_saisies_historique, public.heures_validations TO authenticated;
