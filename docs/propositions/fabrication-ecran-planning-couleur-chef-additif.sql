-- Accord de Gabin du 29 nov. 2026. Purement additive : une nouvelle fonction, aucune table, aucune colonne,
-- aucune fonction existante redéfinie, aucune donnée modifiée. L'écran lit désormais uniquement cette fonction ;
-- public.fabrication_ecran_planning (0164) reste en place, inutilisée.
-- Règle : toute affectation atelier d'une affaire non archivée, signée ou non, affichée ou non côté objets.
-- Une ligne par personne, par jour et par affaire. Absence validée couvrant toute l'affectation du jour : la personne n'apparaît pas.
-- Couleur : rang du numéro d'affaire parmi les affaires présentes sur les 3 jours affichés, modulo 12 au-delà de 12 affaires.
CREATE FUNCTION public.fabrication_ecran_planning_couleurs(_empreinte text, _metier integer, _debut integer DEFAULT 0, _limite integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE aujourd_hui date := (clock_timestamp() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH affectations AS MATERIALIZED (
  SELECT a.date,
   coalesce(e.prenom,i.prenom,'') prenom,
   left(trim(coalesce(e.nom,i.nom,'')),1) initiale,
   coalesce(a.metier_id,e.metier_principal_id,0) metier_id,
   coalesce(nullif(btrim(f.numero),''),'Interne') chantier_code,left(coalesce(f.nom,''),48) chantier_nom,
   coalesce(a.est_chef_jour,false) chef
  FROM public.assignations a
  JOIN public.affaires f ON f.id=a.affaire_id AND f.archived_at IS NULL
  LEFT JOIN public.dispos_intervenants i ON i.id=a.dispos_intervenant_id
  LEFT JOIN public.employes e ON e.id=coalesce(a.employe_id,i.employe_id)
  WHERE a.pole_planning='atelier' AND a.date BETWEEN aujourd_hui AND aujourd_hui+8
    AND a.statut_confirmation IS DISTINCT FROM 'refusee'::public.confirmation_status
    AND EXISTS (
     SELECT 1 FROM (VALUES ('AM'),('PM')) s(demi)
     WHERE (a.demi_journee IS NULL OR a.demi_journee::text IN ('JOURNEE',s.demi))
       AND NOT EXISTS (
        SELECT 1 FROM public.absences b WHERE b.employe_id=coalesce(a.employe_id,i.employe_id) AND b.valide
         AND a.date BETWEEN b.date_debut AND b.date_fin
         AND (b.demi_journee IS NULL OR b.demi_journee::text IN ('JOURNEE',s.demi))))
 ), jours AS MATERIALIZED (
  SELECT j::date date FROM pg_catalog.generate_series(aujourd_hui::timestamp,(aujourd_hui+8)::timestamp,interval '1 day') j
  WHERE extract(isodow FROM j)<6 OR EXISTS(SELECT 1 FROM affectations a WHERE a.date=j::date)
  ORDER BY j LIMIT 3
 ), presences AS (
  SELECT a.date,a.prenom,a.initiale,a.metier_id,a.chantier_code,max(a.chantier_nom) chantier_nom,bool_or(a.chef) chef
  FROM affectations a JOIN jours j ON j.date=a.date
  GROUP BY a.date,a.prenom,a.initiale,a.metier_id,a.chantier_code
 ), teintes AS (
  SELECT chantier_code,((dense_rank() OVER (ORDER BY chantier_code)-1)%12)::integer couleur
  FROM (SELECT DISTINCT chantier_code FROM presences) c
 ), lignes AS (
  SELECT p.date,p.prenom,p.initiale,p.metier_id,p.chantier_code,p.chantier_nom,t.couleur,p.chef
  FROM presences p JOIN teintes t ON t.chantier_code=p.chantier_code
 ) SELECT jsonb_build_object(
  'jours',(SELECT jsonb_agg(date ORDER BY date) FROM jours),
  'total',(SELECT count(*) FROM lignes),
  'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date,x.metier_id,x.prenom,x.initiale,x.chantier_code),'[]'::jsonb)
   FROM (SELECT * FROM lignes ORDER BY date,metier_id,prenom,initiale,chantier_code OFFSET _debut LIMIT _limite)x)
  ));
END;
$function$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) TO service_role;
COMMENT ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) IS 'Planning atelier écran : une ligne par personne, jour et affaire ; couleur par rang de numéro ; identité minimale, lecture seule, API écran uniquement.';
