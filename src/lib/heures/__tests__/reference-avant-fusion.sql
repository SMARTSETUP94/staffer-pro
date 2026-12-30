-- Ce que la fusion de deux fiches lit dans la base et que le banc n'avait pas : tables réduites, puis les fonctions
-- « qualité » telles qu'en base (lues le 30/12/2026, avant la migration 0222). Aucune donnée.
CREATE TABLE IF NOT EXISTS public.contrats_intermittents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid);
CREATE TABLE IF NOT EXISTS public.heures_validations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), valide_par_chef_id uuid);
CREATE TABLE IF NOT EXISTS public.mission_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid);
CREATE TABLE IF NOT EXISTS public.swap_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), from_employe_id uuid, to_employe_id uuid);
CREATE TABLE IF NOT EXISTS public.trajets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chauffeur_id uuid);
CREATE TABLE IF NOT EXISTS public.affaire_equipe(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, affaire_id uuid, phase text);
CREATE TABLE IF NOT EXISTS public.affaire_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid);
CREATE TABLE IF NOT EXISTS public.employe_metiers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, metier_id integer);
CREATE TABLE IF NOT EXISTS public.role_referents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, role text);
CREATE TABLE IF NOT EXISTS public.employes_autorisations_vehicules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, type_autorisation text);
CREATE TABLE IF NOT EXISTS public.vehicule_chauffeurs_autorises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, vehicule_id uuid);
CREATE TABLE IF NOT EXISTS public.fabrication_objet_equipe(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, objet_id uuid);
CREATE TABLE IF NOT EXISTS public.staffing_plan_assignment(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, step_id uuid, date date);
ALTER TABLE public.affaires ADD COLUMN IF NOT EXISTS chef_chantier_id uuid;
ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS historique_terrain boolean NOT NULL DEFAULT false;
ALTER TABLE public.heures_saisies_historique ADD COLUMN IF NOT EXISTS pour_compte_de uuid;
ALTER TABLE public.heures_validations ADD COLUMN IF NOT EXISTS valide_par_chef_id uuid;
ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS fusionne_dans uuid, ADD COLUMN IF NOT EXISTS fusionne_le timestamptz, ADD COLUMN IF NOT EXISTS notes text, ADD COLUMN IF NOT EXISTS historique_qualite jsonb;

