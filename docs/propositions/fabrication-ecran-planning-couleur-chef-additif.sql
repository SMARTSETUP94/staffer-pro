-- PROPOSITION — NON APPLIQUÉE. Purement additive : une nouvelle fonction, aucune table, aucune colonne,
-- aucune fonction existante redéfinie, aucune donnée modifiée. À appliquer seulement après accord de Gabin.
--
-- Objet : même lecteur que public.fabrication_ecran_planning (0164), avec deux champs en plus par ligne :
--   couleur : indice 0..11 calculé à partir de l'id d'affaire (l'id lui-même ne sort jamais vers l'écran) ;
--   chef    : assignations.est_chef_jour de la ligne atelier (toujours faux tant qu'aucune saisie atelier n'existe).
-- Le contrat écran accepte déjà ces deux champs optionnels ; le badge « ★ chef » reste désactivé dans le code.
CREATE FUNCTION public.fabrication_ecran_planning_couleurs(_empreinte text, _metier integer, _debut integer DEFAULT 0, _limite integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE aujourd_hui date := (clock_timestamp() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH affectations AS MATERIALIZED (
  SELECT a.id,a.date,a.demi_journee::text demi_journee,
   coalesce(a.employe_id,i.employe_id) personne_id,
   coalesce(e.prenom,i.prenom,'') prenom,
   left(trim(coalesce(e.nom,i.nom,'')),1) initiale,
   coalesce(a.metier_id,e.metier_principal_id,0) metier_id,
   f.numero chantier_code,left(f.nom,48) chantier_nom,
   (('x'||substr(pg_catalog.md5(f.id::text),1,7))::bit(28)::integer % 12) couleur,
   coalesce(a.est_chef_jour,false) chef
  FROM public.assignations a
  JOIN public.affaires f ON f.id=a.affaire_id AND f.phase='signe' AND f.archived_at IS NULL
  JOIN public.fabrication_affichages affichage ON affichage.affaire_id=f.id AND affichage.affiche
  LEFT JOIN public.dispos_intervenants i ON i.id=a.dispos_intervenant_id
  LEFT JOIN public.employes e ON e.id=coalesce(a.employe_id,i.employe_id)
  WHERE a.pole_planning='atelier' AND a.date BETWEEN aujourd_hui AND aujourd_hui+8
    AND a.statut_confirmation IS DISTINCT FROM 'refusee'::public.confirmation_status
 ), jours AS MATERIALIZED (
  SELECT j::date date FROM pg_catalog.generate_series(aujourd_hui::timestamp,(aujourd_hui+8)::timestamp,interval '1 day') j
  WHERE extract(isodow FROM j)<6 OR EXISTS(SELECT 1 FROM affectations a WHERE a.date=j::date)
  ORDER BY j LIMIT 3
 ), creneaux AS (
  SELECT a.*,s.demi demi,EXISTS (
   SELECT 1 FROM public.absences b WHERE b.employe_id=a.personne_id AND b.valide
    AND a.date BETWEEN b.date_debut AND b.date_fin
    AND (b.demi_journee IS NULL OR b.demi_journee::text IN ('JOURNEE',s.demi))
  ) absent FROM affectations a JOIN jours j ON j.date=a.date
  CROSS JOIN (VALUES ('AM'),('PM')) s(demi)
  WHERE a.demi_journee IS NULL OR a.demi_journee IN ('JOURNEE',s.demi)
 ), lignes AS (
  SELECT date,demi demi_journee,prenom,initiale,metier_id,
   CASE WHEN absent THEN '' ELSE chantier_code END chantier_code,
   CASE WHEN absent THEN '' ELSE chantier_nom END chantier_nom,absent,
   CASE WHEN absent THEN 0 ELSE couleur END couleur,
   bool_or(chef AND NOT absent) chef
  FROM creneaux GROUP BY 1,2,3,4,5,6,7,8,9
 ) SELECT jsonb_build_object(
  'jours',(SELECT jsonb_agg(date ORDER BY date) FROM jours),
  'total',(SELECT count(*) FROM lignes),
  'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date,x.metier_id,x.demi_journee,x.prenom,x.initiale,x.chantier_code,x.chantier_nom,x.absent),'[]'::jsonb)
   FROM (SELECT * FROM lignes ORDER BY date,metier_id,demi_journee,prenom,initiale,chantier_code,chantier_nom,absent OFFSET _debut LIMIT _limite)x)
  ));
END;
$function$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) TO service_role;
COMMENT ON FUNCTION public.fabrication_ecran_planning_couleurs(text,integer,integer,integer) IS 'Planning atelier écran : couleur stable par affaire et chef du jour atelier, identité minimale, lecture seule.';
