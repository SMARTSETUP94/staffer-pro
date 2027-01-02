-- Décaler une étape de plusieurs jours quand chaque jour a son référent. À approuver par Gabin, non appliqué.
--
-- Le défaut, déjà présent en production : un montage du 16 au 18, avec un référent chaque jour, décalé d'un jour, est refusé
-- (« tuple to be updated was already modified… »). La règle « un seul référent par jour » modifie, pendant le décalage, une
-- ligne que le décalage doit aussi modifier. Ici, les référents sont retirés le temps du décalage, puis remis.
-- Une seule fonction change, aucune donnée, aucun droit. Rien d'autre ne change quand il n'y a pas de référent.
DO $c$ BEGIN
 IF md5(pg_get_functiondef('public.planning_terrain_deplacer_affectations'::regproc))<>'01d52fab7791fffef4ad55c9c55022f9' THEN
  RAISE EXCEPTION 'La fonction planning_terrain_deplacer_affectations a changé depuis la relecture : rien n''est appliqué.'; END IF;
END $c$;
CREATE OR REPLACE FUNCTION public.planning_terrain_deplacer_affectations()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE delta integer; hors text; referents uuid[]; BEGIN
 IF NEW.date_debut IS NOT DISTINCT FROM OLD.date_debut AND NEW.date_fin IS NOT DISTINCT FROM OLD.date_fin THEN RETURN NEW; END IF;
 IF NEW.date_debut IS NULL OR coalesce(NEW.date_fin,NEW.date_debut)<NEW.date_debut THEN RAISE EXCEPTION 'Dates invalides'; END IF;
 delta:=NEW.date_debut-OLD.date_debut;
 PERFORM 1 FROM assignations WHERE etape_logistique_id=OLD.id AND NOT historique_terrain ORDER BY id FOR UPDATE;
 SELECT string_agg(s.date::text||' — '||coalesce(p.nom,i.nom,'')||' '||coalesce(p.prenom,i.prenom,''),'; ' ORDER BY s.date,s.id) INTO hors FROM assignations s LEFT JOIN employes p ON p.id=s.employe_id LEFT JOIN dispos_intervenants i ON i.id=s.dispos_intervenant_id WHERE s.etape_logistique_id=OLD.id AND NOT s.historique_terrain AND (s.date+delta<NEW.date_debut OR s.date+delta>coalesce(NEW.date_fin,NEW.date_debut));
 IF hors IS NOT NULL THEN RAISE EXCEPTION 'Affectations hors de la nouvelle période : %. Corrigez les affectations ou élargissez la période, puis réessayez.',hors USING ERRCODE='P0001'; END IF;
 -- Un référent par jour : la règle « un seul par jour » relit la journée d'arrivée, qui peut être une autre journée de la
 -- même étape, pas encore décalée. On les retire le temps du décalage, puis on les remet sur leur nouvelle journée.
 IF delta<>0 THEN
  SELECT array_agg(id) INTO referents FROM assignations WHERE etape_logistique_id=OLD.id AND NOT historique_terrain AND est_chef_jour;
  UPDATE assignations SET est_chef_jour=false WHERE id=ANY(referents);
 END IF;
 UPDATE assignations SET date=date+delta WHERE etape_logistique_id=OLD.id AND NOT historique_terrain;
 IF delta<>0 THEN UPDATE assignations SET est_chef_jour=true WHERE id=ANY(referents); END IF;
 RETURN NEW; END $function$;
-- RETOUR EN ARRIÈRE (texte d'origine) :
--RETOUR CREATE OR REPLACE FUNCTION public.planning_terrain_deplacer_affectations()
--RETOUR  RETURNS trigger
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$ DECLARE delta integer; hors text; BEGIN
--RETOUR  IF NEW.date_debut IS NOT DISTINCT FROM OLD.date_debut AND NEW.date_fin IS NOT DISTINCT FROM OLD.date_fin THEN RETURN NEW; END IF;
--RETOUR  IF NEW.date_debut IS NULL OR coalesce(NEW.date_fin,NEW.date_debut)<NEW.date_debut THEN RAISE EXCEPTION 'Dates invalides'; END IF;
--RETOUR  delta:=NEW.date_debut-OLD.date_debut;
--RETOUR  PERFORM 1 FROM assignations WHERE etape_logistique_id=OLD.id AND NOT historique_terrain ORDER BY id FOR UPDATE;
--RETOUR  SELECT string_agg(s.date::text||' — '||coalesce(p.nom,i.nom,'')||' '||coalesce(p.prenom,i.prenom,''),'; ' ORDER BY s.date,s.id) INTO hors FROM assignations s LEFT JOIN employes p ON p.id=s.employe_id LEFT JOIN dispos_intervenants i ON i.id=s.dispos_intervenant_id WHERE s.etape_logistique_id=OLD.id AND NOT s.historique_terrain AND (s.date+delta<NEW.date_debut OR s.date+delta>coalesce(NEW.date_fin,NEW.date_debut));
--RETOUR  IF hors IS NOT NULL THEN RAISE EXCEPTION 'Affectations hors de la nouvelle période : %. Corrigez les affectations ou élargissez la période, puis réessayez.',hors USING ERRCODE='P0001'; END IF;
--RETOUR  UPDATE assignations SET date=date+delta WHERE etape_logistique_id=OLD.id AND NOT historique_terrain;
--RETOUR  RETURN NEW; END $function$;
