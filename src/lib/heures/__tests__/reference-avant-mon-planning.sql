-- Banc « Mon planning » (lot 2.23) : ce que la base a et que les bancs précédents n'avaient pas.
-- Les colonnes et les tables des plannings, puis les vraies lectures de Planning logistique et Planning atelier,
-- le geste « Relier » de la Qualité et les déclencheurs des affectations, repris de la base en service (0233).
ALTER TABLE public.affaire_etapes_logistiques ADD COLUMN IF NOT EXISTS commentaire_equipe text, ADD COLUMN IF NOT EXISTS acces text, ADD COLUMN IF NOT EXISTS horaire_libre text,
  ADD COLUMN IF NOT EXISTS vehicule_id uuid, ADD COLUMN IF NOT EXISTS immatriculation_libre text, ADD COLUMN IF NOT EXISTS contact_id uuid, ADD COLUMN IF NOT EXISTS responsable text,
  ADD COLUMN IF NOT EXISTS lieu_libre text, ADD COLUMN IF NOT EXISTS note text, ADD COLUMN IF NOT EXISTS nb_vehicules integer, ADD COLUMN IF NOT EXISTS nb_chefs_equipe integer,
  ADD COLUMN IF NOT EXISTS permis_requis text[], ADD COLUMN IF NOT EXISTS caces_requis text[], ADD COLUMN IF NOT EXISTS caces_autre_requis text;
