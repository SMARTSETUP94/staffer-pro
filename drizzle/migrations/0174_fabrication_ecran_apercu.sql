-- PROPOSITION À APPROUVER — NON APPLIQUÉE.
-- Aperçu des écrans atelier pour le bureau (admins, chefs d'équipe, chefs d'atelier, bureau d'études).
-- Purement additif : UNE fonction nouvelle, aucune table, aucune colonne, aucune donnée modifiée,
-- aucune fonction existante redéfinie. Les fonctions des écrans (fabrication_ecran_*) restent
-- réservées au service et à une session de poste : l'aperçu ne les appelle pas et n'ouvre aucune session.
-- La fonction est STABLE : PostgreSQL lui interdit toute écriture (journal compris).
-- Les cinq lectures reprennent à l'identique le SELECT de la fonction écran correspondante
-- (chantiers, pieces, piece, documents, planning_couleurs) ; un essai compare les deux résultats.
-- Aucun prix, aucune heure, aucun identifiant de personne : mêmes champs que les écrans.

CREATE FUNCTION public.fabrication_ecran_apercu(
 _lecture text,_metier integer,_affaire uuid DEFAULT NULL,_piece uuid DEFAULT NULL,
 _tout boolean DEFAULT false,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
 u uuid := auth.uid();
 cible public.fabrication_pieces;
 aujourd_hui date := (clock_timestamp() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=u
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE='42501'; END IF;
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 IF _lecture IS NULL OR _lecture NOT IN ('chantiers','pieces','piece','documents','planning')
 THEN RAISE EXCEPTION 'Lecture inconnue'; END IF;
 IF _tout IS NULL OR _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 -- Même contrôle de pièce que fabrication_ecran_assert_interne.
 IF _lecture IN ('piece','documents') AND (_piece IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.fabrication_pieces p2 JOIN public.fabrication_affichages f ON f.affaire_id=p2.affaire_id AND f.affiche
   JOIN public.affaires a ON a.id=p2.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
   JOIN public.fabrication_piece_metiers m ON m.piece_id=p2.id AND m.metier_id=_metier AND m.actif
   WHERE p2.id=_piece AND p2.supprime_le IS NULL AND NOT p2.est_groupe))
 THEN RAISE EXCEPTION 'Pièce absente ou non affichée' USING ERRCODE='42501'; END IF;

 IF _lecture='chantiers' THEN
  -- Identique à fabrication_ecran_chantiers.
  RETURN (WITH eligibles AS (
   SELECT a.id,a.numero,a.nom,a.date_montage,sum(p.quantite) total,
    coalesce(sum(p.quantite) FILTER(WHERE m.statut='termine'),0) terminees
   FROM public.affaires a JOIN public.fabrication_affichages f ON f.affaire_id=a.id AND f.affiche
   JOIN public.fabrication_pieces p ON p.affaire_id=a.id AND p.supprime_le IS NULL AND NOT p.est_groupe
   JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
   WHERE a.phase='signe' AND a.archived_at IS NULL GROUP BY a.id,a.numero,a.nom,a.date_montage)
  SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
  (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date_montage NULLS LAST,x.numero,x.id),'[]'::jsonb)
  FROM (SELECT * FROM eligibles ORDER BY date_montage NULLS LAST,numero,id OFFSET _debut LIMIT _limite)x)));
 END IF;

 IF _lecture='pieces' THEN
  -- Identique à fabrication_ecran_pieces.
  RETURN (WITH eligibles AS (
   SELECT p.id,p.code,p.nom,p.quantite,p.emplacement,p.dimensions,p.finition,p.ordre,
    m.statut,m.termine_le,m.termine_par_libelle AS par,
    NOT EXISTS(SELECT 1 FROM public.fabrication_piece_metiers av WHERE av.piece_id=p.id AND av.actif
     AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id) AND av.statut<>'termine') AS prete,
    (SELECT jsonb_build_object('metier_id',av.metier_id,'statut',av.statut) FROM public.fabrication_piece_metiers av
     WHERE av.piece_id=p.id AND av.actif AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id)
     ORDER BY av.ordre DESC,av.metier_id DESC LIMIT 1) AS precedent,
    ARRAY(SELECT av.metier_id FROM public.fabrication_piece_metiers av
     WHERE av.piece_id=p.id AND av.actif AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id)
     AND av.statut<>'termine' ORDER BY av.ordre,av.metier_id) AS attend_metier_ids
   FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
   JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
   JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
   WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe AND (_tout OR m.statut='a_faire'))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
  (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.prete DESC,x.ordre,x.id),'[]'::jsonb)
  FROM(SELECT * FROM eligibles ORDER BY prete DESC,ordre,id OFFSET _debut LIMIT _limite)x)));
 END IF;

 IF _lecture='piece' THEN
  -- Identique à fabrication_ecran_piece.
  RETURN (SELECT jsonb_build_object('id',p.id,'code',p.code,'nom',p.nom,'quantite',p.quantite,
   'emplacement',p.emplacement,'dimensions',p.dimensions,'finition',p.finition,'description',p.description_atelier,
   'note_atelier',p.note_atelier,'lien_3d',p.lien_3d,'metiers',
   (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id',m.metier_id,'ordre',m.ordre,'statut',m.statut,
    'par',m.termine_par_libelle,'termine_le',m.termine_le) ORDER BY m.ordre,m.metier_id),'[]'::jsonb)
    FROM public.fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.actif))
   FROM public.fabrication_pieces p WHERE p.id=_piece);
 END IF;

 IF _lecture='documents' THEN
  -- Identique à fabrication_ecran_documents (la variable de pièce s'appelle ici « cible »).
  SELECT * INTO cible FROM public.fabrication_pieces WHERE id=_piece;
  RETURN (WITH docs AS (
   SELECT DISTINCT d.id,d.filename,d.mime_type,d.taille_bytes,d.storage_path,f.usage
   FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id=f.document_id AND d.affaire_id=f.affaire_id
   WHERE f.affaire_id=cible.affaire_id AND f.retire_le IS NULL AND d.deleted_at IS NULL
   AND (f.piece_id IS NULL OR f.piece_id=cible.id OR f.piece_id=cible.groupe_id)
   AND f.usage IN ('plan','photo','3d','document'))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM docs),'lignes',
  (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id,x.usage),'[]'::jsonb)
  FROM(SELECT * FROM docs ORDER BY id,usage OFFSET _debut LIMIT _limite)x)));
 END IF;

 -- _lecture='planning' : identique à fabrication_ecran_planning_couleurs.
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

REVOKE ALL ON FUNCTION public.fabrication_ecran_apercu(text,integer,uuid,uuid,boolean,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_apercu(text,integer,uuid,uuid,boolean,integer,integer) TO authenticated;
COMMENT ON FUNCTION public.fabrication_ecran_apercu(text,integer,uuid,uuid,boolean,integer,integer) IS
 'Aperçu lecture seule des écrans atelier pour admin, chef_chantier, atelier_chef et bureau_etude. Mêmes lectures que fabrication_ecran_* ; toute évolution d''une lecture écran doit être reportée ici.';
