-- PROPOSITION — NON APPLIQUÉE (29/11). Chef du jour : UN par chantier, par jour ET PAR PÔLE.
-- Décision de Gabin : un chef atelier et un référent terrain de la même affaire peuvent coexister le même jour.
-- Aucune colonne, aucune table, aucune donnée modifiée. État lu le 29/11 : 91 lignes atelier (0 chef),
-- 442 lignes terrain (0 chef), 1 ligne de l'ancien planning (pôle vide, chef) : elle satisfait le nouvel index.
-- Pôles : atelier = pole_planning 'atelier' ; terrain = pole_planning vide (c'est le filtre de planning_terrain_semaine).

-- >>> BANC DEBUT
-- ═══ 1. NON ADDITIF (accord requis) : unicité et décochage par pôle ═══════════════════════════════
DROP INDEX public.assignations_chef_jour_unique;
CREATE UNIQUE INDEX assignations_chef_jour_unique
  ON public.assignations (affaire_id, date, demi_journee, (coalesce(pole_planning, '')))
  WHERE est_chef_jour = true;

CREATE OR REPLACE FUNCTION public.enforce_unique_chef_jour()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.est_chef_jour = true THEN
    UPDATE public.assignations
    SET est_chef_jour = false
    WHERE affaire_id = NEW.affaire_id
      AND date = NEW.date
      AND id <> NEW.id
      AND est_chef_jour = true
      AND pole_planning IS NOT DISTINCT FROM NEW.pole_planning;
  END IF;
  RETURN NEW;
END;
$function$;

-- Le déclencheur se relance aussi quand une ligne chef change de pôle (sinon l'index pourrait refuser l'écriture).
-- Seul ajout par rapport à l'existant : « pole_planning » dans la liste des colonnes surveillées.
DROP TRIGGER trg_unique_chef_jour ON public.assignations;
CREATE TRIGGER trg_unique_chef_jour
  BEFORE INSERT OR UPDATE OF est_chef_jour, affaire_id, date, pole_planning ON public.assignations
  FOR EACH ROW WHEN (new.est_chef_jour = true) EXECUTE FUNCTION public.enforce_unique_chef_jour();

-- ═══ 2. ADDITIF : chef du jour atelier ═══════════════════════════════════════════════════════════
-- Une personne à la fois, lignes atelier uniquement, mêmes droits que l'affectation atelier.
-- Une seule ligne par jour porte l'étoile (la personne peut avoir plusieurs lignes le même jour) ;
-- désigner remplace l'ancien chef atelier de ce jour-là via le déclencheur. Renvoie le nombre de lignes modifiées.
CREATE FUNCTION public.planning_atelier_chef_jour_definir(
  _affaire uuid, _personne uuid, _debut date, _fin date, _chef boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  IF NOT public.planning_atelier_ecriture_autorisee() THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF _affaire IS NULL OR _personne IS NULL OR _chef IS NULL OR _debut IS NULL OR _fin IS NULL
     OR _fin < _debut OR _fin - _debut > 130 THEN
    RAISE EXCEPTION 'Paramètres invalides (début ≤ fin, 130 jours max)';
  END IF;
  IF _chef THEN
    UPDATE public.assignations SET est_chef_jour = true
     WHERE NOT est_chef_jour AND id IN (
       SELECT DISTINCT ON (a.date) a.id FROM public.assignations a
        WHERE a.pole_planning = 'atelier' AND a.affaire_id = _affaire
          AND (a.employe_id = _personne OR a.dispos_intervenant_id = _personne)
          AND a.date BETWEEN _debut AND _fin
        ORDER BY a.date, a.est_chef_jour DESC, a.id);
  ELSE
    UPDATE public.assignations SET est_chef_jour = false
     WHERE est_chef_jour AND pole_planning = 'atelier' AND affaire_id = _affaire
       AND (employe_id = _personne OR dispos_intervenant_id = _personne)
       AND date BETWEEN _debut AND _fin;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.planning_atelier_chef_jour_definir(uuid,uuid,date,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_atelier_chef_jour_definir(uuid,uuid,date,date,boolean) TO authenticated, service_role;

-- ═══ 3. ADDITIF : référent terrain ═══════════════════════════════════════════════════════════════
-- Lignes terrain non historiques (pôle vide), mêmes droits que l'affectation terrain, un référent par jour.
CREATE FUNCTION public.planning_terrain_referent_definir(
  _affaire uuid, _personne uuid, _debut date, _fin date, _referent boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  IF NOT public.planning_terrain_ecrire_autorise() THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF _affaire IS NULL OR _personne IS NULL OR _referent IS NULL OR _debut IS NULL OR _fin IS NULL
     OR _fin < _debut OR _fin - _debut > 31 THEN
    RAISE EXCEPTION 'Paramètres invalides (début ≤ fin, 31 jours max)';
  END IF;
  IF _referent THEN
    UPDATE public.assignations SET est_chef_jour = true
     WHERE NOT est_chef_jour AND id IN (
       SELECT DISTINCT ON (a.date) a.id FROM public.assignations a
        WHERE a.terrain AND NOT a.historique_terrain AND a.pole_planning IS NULL AND a.affaire_id = _affaire
          AND (a.employe_id = _personne OR a.dispos_intervenant_id = _personne)
          AND a.date BETWEEN _debut AND _fin
        ORDER BY a.date, a.est_chef_jour DESC, a.id);
  ELSE
    UPDATE public.assignations SET est_chef_jour = false
     WHERE est_chef_jour AND terrain AND NOT historique_terrain AND pole_planning IS NULL AND affaire_id = _affaire
       AND (employe_id = _personne OR dispos_intervenant_id = _personne)
       AND date BETWEEN _debut AND _fin;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.planning_terrain_referent_definir(uuid,uuid,date,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_terrain_referent_definir(uuid,uuid,date,date,boolean) TO authenticated, service_role;
-- >>> BANC FIN

-- ═══ 4. Lecteur du Planning atelier : définition relue le 29/11, à l'identique + 'est_chef_jour' ═══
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
END $function$;

-- ═══ 5. Lecteur du planning terrain : définition relue le 29/11, à l'identique + 'est_chef_jour' ═══
CREATE OR REPLACE FUNCTION public.planning_terrain_semaine(_debut date, _fin date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF NOT planning_terrain_lire_autorise() OR _fin<_debut OR _fin-_debut>31 THEN RAISE EXCEPTION 'Accès ou période invalide'; END IF; RETURN jsonb_build_object('references',planning_terrain_references(),'affectations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'employe_id',employe_id,'dispos_intervenant_id',dispos_intervenant_id,'etape_id',etape_logistique_id,'date',date,'affaire_id',affaire_id,'role',role_terrain,'validation',validation_logistique,'confirmation',statut_confirmation,'historique',historique_terrain,'est_chef_jour',est_chef_jour)) FROM assignations WHERE date BETWEEN _debut AND _fin AND pole_planning IS NULL),'[]'::jsonb),'etapes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'date',e.date_debut,'fin',coalesce(e.date_fin,e.date_debut),'heure',e.heure_debut,'heure_fin',e.heure_fin,'horaire_libre',e.horaire_libre,'note',e.note,'nb_vehicules',e.nb_vehicules,'nb_chefs_equipe',e.nb_chefs_equipe,'permis_requis',e.permis_requis,'caces_requis',e.caces_requis,'caces_autre_requis',e.caces_autre_requis,'vehicule',coalesce(v.nom,e.immatriculation_libre),'type',e.type,'nb_personnes',e.nb_personnes,'responsable',e.responsable,'lieu',coalesce(e.lieu_libre,a.lieu),'numero',a.numero,'nom',a.nom,'affaire_id',a.id)) FROM affaire_etapes_logistiques e JOIN affaires a ON a.id=e.affaire_id LEFT JOIN vehicules v ON v.id=e.vehicule_id WHERE e.date_debut<=_fin AND coalesce(e.date_fin,e.date_debut)>=_debut AND e.statut<>'annule'),'[]'::jsonb),'dispos',coalesce((SELECT jsonb_agg(jsonb_build_object('intervenant_id',d.intervenant_id,'employe_id',i.employe_id,'jour',d.jour,'journee',d.journee,'soiree',d.soiree,'pas_dispo',d.pas_dispo)) FROM dispos_jours d JOIN dispos_intervenants i ON i.id=d.intervenant_id WHERE d.jour BETWEEN _debut AND _fin),'[]'::jsonb)); END $function$;