ALTER TABLE public.affaires ADD COLUMN IF NOT EXISTS acces_livraison text, ADD COLUMN IF NOT EXISTS code_acces text, ADD COLUMN IF NOT EXISTS consignes_tenue text,
  ADD COLUMN IF NOT EXISTS contact_site_nom text, ADD COLUMN IF NOT EXISTS contact_site_tel text;
ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS confirmee_le timestamptz, ADD COLUMN IF NOT EXISTS refusee_le timestamptz, ADD COLUMN IF NOT EXISTS motif_refus text,
  ADD COLUMN IF NOT EXISTS provenance_terrain jsonb NOT NULL DEFAULT '{}'::jsonb, ADD COLUMN IF NOT EXISTS validation_logistique text NOT NULL DEFAULT 'valide', ADD COLUMN IF NOT EXISTS badge_atelier text;
ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS est_chef_equipe_terrain boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS categories_permis text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.dispos_intervenants ADD COLUMN IF NOT EXISTS poste_terrain text, ADD COLUMN IF NOT EXISTS statut_terrain text, ADD COLUMN IF NOT EXISTS est_chef_equipe_terrain boolean NOT NULL DEFAULT false;
ALTER TABLE public.role_referents ADD COLUMN IF NOT EXISTS visible_planning_be boolean NOT NULL DEFAULT false;
-- Le banc garde les statuts et les contrats en texte ; les déclencheurs des affectations attendent les types de la base.
CREATE TYPE public.affaire_statut AS ENUM ('prospect','en_cours','termine','annule');
CREATE TYPE public.contrat_type AS ENUM ('CDI','Interim','CDD','Independant');
CREATE TABLE IF NOT EXISTS public.vehicules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL);
CREATE TABLE IF NOT EXISTS public.contacts_logistiques(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL, telephone text, actif boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS public.lieux(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text NOT NULL, adresse_complete text, actif boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());

CREATE OR REPLACE FUNCTION public.planning_terrain_lire_autorise()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique') OR has_role(auth.uid(),'chef_chantier')) $function$
;

CREATE OR REPLACE FUNCTION public.planning_terrain_references()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF NOT public.planning_terrain_lire_autorise() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF; RETURN jsonb_build_object('personnes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'nom',e.nom,'prenom',e.prenom,'origine','employe','actif',e.actif,'poste',e.poste_principal,'statut',e.statut_contrat,'telephone',coalesce(e.mobile,e.telephone),'chef',e.est_chef_equipe_terrain,'permis',coalesce(to_jsonb(di.permis),to_jsonb(e.categories_permis)),'caces',to_jsonb(di.caces),'caces_autre',di.caces_autre,'dispos_id',di.id)) FROM employes e LEFT JOIN LATERAL (SELECT d.id,d.permis,d.caces,d.caces_autre FROM dispos_intervenants d WHERE d.employe_id=e.id ORDER BY d.actif DESC, d.cree_le LIMIT 1) di ON true),'[]'::jsonb) || coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'nom',nom,'prenom',prenom,'origine','dispos','actif',actif,'poste',poste_terrain,'statut',statut_terrain,'telephone',telephone,'chef',est_chef_equipe_terrain,'permis',to_jsonb(permis),'caces',to_jsonb(caces),'caces_autre',caces_autre,'dispos_id',id)) FROM dispos_intervenants WHERE employe_id IS NULL),'[]'::jsonb),'affaires',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'numero',numero,'nom',nom)) FROM affaires),'[]'::jsonb)); END $function$
;

CREATE OR REPLACE FUNCTION public.planning_terrain_semaine(_debut date, _fin date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF NOT planning_terrain_lire_autorise() OR _fin<_debut OR _fin-_debut>31 THEN RAISE EXCEPTION 'Accès ou période invalide'; END IF; RETURN jsonb_build_object('references',planning_terrain_references(),'affectations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'employe_id',employe_id,'dispos_intervenant_id',dispos_intervenant_id,'etape_id',etape_logistique_id,'date',date,'affaire_id',affaire_id,'role',role_terrain,'validation',validation_logistique,'confirmation',statut_confirmation,'historique',historique_terrain,'est_chef_jour',est_chef_jour)) FROM assignations WHERE date BETWEEN _debut AND _fin AND pole_planning IS NULL),'[]'::jsonb),'etapes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'date',e.date_debut,'fin',coalesce(e.date_fin,e.date_debut),'heure',e.heure_debut,'heure_fin',e.heure_fin,'horaire_libre',e.horaire_libre,'note',e.note,'nb_vehicules',e.nb_vehicules,'nb_chefs_equipe',e.nb_chefs_equipe,'permis_requis',e.permis_requis,'caces_requis',e.caces_requis,'caces_autre_requis',e.caces_autre_requis,'vehicule',coalesce(v.nom,e.immatriculation_libre),'type',e.type,'nb_personnes',e.nb_personnes,'responsable',e.responsable,'lieu',coalesce(e.lieu_libre,a.lieu),'numero',a.numero,'nom',a.nom,'affaire_id',a.id)) FROM affaire_etapes_logistiques e JOIN affaires a ON a.id=e.affaire_id LEFT JOIN vehicules v ON v.id=e.vehicule_id WHERE e.date_debut<=_fin AND coalesce(e.date_fin,e.date_debut)>=_debut AND e.statut<>'annule'),'[]'::jsonb),'dispos',coalesce((SELECT jsonb_agg(jsonb_build_object('intervenant_id',d.intervenant_id,'employe_id',i.employe_id,'jour',d.jour,'journee',d.journee,'soiree',d.soiree,'pas_dispo',d.pas_dispo)) FROM dispos_jours d JOIN dispos_intervenants i ON i.id=d.intervenant_id WHERE d.jour BETWEEN _debut AND _fin),'[]'::jsonb)); END $function$
;

CREATE OR REPLACE FUNCTION public.planning_atelier_ecriture_autorisee()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'logistique')
  OR public.has_role(auth.uid(),'atelier_chef') OR public.has_role(auth.uid(),'chef_chantier')); $function$
;

