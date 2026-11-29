-- PROPOSITION — NON APPLIQUÉE. Chef du jour atelier (option A), plusieurs chefs possibles.
-- Constat du 29/11 : la base impose déjà UN SEUL chef par affaire et par jour, tous pôles confondus :
--   * index unique assignations_chef_jour_unique (affaire_id, date, demi_journee) WHERE est_chef_jour
--   * déclencheur trg_unique_chef_jour -> enforce_unique_chef_jour() : décoche les autres chefs du jour.
-- Sans ce lot, désigner un 2e chef atelier décoche le 1er, et pourrait décocher le chef de montage terrain.
-- Aucune colonne, aucune table, aucune donnée modifiée. Au 29/11 : 0 chef sur 91 lignes atelier, 1 chef terrain.

BEGIN;

-- 1. NON ADDITIF : la règle « un seul chef » ne s'applique plus qu'aux lignes hors atelier (terrain inchangé).
DROP INDEX public.assignations_chef_jour_unique;
CREATE UNIQUE INDEX assignations_chef_jour_unique
  ON public.assignations (affaire_id, date, demi_journee)
  WHERE est_chef_jour = true AND pole_planning IS DISTINCT FROM 'atelier';

CREATE OR REPLACE FUNCTION public.enforce_unique_chef_jour()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Les lignes atelier acceptent plusieurs chefs et ne décochent personne.
  IF NEW.est_chef_jour = true AND NEW.pole_planning IS DISTINCT FROM 'atelier' THEN
    UPDATE public.assignations
    SET est_chef_jour = false
    WHERE affaire_id = NEW.affaire_id
      AND date = NEW.date
      AND id <> NEW.id
      AND est_chef_jour = true
      AND pole_planning IS DISTINCT FROM 'atelier';
  END IF;
  RETURN NEW;
END;
$function$;

-- 2. ADDITIF : écriture gardée, mêmes droits que l'affectation atelier, lignes atelier uniquement.
CREATE FUNCTION public.planning_atelier_chef_jour_definir(
  _affaire uuid, _personnes uuid[], _debut date, _fin date, _chef boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n int;
BEGIN
  IF NOT public.planning_atelier_ecriture_autorisee() THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _chef IS NULL OR _debut IS NULL OR _fin IS NULL OR _debut > _fin OR _fin - _debut > 130 THEN
    RAISE EXCEPTION 'Période invalide (début ≤ fin, 130 jours max)'; END IF;
  IF coalesce(array_length(_personnes,1),0) = 0 OR array_length(_personnes,1) > 100 THEN
    RAISE EXCEPTION 'Entre 1 et 100 personnes'; END IF;
  UPDATE public.assignations
     SET est_chef_jour = _chef
   WHERE pole_planning = 'atelier' AND affaire_id = _affaire
     AND (employe_id = ANY(_personnes) OR dispos_intervenant_id = ANY(_personnes))
     AND date BETWEEN _debut AND _fin
     AND est_chef_jour IS DISTINCT FROM _chef;
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.planning_atelier_chef_jour_definir(uuid,uuid[],date,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_atelier_chef_jour_definir(uuid,uuid[],date,date,boolean) TO authenticated;

-- 3. Lecteur du Planning atelier : même corps qu'aujourd'hui + la clé 'est_chef_jour' dans chaque présence
--    (pour l'étoile dans la grille). À redéfinir à partir de la définition relue le jour de l'application.

COMMIT;

-- ─────────────────────────────────────────────────────────────────────────────
-- VARIANTE pour le lot « Référent chantier terrain » (plusieurs référents par jour) — NON APPLIQUÉE.
-- Si Gabin veut plusieurs référents aussi côté terrain, le point 1 ci-dessus est remplacé par :
--   DROP TRIGGER trg_unique_chef_jour ON public.assignations;      -- plus de décochage automatique
--   DROP INDEX public.assignations_chef_jour_unique;               -- plus d'unicité, tous pôles
--   (la fonction enforce_unique_chef_jour() reste en place, inutilisée)
-- Et il faut en plus, côté terrain (planning_terrain_affecter n'écrit pas est_chef_jour,
-- planning_terrain_semaine ne le renvoie pas) :
--   * une fonction additive planning_terrain_referent_definir(_affaire, _personnes, _debut, _fin, _referent)
--     gardée par planning_terrain_ecrire_autorise(), lignes terrain non historiques uniquement ;
--   * la clé 'est_chef_jour' ajoutée à la sortie de planning_terrain_semaine (même corps par ailleurs).
-- Conséquence à corriger dans le code : feuille-route-helpers ne retient que le premier chef trouvé.