CREATE OR REPLACE FUNCTION public.qualite_journal(_avant jsonb, _champ text, _de jsonb, _a jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$ SELECT coalesce(_avant,'[]'::jsonb)||jsonb_build_object('champ',_champ,'avant',_de,'apres',_a,'par',auth.uid(),'le',now()) $function$
;
CREATE OR REPLACE FUNCTION public.qualite_assert_admin()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Actions qualité réservées à l’application'; END IF; IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF; END $function$
;
CREATE OR REPLACE FUNCTION public.qualite_fusionner_employes(_garder uuid, _fusionner uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE n int; r jsonb:='{}'; g employes; f employes; BEGIN PERFORM qualite_assert_admin(); IF _garder=_fusionner THEN RAISE EXCEPTION 'Même fiche'; END IF; SELECT * INTO g FROM employes WHERE id=_garder FOR UPDATE; SELECT * INTO f FROM employes WHERE id=_fusionner FOR UPDATE; IF g.id IS NULL OR f.id IS NULL OR f.fusionne_dans IS NOT NULL OR g.fusionne_dans IS NOT NULL THEN RAISE EXCEPTION 'Fiches invalides'; END IF; IF EXISTS(SELECT 1 FROM contrats_intermittents WHERE employee_id=_fusionner) THEN RAISE EXCEPTION 'Fusion refusée : contrats liés, aucune écriture contrat autorisée'; END IF;
UPDATE absences SET employe_id=_garder WHERE employe_id=_fusionner; GET DIAGNOSTICS n=ROW_COUNT; r:=r||jsonb_build_object('absences',n);
UPDATE affaires SET chef_chantier_id=_garder WHERE chef_chantier_id=_fusionner; GET DIAGNOSTICS n=ROW_COUNT; r:=r||jsonb_build_object('affaires',n);
UPDATE heures_saisies_historique SET pour_compte_de=_garder WHERE pour_compte_de=_fusionner;
UPDATE heures_validations SET valide_par_chef_id=_garder WHERE valide_par_chef_id=_fusionner;
UPDATE mission_events SET employe_id=_garder WHERE employe_id=_fusionner;
UPDATE swap_requests SET from_employe_id=_garder WHERE from_employe_id=_fusionner;
UPDATE swap_requests SET to_employe_id=_garder WHERE to_employe_id=_fusionner;
UPDATE trajets SET chauffeur_id=_garder WHERE chauffeur_id=_fusionner;
UPDATE assignations a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT(historique_terrain AND EXISTS(SELECT 1 FROM assignations b WHERE b.employe_id=_garder AND b.affaire_id=a.affaire_id AND b.date=a.date AND b.historique_terrain)); GET DIAGNOSTICS n=ROW_COUNT; r:=r||jsonb_build_object('affectations',n);
UPDATE heures_saisies h SET employe_id=_garder WHERE employe_id=_fusionner AND NOT(assignation_id IS NOT NULL AND EXISTS(SELECT 1 FROM heures_saisies x WHERE x.employe_id=_garder AND x.assignation_id=h.assignation_id)); GET DIAGNOSTICS n=ROW_COUNT; r:=r||jsonb_build_object('heures',n);
UPDATE affaire_equipe a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM affaire_equipe b WHERE b.employe_id=_garder AND b.affaire_id=a.affaire_id AND b.phase=a.phase);
UPDATE affaire_roles SET employe_id=_garder WHERE employe_id=_fusionner;
UPDATE employe_metiers a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM employe_metiers b WHERE b.employe_id=_garder AND b.metier_id=a.metier_id);
UPDATE role_referents a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM role_referents b WHERE b.employe_id=_garder AND b.role=a.role);
UPDATE employes_autorisations_vehicules a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM employes_autorisations_vehicules b WHERE b.employe_id=_garder AND b.type_autorisation=a.type_autorisation);
UPDATE vehicule_chauffeurs_autorises a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM vehicule_chauffeurs_autorises b WHERE b.employe_id=_garder AND b.vehicule_id=a.vehicule_id);
UPDATE fabrication_objet_equipe a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM fabrication_objet_equipe b WHERE b.employe_id=_garder AND b.objet_id=a.objet_id);
UPDATE staffing_plan_assignment a SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM staffing_plan_assignment b WHERE b.employe_id=_garder AND b.step_id=a.step_id AND b.date=a.date);
UPDATE dispos_intervenants SET employe_id=_garder WHERE employe_id=_fusionner AND NOT EXISTS(SELECT 1 FROM dispos_intervenants WHERE employe_id=_garder);
IF g.profile_id IS NULL AND f.profile_id IS NOT NULL THEN UPDATE employes SET profile_id=NULL WHERE id=_fusionner; UPDATE employes SET profile_id=f.profile_id WHERE id=_garder; END IF;
r:=r||jsonb_build_object('references_restantes',jsonb_build_object('assignations',(SELECT coalesce(jsonb_agg(id),'[]') FROM assignations WHERE employe_id=_fusionner),'heures_saisies',(SELECT coalesce(jsonb_agg(id),'[]') FROM heures_saisies WHERE employe_id=_fusionner),'affaire_equipe',(SELECT coalesce(jsonb_agg(id),'[]') FROM affaire_equipe WHERE employe_id=_fusionner),'employe_metiers',(SELECT coalesce(jsonb_agg(id),'[]') FROM employe_metiers WHERE employe_id=_fusionner),'role_referents',(SELECT coalesce(jsonb_agg(id),'[]') FROM role_referents WHERE employe_id=_fusionner),'autorisations',(SELECT coalesce(jsonb_agg(id),'[]') FROM employes_autorisations_vehicules WHERE employe_id=_fusionner),'vehicules',(SELECT coalesce(jsonb_agg(id),'[]') FROM vehicule_chauffeurs_autorises WHERE employe_id=_fusionner),'fabrication',(SELECT coalesce(jsonb_agg(id),'[]') FROM fabrication_objet_equipe WHERE employe_id=_fusionner),'staffing',(SELECT coalesce(jsonb_agg(id),'[]') FROM staffing_plan_assignment WHERE employe_id=_fusionner),'dispos',(SELECT coalesce(jsonb_agg(id),'[]') FROM dispos_intervenants WHERE employe_id=_fusionner),'profile_id',(SELECT profile_id FROM employes WHERE id=_fusionner)));
UPDATE employes SET actif=false,fusionne_dans=_garder,fusionne_le=now(),notes=concat_ws(E'\n',notes,'Fusionnée dans '||g.prenom||' '||g.nom||' ('||_garder||') le '||to_char(now(),'DD/MM/YYYY')),historique_qualite=qualite_journal(historique_qualite,'fusion',to_jsonb(_fusionner),to_jsonb(_garder)) WHERE id=_fusionner;
UPDATE employes SET historique_qualite=qualite_journal(historique_qualite,'fusion_recue',to_jsonb(_fusionner),r) WHERE id=_garder; RETURN r; END $function$;

REVOKE ALL ON FUNCTION public.qualite_fusionner_employes(uuid,uuid), public.qualite_assert_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qualite_fusionner_employes(uuid,uuid), public.qualite_assert_admin() TO authenticated, service_role;