CREATE OR REPLACE FUNCTION public.planning_atelier_personnes_lire(_debut date, _fin date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE editeur boolean;
BEGIN
  editeur := public.planning_atelier_ecriture_autorisee();
  IF auth.uid() IS NULL OR NOT (editeur OR public.user_has_cap('section.affaires') OR public.user_has_cap('planning.pilotage'))
     OR _debut IS NULL OR _fin IS NULL OR _fin < _debut OR _fin - _debut > 130 THEN
    RAISE EXCEPTION 'Accès ou période invalide' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'presences', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',a.id,'affaire_id',a.affaire_id,'metier_id',a.metier_id,'date',a.date,
      'employe_id',a.employe_id,'dispos_intervenant_id',a.dispos_intervenant_id,'badge_atelier',a.badge_atelier,'est_chef_jour',a.est_chef_jour) ORDER BY a.date,a.id)
      FROM public.assignations a WHERE a.pole_planning='atelier' AND a.date BETWEEN _debut AND _fin
        AND (editeur OR public.user_has_affaire_access(a.affaire_id))), '[]'::jsonb),
    'personnes', coalesce((SELECT jsonb_agg(p ORDER BY p.id) FROM (
      SELECT e.id,e.prenom,e.nom,e.actif,'employe'::text origine FROM public.employes e
      WHERE (editeur AND e.actif) OR EXISTS (
        SELECT 1 FROM public.assignations a WHERE a.employe_id=e.id AND a.pole_planning='atelier'
          AND a.date BETWEEN _debut AND _fin AND (editeur OR public.user_has_affaire_access(a.affaire_id)))
      UNION ALL
      SELECT i.id,i.prenom,i.nom,i.actif,'dispos'::text FROM public.dispos_intervenants i
      WHERE (editeur AND i.actif AND i.employe_id IS NULL) OR EXISTS (
        SELECT 1 FROM public.assignations a WHERE a.dispos_intervenant_id=i.id AND a.pole_planning='atelier'
          AND a.date BETWEEN _debut AND _fin AND (editeur OR public.user_has_affaire_access(a.affaire_id)))
    ) p), '[]'::jsonb));
END $function$
;

CREATE OR REPLACE FUNCTION public.qualite_relier_dispos(_dispos uuid, _employe uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN PERFORM qualite_assert_admin(); IF EXISTS(SELECT 1 FROM dispos_intervenants WHERE employe_id=_employe AND id<>_dispos) THEN RAISE EXCEPTION 'Employé déjà relié'; END IF; UPDATE dispos_intervenants SET employe_id=_employe WHERE id=_dispos AND employe_id IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Fiche introuvable ou déjà reliée'; END IF; END $function$
;

CREATE OR REPLACE FUNCTION public.set_assignation_confirmation_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _type contrat_type;
BEGIN
  SELECT type_contrat INTO _type FROM employes WHERE id = NEW.employe_id;

  IF TG_OP = 'INSERT' THEN
    IF _type IN ('Interim', 'Independant') THEN
      NEW.statut_confirmation := 'en_attente';
    ELSE
      NEW.statut_confirmation := 'non_requise';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.employe_id IS DISTINCT FROM NEW.employe_id THEN
    -- Réassignation à un autre employé : reset confirmation
    IF _type IN ('Interim', 'Independant') THEN
      NEW.statut_confirmation := 'en_attente';
      NEW.confirmee_le := NULL;
      NEW.refusee_le := NULL;
      NEW.motif_refus := NULL;
    ELSE
      NEW.statut_confirmation := 'non_requise';
      NEW.confirmee_le := NULL;
      NEW.refusee_le := NULL;
      NEW.motif_refus := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_assignation_confirmation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.statut_confirmation IS DISTINCT FROM NEW.statut_confirmation THEN
    IF NEW.statut_confirmation = 'confirmee' THEN
      NEW.confirmee_le := COALESCE(NEW.confirmee_le, now());
      NEW.refusee_le := NULL;
      NEW.motif_refus := NULL;
    ELSIF NEW.statut_confirmation = 'refusee' THEN
      IF NEW.motif_refus IS NULL OR length(trim(NEW.motif_refus)) = 0 THEN
        RAISE EXCEPTION 'Un motif de refus est obligatoire.' USING ERRCODE = 'check_violation';
      END IF;
      NEW.refusee_le := COALESCE(NEW.refusee_le, now());
      NEW.confirmee_le := NULL;
    ELSIF NEW.statut_confirmation = 'en_attente' THEN
      NEW.confirmee_le := NULL;
      NEW.refusee_le := NULL;
      NEW.motif_refus := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.check_affaire_open_for_assignation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _statut affaire_statut;
BEGIN
  -- Sur UPDATE, on autorise les modifs cosmétiques (notes, heure_debut/fin)
  -- mais on bloque tout changement de date / affaire / employé si affaire close.
  IF TG_OP = 'UPDATE' THEN
    IF OLD.affaire_id = NEW.affaire_id
       AND OLD.date = NEW.date
       AND OLD.employe_id = NEW.employe_id
       AND OLD.demi_journee = NEW.demi_journee THEN
      RETURN NEW; -- modif cosmétique autorisée
    END IF;
  END IF;

  SELECT statut INTO _statut FROM public.affaires WHERE id = NEW.affaire_id;
  IF _statut IN ('termine', 'annule') THEN
    RAISE EXCEPTION 'Impossible de modifier le planning : l''affaire est clôturée (statut: %). Réouvrez-la d''abord.', _statut
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.planning_terrain_historique_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN IF TG_OP='DELETE' THEN IF OLD.historique_terrain AND NOT public.planning_terrain_ecrire_autorise() THEN RAISE EXCEPTION 'Accès refusé'; END IF; RETURN OLD; END IF; IF TG_OP='UPDATE' AND OLD.terrain AND NOT NEW.terrain THEN RAISE EXCEPTION 'Périmètre terrain immuable'; END IF; IF NEW.historique_terrain THEN IF NOT NEW.terrain OR NOT public.planning_terrain_ecrire_autorise() OR current_setting('app.terrain_import',true) IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'Historique réservé à l’import validé'; END IF; IF NEW.heures<>0 OR NEW.date>(now() AT TIME ZONE 'Europe/Paris')::date OR NEW.etape_logistique_id IS NOT NULL OR NEW.heure_debut IS NOT NULL OR NEW.heure_fin IS NOT NULL THEN RAISE EXCEPTION 'Durée historique inconnue'; END IF; NEW.statut_confirmation:='non_requise'; NEW.est_chef_jour:=false; END IF; RETURN NEW; END $function$
;

CREATE OR REPLACE FUNCTION public.planning_terrain_deplacer_affectations()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE delta integer; hors text; BEGIN
 IF NEW.date_debut IS NOT DISTINCT FROM OLD.date_debut AND NEW.date_fin IS NOT DISTINCT FROM OLD.date_fin THEN RETURN NEW; END IF;
 IF NEW.date_debut IS NULL OR coalesce(NEW.date_fin,NEW.date_debut)<NEW.date_debut THEN RAISE EXCEPTION 'Dates invalides'; END IF;
 delta:=NEW.date_debut-OLD.date_debut;
 PERFORM 1 FROM assignations WHERE etape_logistique_id=OLD.id AND NOT historique_terrain ORDER BY id FOR UPDATE;
 SELECT string_agg(s.date::text||' — '||coalesce(p.nom,i.nom,'')||' '||coalesce(p.prenom,i.prenom,''),'; ' ORDER BY s.date,s.id) INTO hors FROM assignations s LEFT JOIN employes p ON p.id=s.employe_id LEFT JOIN dispos_intervenants i ON i.id=s.dispos_intervenant_id WHERE s.etape_logistique_id=OLD.id AND NOT s.historique_terrain AND (s.date+delta<NEW.date_debut OR s.date+delta>coalesce(NEW.date_fin,NEW.date_debut));
 IF hors IS NOT NULL THEN RAISE EXCEPTION 'Affectations hors de la nouvelle période : %. Corrigez les affectations ou élargissez la période, puis réessayez.',hors USING ERRCODE='P0001'; END IF;
 UPDATE assignations SET date=date+delta WHERE etape_logistique_id=OLD.id AND NOT historique_terrain;
 RETURN NEW; END $function$
;

CREATE TRIGGER planning_terrain_deplacement AFTER UPDATE OF date_debut, date_fin ON public.affaire_etapes_logistiques FOR EACH ROW EXECUTE FUNCTION planning_terrain_deplacer_affectations();
CREATE TRIGGER terrain_historique_guard BEFORE INSERT OR DELETE OR UPDATE ON public.assignations FOR EACH ROW EXECUTE FUNCTION planning_terrain_historique_guard();
CREATE TRIGGER trg_check_affaire_open_assignation BEFORE INSERT OR UPDATE ON public.assignations FOR EACH ROW WHEN ((NOT new.historique_terrain)) EXECUTE FUNCTION check_affaire_open_for_assignation();
CREATE TRIGGER trg_guard_confirmation BEFORE UPDATE ON public.assignations FOR EACH ROW EXECUTE FUNCTION guard_assignation_confirmation();
CREATE TRIGGER trg_set_confirmation BEFORE INSERT OR UPDATE ON public.assignations FOR EACH ROW WHEN ((NOT new.historique_terrain)) EXECUTE FUNCTION set_assignation_confirmation_status();
